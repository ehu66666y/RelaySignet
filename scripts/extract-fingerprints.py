"""Read pinned public archives as data. No network, extraction or third-party execution."""
import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZipFile


def check(ok):
    if not ok:
        raise ValueError("Unexpected PAMELA v1 archive or record")


def archive(name, digest):
    path = Path(sys.argv[1]) / ("pamela-publish-" + name + ".zip")
    check(path.stat().st_size < 60_000_000)
    check(hashlib.sha256(path.read_bytes()).hexdigest() == digest)
    return ZipFile(path)


def emit(obj):
    sys.stdout.buffer.write(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode() + b"\n")


def extract(data, code):
    root = "data/runs/main-02/"
    manifest = json.loads(data.read(root + "manifest.json"))
    prompts = code.read("config/prompts.json")
    config = code.read("config/run.config.json")
    check(manifest["prompts_sha256"] == hashlib.sha256(prompts).hexdigest())
    check(manifest["run_config_sha256"] == hashlib.sha256(config).hexdigest())
    check(manifest["temperature_plan"][0] == {"t": 1, "reps": 30})
    check(json.loads(config)["request"]["max_tokens"] == 16)
    prompt_set = json.loads(prompts)
    tasks = [t for t in prompt_set["tasks"] if t["paper"] == 1 and "favorite" not in t["id"]]
    check(len(tasks) == 8)
    probes = {}
    for lang in ["zh", "en", "ru", "ar"]:
        for task in tasks:
            probes[task["id"] + "/" + lang] = dict(
                system=prompt_set["system_prompts"][lang], user=task["prompts"][lang])
    emit(dict(probes=probes, prompts=manifest["prompts_sha256"], config=manifest["run_config_sha256"]))
    seen = set()
    generations = set()
    with data.open(root + "responses.jsonl") as stream:
        for line in stream:
            row = json.loads(line)
            cell = row["task_id"] + "/" + row["lang"]
            if row["temperature"] != 1 or cell not in probes:
                continue
            key = row["model"], cell, row["rep"]
            check(row["run_id"] == "main-02" and 0 <= row["rep"] < 30)
            check(key not in seen and row["gen_id"] and row["gen_id"] not in generations)
            seen.add(key)
            generations.add(row["gen_id"])
            # Drop record IDs, billing fields and all metadata unrelated to validation.
            text = row["raw"] if row["finish_reason"] == "stop" and not row["error"] else None
            emit([row["model"], cell, row["request_utc"], row["rep"], row["provider"],
                  row["model_reported"], text])


if __name__ == "__main__":
    with archive("data", "160104321694472ba328d48de6f6b93ee962d0e97fb4d212a023efa5a2de9f7c") as data, \
         archive("code", "8a9c8db47609fd0682a44398e55a4e0b322cf3ae479c3189f0874aae928044ef") as code:
        extract(data, code)
