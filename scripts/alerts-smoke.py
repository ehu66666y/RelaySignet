"""Optional browser acceptance test. No desktop notification permission, real
account, external network, persistent browser profile or user inputs required.
"""
import json
import math
import os
from pathlib import Path
from statistics import median
import subprocess
import tempfile
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
WIDTHS = (320, 370, 390, 600, 680, 768, 912, 1040, 1041, 1110, 1221, 1280, 1440)
OPS = {
    "ciphertext-export": "站主已导出密文",
    "plaintext-read": "站主读取了隐私正文",
    "plaintext-export": "站主已导出明文",
    "access-requested": "站主请求访问隐私记录",
    "access-denied": "已拒绝站主的访问请求",
}


def layout(page, fixed=None):
    for width in WIDTHS:
        page.set_viewport_size({"width": width, "height": 864})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        if fixed:
            box = page.locator(fixed).bounding_box()
            assert box and box["x"] >= 0 and box["x"] + box["width"] <= width + 0.5, (width, box)
            assert page.locator(fixed).evaluate("e => e.scrollWidth <= e.clientWidth + 1"), (width, fixed)
    page.set_viewport_size({"width": 1320, "height": 932})


def inspect_request(req, url):
    parsed = urlparse(req.url)
    assert req.url.startswith(url + "/") and not parsed.query
    if req.method == "GET":
        assert not req.post_data
        return
    assert req.method == "POST"
    data = json.loads(req.post_data)
    if parsed.path == "/alerts/seen":
        assert set(data) == {"session", "through"}
        assert type(data["through"]) is int and len(data["session"]) == 43
    else:
        assert parsed.path == "/alerts/act" and set(data) == {"action"}
        assert data["action"] in (*OPS, "pause", "resume")


def measure(page, op, action, tmp):
    label = OPS[action]
    # Same machine and browser clock. Measure click dispatch to the visible DOM
    # update in the other window, excluding Playwright scheduling and download.
    page.evaluate("""label => {
      window.arrival = null
      const panel = document.getElementById('alerts-popup')
      const watch = new MutationObserver(() => {
        if (panel.getClientRects().length && document.getElementById('alerts-title').textContent === label) {
          window.arrival = Date.now()
          watch.disconnect()
        }
      })
      watch.observe(panel, { attributes: true, childList: true, subtree: true })
    }""", label)
    button = op.locator(f'[data-op="{action}"]')
    button.evaluate("b => b.addEventListener('click', () => window.sent = Date.now(), {once: true, capture: true})")
    if action.endswith("-export"):
        with op.expect_download() as download:
            button.click()
        path = tmp / (action + ".json")
        download.value.save_as(path)
        contents = json.loads(path.read_text(encoding="utf-8"))
        if action == "ciphertext-export":
            assert set(contents) == {"algorithm", "iv", "tag", "ciphertext"}
            assert contents["algorithm"] == "A256GCM"
        else:
            assert set(contents) == {"sample"} and contents["sample"].startswith("虚构测试记录")
    else:
        button.click()
    expect(page.locator("#alerts-popup")).to_be_visible()
    expect(page.locator("#alerts-title")).to_have_text(label)
    delta = page.evaluate("window.arrival") - op.evaluate("window.sent")
    assert 0 <= delta < 5000, delta
    expect(page.locator("#alerts-tag")).to_contain_text("本机演练")
    assert "虚构测试记录" not in page.locator("#alerts-popup").inner_text()
    return delta


