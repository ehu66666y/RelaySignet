"""Check the separate chat client against a synthetic loopback text engine."""
import json
import os
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import secrets
import subprocess
import threading
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parent.parent
CALLS = []
TOKEN = secrets.token_urlsafe(32)
SAMPLE = '仅供本机的虚构项目“青岚”已完成两项测试。请帮我整理进度。'


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        assert self.path == "/v1/chat/completions"
        assert "Authorization" not in self.headers and "Cookie" not in self.headers
        body = self.rfile.read(int(self.headers["content-length"])).decode()
        assert TOKEN not in body
        req = json.loads(body)
        assert req["model"] == "synthetic-offline" and req["store"] is False
        CALLS.append(req)
        if len(CALLS) == 3:
            self.send_response(307)
            self.send_header("Location", "http://127.0.0.1:" + str(self.server.server_port) + "/forbidden")
            self.end_headers()
            return
        content = ('青岚项目已完成两项测试。建议在周报中补充测试范围和后续安排。' if len(CALLS) == 1
                   else '<img src="https://example.invalid/blocked"> [外部链接](https://example.invalid/)')
        data = json.dumps({"choices": [{"finish_reason": "stop", "message": {
            "role": "assistant", "content": content}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def run(browser, address):
    requests = []
    violations = []
    page = browser.new_page(viewport={"width": 1320, "height": 900})
    page.set_default_timeout(6000)
    page.on("pageerror", lambda e: violations.append(type(e).__name__))

    def intercept(route):
        req = route.request
        parsed = urlparse(req.url)
        if not req.url.startswith(address + "/") or parsed.query or parsed.fragment:
            violations.append("destination")
            return route.abort()
        if req.method == "POST" and parsed.path != "/v1/chat/completions":
            violations.append("path")
            return route.abort()
        requests.append((req.method, parsed.path))
        route.continue_()

    page.route("**/*", intercept)
    page.goto(address, wait_until="networkidle")
    page.locator("#token").fill(TOKEN)
    page.locator("#login button").click()
    expect(page.locator("#engine")).to_have_text("synthetic-offline")
    expect(page.locator("#destination")).to_contain_text("127.0.0.1:")
    expect(page.locator("#steps li")).to_have_count(4)
    page.locator("#prompt").fill(SAMPLE)
    expect(page.locator("#send")).to_be_disabled()
    assert not CALLS
    page.locator("#confirm").check()
    page.locator("#send").click()
    expect(page.locator("#turns")).to_contain_text("建议在周报")
    assert len(CALLS) == 1 and CALLS[0]["messages"][-1]["content"] == SAMPLE
    if os.environ.get("RS_CAPTURE_CHAT") == "1":
        page.screenshot(path=str(ROOT / ".research" / "chat-check.png"), full_page=True)
    page.locator("#prompt").fill("复核一次")
    page.locator("#prompt").press("Control+Enter")
    expect(page.locator("#turns")).to_contain_text("<img")
    expect(page.locator("#turns a,#turns img")).to_have_count(0)
    assert len(CALLS) == 2 and [m["role"] for m in CALLS[-1]["messages"]] == [
        "system", "user", "assistant", "user"]
    for width in (320, 390, 768, 912, 1280, 1440):
        page.set_viewport_size({"width": width, "height": 900})
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), width
    page.locator("#prompt").fill("模拟重定向")
    page.locator("#send").click()
    expect(page.locator("#state")).to_contain_text("未改用中转站")
    expect(page.locator("#prompt")).to_have_value("模拟重定向")
    assert len(CALLS) == 3
    assert sum(1 for method, _ in requests if method == "POST") == 3
    page.locator("#lock").click()
    expect(page.locator("#login")).to_be_visible()
    expect(page.locator("#token")).to_have_value("")
    expect(page.locator("#prompt")).to_have_value("")
    expect(page.locator("#turns")).to_be_empty()
    assert page.evaluate("localStorage.length + sessionStorage.length") == 0
    assert not violations, violations
    print("PASS: private chat / synthetic engine / 6 widths / 2 turns / redirect blocked / no external requests")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        env = {k: v for k, v in os.environ.items() if k.lower() in (
            "path", "windir", "systemroot", "programfiles", "systemdrive", "temp", "tmp", "home")}
        env["RELAYSIGNET_LOCAL_TOKEN"] = TOKEN
        proc = subprocess.Popen(["node", "bin/relaysignet.mjs", "chat", "--engine-port", str(server.server_port),
                                 "--engine-model", "synthetic-offline", "--trust-engine",
                                 "--kit", "examples/public-kit.json"], cwd=ROOT, env=env, stdout=subprocess.PIPE)
        try:
            url = proc.stdout.readline().decode().strip().split()[-1]
            assert url.startswith("http://127.0.0.1:")
            with sync_playwright() as pw:
                options = {"headless": True, "args": ["--disable-background-networking", "--disable-sync"]}
                if os.environ.get("RS_BROWSER"):
                    options["executable_path"] = os.environ["RS_BROWSER"]
                instance = pw.chromium.launch(**options)
                try:
                    run(instance, url)
                finally:
                    instance.close()
        finally:
            proc.terminate()
            proc.wait(timeout=10)
            server.shutdown()
            worker.join(timeout=5)