def run(instance, proc, url, tmp):
    context = instance.new_context(accept_downloads=True, viewport={"width": 1320, "height": 932})
    errors = []

    def intercept(route):
        try:
            inspect_request(route.request, url)
        except Exception:
            errors.append("unexpected request")
            return route.abort()
        return route.continue_()

    context.route("**/*", intercept)
    context.on("weberror", lambda error: errors.append(str(error.error)[:100]))
    page = context.new_page()
    page.set_default_timeout(7000)
    page.goto(url)
    expect(page.locator("#alerts-status")).to_have_text("未接入真实审计")
    expect(page.locator(".trust-note")).to_contain_text("大幅提升你对受保护线路的信任程度")
    layout(page)
    page.locator("#alerts-open").click()
    with context.expect_page() as opened:
        page.locator("#alerts-demo").click()
    op = opened.value
    op.wait_for_load_state()
    layout(op)
    page.keyboard.press("Escape")
    expect(page.locator("#alerts-dialog")).to_be_hidden()
    page.locator("#draft").fill("SECRET-LOCAL-ONLY-42")
    samples = []
    for n in range(4):
        for action in OPS:
            samples.append(measure(page, op, action, tmp))
            expect(page.locator("#alerts-count")).to_have_text("1")
            if not n and action == "ciphertext-export":
                expect(page.locator("#alerts-detail")).to_contain_text("尚无证据")
                layout(page, "#alerts-popup")
                expect(page.locator("#draft")).to_have_value("SECRET-LOCAL-ONLY-42")
                page.reload()
                expect(page.locator("#alerts-popup")).to_be_visible()
                expect(page.locator("#alerts-title")).to_have_text(OPS[action])
                assert "SECRET-LOCAL-ONLY-42" not in page.locator("#draft").input_value()
            page.locator("#alerts-ack").click()
            expect(page.locator("#alerts-popup")).to_be_hidden()

    # Critical exposures must stay visible if a lower-risk action follows.
    page.locator('nav a[href="#pool"]').click()
    measure(page, op, "plaintext-read", tmp)
    measure(page, op, "ciphertext-export", tmp)
    measure(page, op, "access-denied", tmp)
    expect(page.locator("#alerts-count")).to_have_text("3")
    expect(page.locator("#alerts-risks")).to_contain_text(OPS["plaintext-read"])
    expect(page.locator("#alerts-risks")).to_contain_text(OPS["ciphertext-export"])
    expect(page.locator("#alerts-ack")).to_be_hidden()
    assert "演练提醒" in page.title()
    page.locator("#alerts-review").click()
    layout(page, "#alerts-dialog")
    expect(page.locator("#alerts-list > article")).to_have_count(23)
    page.locator("#alerts-list").evaluate("el => el.scrollTop = el.scrollHeight")
    op.locator('[data-op="access-requested"]').click()
    expect(page.locator("#alerts-list > article").first).to_contain_text(OPS["access-requested"])
    assert page.locator("#alerts-list").evaluate("el => el.scrollTop") == 0
    assert "虚构测试记录" not in page.locator("#alerts-list").inner_text()
    page.locator("#alerts-all").click()
    expect(page.locator("#alerts-summary")).to_contain_text("0 条未读")
    page.keyboard.press("Escape")

    # Top-layer visibility is not enough. The alert must still accept clicks
    # while other content would normally be inert under a modal dialog.
    page.locator("#help-open").click()
    measure(page, op, "ciphertext-export", tmp)
    page.locator("#alerts-review").click()
    expect(page.locator("#alerts-dialog")).to_be_visible()
    page.locator("#alerts-all").click()
    expect(page.locator("#alerts-summary")).to_contain_text("0 条未读")
    page.keyboard.press("Escape")
    expect(page.locator("#help-dialog")).to_be_visible()
    page.keyboard.press("Escape")

    # Test the opt-in and lock-screen-safe text using a stub. Do not change
    # browser or OS permissions on the machine that runs this check.
    page.evaluate("""() => {
      window.notices = []
      window.Notification = class {
        static async requestPermission() { return 'granted' }
        constructor(title, options) { window.notices.push([title, options.body]) }
      }
      Object.defineProperty(document, 'hidden', {value: true, configurable: true})
    }""")
    page.locator("#alerts-open").click()
    op.locator('[data-op="access-requested"]').click()
    expect(page.locator("#alerts-summary")).to_contain_text("1 条未读")
    assert page.evaluate("window.notices") == []
    page.locator("#alerts-desktop").click()
    expect(page.locator("#alerts-desktop")).to_have_text("关闭桌面提醒")
    op.locator('[data-op="plaintext-read"]').click()
    expect(page.locator("#alerts-summary")).to_contain_text("2 条未读")
    assert page.evaluate("window.notices") == [
        ["RelaySignet · 演练", "收到新的隐私提醒，请返回本机客户端查看。"]]
    page.locator("#alerts-desktop").click()
    page.locator("#alerts-all").click()
    expect(page.locator("#alerts-summary")).to_contain_text("0 条未读")
    page.keyboard.press("Escape")
    page.evaluate("delete document.hidden")

    op.locator('[data-op="pause"]').click()
    expect(page.locator("#alerts-title")).to_have_text("审计源失联", timeout=17500)
    expect(page.locator("#alerts-popup")).to_be_visible()
    op.locator('[data-op="resume"]').click()
    expect(page.locator("#alerts-status")).to_have_text("本机演练中")
    page.locator("#alerts-ack").click()
    expect(page.locator("#alerts-popup")).to_be_hidden()
    proc.terminate()
    proc.wait(timeout=10)
    expect(page.locator("#alerts-title")).to_have_text("本机告警连接中断")
    expect(page.locator("#alerts-ack")).to_be_hidden()
    assert page.evaluate("localStorage.length + sessionStorage.length") == 0
    assert not errors, errors
    context.close()
    print("PASS · 2 windows ·", len(WIDTHS), "widths · no foreign requests · reload / feed timeout / disconnect")
    print(json.dumps({"browser": instance.version, "n": len(samples), "click_to_dom_ms": samples,
                      "median": median(samples), "p95": sorted(samples)[math.ceil(.95 * len(samples)) - 1],
                      "max": max(samples)}))


def native(instance):
    proc = subprocess.Popen(["node", "scripts/observe-native.mjs"], cwd=ROOT,
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        url = proc.stdout.readline().decode().strip().split()[-1]
        assert url.startswith("http://127.0.0.1:")
        context = instance.new_context()
        context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url + "/") else r.abort())
        client = context.new_page()
        client.goto(url)
        expect(client.locator("#alerts-status")).to_have_text("本机演练中")
        proc.stdin.write(b"\n")
        proc.stdin.flush()
        expect(client.locator("#alerts-count")).to_have_text("10", timeout=30000)
        expect(client.locator("#alerts-title")).to_have_text(OPS["plaintext-export"])
        expect(client.locator("#alerts-risks")).to_contain_text(OPS["plaintext-read"])
        client.locator("#alerts-review").click()
        expect(client.locator("#alerts-demo")).to_be_hidden()
        expect(client.locator("#observer-note")).to_contain_text("原文透传实验")
        for op in ("plaintext-read", "plaintext-export"):
            expect(client.locator("#alerts-list h3").filter(has_text=OPS[op])).to_have_count(5)
        proc.stdin.write(b"q\n")
        proc.stdin.flush()
        assert proc.wait(timeout=10) == 0
        context.close()
        print("PASS · synthetic Responses · 5 reads / 5 exports · signed event input to browser")
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    app = subprocess.Popen(["node", "bin/relaysignet.mjs", "serve"], cwd=ROOT, stdout=subprocess.PIPE)
    try:
        root_url = app.stdout.readline().decode().strip().split()[-1]
        assert root_url.startswith("http://127.0.0.1:")
        with tempfile.TemporaryDirectory(prefix="relaysignet-drill-") as directory, sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("RS_BROWSER"), headless=True,
                                         args=["--disable-background-networking", "--disable-sync"])
            try:
                run(browser, app, root_url, Path(directory))
                native(browser)
            finally:
                browser.close()
    finally:
        if app.poll() is None:
            app.terminate()
            app.wait(timeout=10)
