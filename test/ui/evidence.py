"""End-to-end run of the built tool. Writes docs/TESTING.md and its screenshots.

Every row in the report is an assertion that passed in this run; the script stops at the first failure.
Usage (from the repository root): npm run build && python3 test/ui/evidence.py
Requires: pip install playwright && playwright install chromium
"""
import base64, hashlib, hmac, html, http.client, http.server, json, os, platform, re
import statistics, subprocess, tempfile, threading, time, urllib.error, urllib.request
from playwright.sync_api import sync_playwright

SHOTS = "docs/assets/tests"
APP, TARGET = 4556, 4555
BASE = f"http://localhost:{APP}"
SECRET = "test-secret-123"
results, shots, delivered = [], [], []


class Target(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        delivered.append(self.rfile.read(int(self.headers.get("content-length", 0))))
        self.send_response(202)
        self.end_headers()
        self.wfile.write(b"accepted by local target")

    def log_message(self, *args):
        pass


def check(area, name, condition, measured=""):
    assert condition, f"FAILED: {area}: {name} {measured}"
    results.append((area, name, measured))
    print("PASS", area, "-", name, measured)


def start(*args):
    proc = subprocess.Popen(["node", "dist/src/cli.js", "--port", str(APP), *args], stdout=subprocess.PIPE, text=True)
    proc.stdout.readline()
    return proc


def stop(proc):
    proc.terminate()
    proc.wait(5)


def call(path, body=None, headers={}, method=None):
    req = urllib.request.Request(BASE + path, body, headers, method=method)
    try:
        with urllib.request.urlopen(req) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


def mac(data, encoding="hex"):
    h = hmac.new(SECRET.encode(), data, hashlib.sha256)
    return h.hexdigest() if encoding == "hex" else base64.b64encode(h.digest()).decode()


def shot(page, name, title):
    page.evaluate("document.getElementById('toast').textContent = ''")
    page.screenshot(path=f"{SHOTS}/{name}.png", full_page=True)
    shots.append((name, title))


def main():
    target = http.server.ThreadingHTTPServer(("127.0.0.1", TARGET), Target)
    threading.Thread(target=target.serve_forever, daemon=True).start()
    unit = subprocess.run(["npm", "test"], capture_output=True, text=True)
    summary = dict(re.findall(r"^# (tests|pass|fail) (\d+)$", unit.stdout, re.M))
    check("Unit", "`npm test`", unit.returncode == 0 and summary.get("fail") == "0", f"{summary['pass']}/{summary['tests']} passed")
    names = [line for line in unit.stdout.splitlines() if re.match(r"^(ok|not ok|# (tests|pass|fail)) ", line)]

    app = start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            context = browser.new_context(viewport={"width": 1100, "height": 800}, permissions=["clipboard-read", "clipboard-write"])
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(BASE)
            page.wait_for_selector("#live.on")
            shot(page, "01-ready", "Dashboard ready and connected")

            page.click("#test")
            page.locator("#list li").first.wait_for()
            check("Capture", "`Send test webhook` button shows the request without a reload", page.inner_text("#title") == "POST /hooks/test")
            shot(page, "02-captured", "A captured request")
            page.click("#copy-url")
            check("Dashboard", "`Copy` puts the webhook URL on the clipboard", page.evaluate("navigator.clipboard.readText()") == BASE + "/hooks")
            page.click("#curl")
            page.wait_for_timeout(300)
            check("Dashboard", "`Copy as cURL` produces a command", page.evaluate("navigator.clipboard.readText()").startswith("curl -X"))

            def send(path, body, headers):
                before = page.locator("#list li").count()
                assert call(path, body, {"content-type": "application/json", **headers})[0] == 200
                page.locator("#list li").nth(before).wait_for()
                page.click("#list li:first-child button")

            def verify(scheme, secret, expect, header=None):
                page.select_option("#verify [name=scheme]", scheme)
                if header:
                    page.fill("#verify [name=header]", header)
                page.fill("#verify [name=secret]", secret)
                page.evaluate("document.querySelector('#verify output').className = ''")
                page.click("#verify button")
                page.wait_for_selector(f"#verify output.{expect}")
                return page.inner_text("#verify output")

            body = b'{"action":"opened","note":"<img src=x onerror=alert(1)>","repository":"demo"}'
            send("/hooks/github", body, {"x-hub-signature-256": "sha256=" + mac(body), "x-github-event": "pull_request"})
            check("Safety", "HTML inside a payload is shown as text, never rendered", page.locator("#body img").count() == 0 and "<img" in page.inner_text("#body"))
            text = verify("github", "wrong-secret", "bad")
            check("Signatures", "GitHub: wrong secret is rejected", "does not match" in text)
            shot(page, "03-github-rejected", "GitHub signature with a wrong secret")
            verify("github", SECRET, "ok")
            check("Signatures", "GitHub: correct secret is accepted", True)
            shot(page, "04-github-verified", "GitHub signature with the correct secret")

            body = b'{"id":"evt_demo","type":"payment_intent.succeeded"}'
            now = int(time.time())
            send("/hooks/stripe", body, {"stripe-signature": f"t={now},v1={mac(f'{now}.'.encode() + body)}"})
            verify("stripe", "wrong-secret", "bad")
            verify("stripe", SECRET, "ok")
            check("Signatures", "Stripe: wrong secret rejected, correct secret accepted", True)
            shot(page, "05-stripe-verified", "Stripe signature")
            old = now - 900
            send("/hooks/stripe-old", body, {"stripe-signature": f"t={old},v1={mac(f'{old}.'.encode() + body)}"})
            text = verify("stripe", SECRET, "ok")
            check("Signatures", "Stripe: an event older than 300 s is flagged", "older than 300s" in text)
            shot(page, "06-stripe-old", "Stripe event older than 300 seconds")

            body = b'{"id":1001,"total_price":"49.90"}'
            send("/hooks/shopify", body, {"x-shopify-hmac-sha256": mac(body, "base64")})
            verify("shopify", "wrong-secret", "bad")
            verify("shopify", SECRET, "ok")
            check("Signatures", "Shopify: wrong secret rejected, correct secret accepted", True)
            shot(page, "07-shopify-verified", "Shopify signature")

            body = b'{"ping":true}'
            send("/hooks/custom", body, {"x-signature": mac(body)})
            page.select_option("#verify [name=scheme]", "hmac")
            verify("hmac", "wrong-secret", "bad", "x-signature")
            verify("hmac", SECRET, "ok", "x-signature")
            check("Signatures", "Generic HMAC SHA-256 with a custom header", page.is_visible("#header-field"))
            shot(page, "08-generic-hmac", "Generic HMAC with a custom header name")

            def app_under_test(checks_signature):
                class App(http.server.BaseHTTPRequestHandler):
                    def do_POST(self):
                        data = self.rfile.read(int(self.headers.get("content-length", 0)))
                        good = self.headers.get("x-hub-signature-256") == "sha256=" + mac(data)
                        self.send_response(200 if good or not checks_signature else 401)
                        self.end_headers()

                    def log_message(self, *args):
                        pass

                server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), App)
                threading.Thread(target=server.serve_forever, daemon=True).start()
                return f"http://127.0.0.1:{server.server_address[1]}/webhook"

            weak, strong = app_under_test(False), app_under_test(True)
            page.click("#list li:has-text('/hooks/github') button")
            page.fill("#audit [name=secret]", SECRET)

            def run_tests(url, expect):
                page.fill("#audit [name=url]", url)
                page.evaluate("document.querySelector('#audit output').className = ''")
                page.click("#audit button.primary")
                page.wait_for_selector(f"#audit output.{expect}")
                return page.inner_text("#audit output")

            text = run_tests(weak, "bad")
            check("Test my app", "An app that skips signature checks is caught", text == "2 of 5 checks passed", text)
            shot(page, "12-audit-weak", "Test my app: an application that never checks signatures")
            text = run_tests(strong, "ok")
            check("Test my app", "A correct app passes everything", text == "5 of 5 checks passed", text)
            shot(page, "13-audit-strong", "Test my app: a correct application")
            with page.expect_download() as download:
                page.click("#save-test")
            saved = os.path.join(tempfile.mkdtemp(), "webhook-test.json")
            download.value.save_as(saved)
            check("Test my app", "`Save as CI test` downloads a file without the secret", SECRET not in open(saved).read())
            codes = [subprocess.run(["node", "dist/src/cli.js", "audit", saved, "--url", url],
                                    env={**os.environ, "WEBHOOK_SECRET": SECRET}, capture_output=True).returncode for url in (strong, weak)]
            check("Test my app", "Saved file in the terminal: exit 0 for the correct app, 1 for the weak one", codes == [0, 1], f"exit {codes[0]} and {codes[1]}")

            page.click("#list li:first-child button")

            page.fill("#replay [name=url]", f"http://127.0.0.1:{TARGET}/webhook")
            page.click("#replay button")
            page.wait_for_selector("#replay output.ok")
            check("Replay", "Target receives the exact original bytes", delivered == [body], f"{len(body)} bytes, SHA-256 {hashlib.sha256(delivered[0]).hexdigest()[:12]}")
            shot(page, "09-replay", "Replay to a local application")

            page.set_viewport_size({"width": 375, "height": 800})
            check("Dashboard", "No horizontal scrolling at 375 px wide", not page.evaluate("document.documentElement.scrollWidth > innerWidth"))
            shot(page, "10-mobile", "Phone width")
            page.set_viewport_size({"width": 1100, "height": 800})

            count = page.locator("#list li").count()
            page.click("#delete")
            page.locator("#list li").nth(count - 1).wait_for(state="detached")
            check("Dashboard", "`Delete` removes one request", page.locator("#list li").count() == count - 1)
            page.on("dialog", lambda d: d.accept())
            page.click("#clear")
            page.wait_for_selector("#empty", state="visible")
            check("Dashboard", "`Clear all` asks first, then empties the list", page.locator("#list li").count() == 0)
            check("Dashboard", "No JavaScript errors during the whole run", not errors, str(errors) if errors else "")

            foreign = http.client.HTTPConnection("127.0.0.1", APP)
            foreign.request("GET", "/api/requests", headers={"Host": "evil.example"})
            status = foreign.getresponse().status
            check("Safety", "API refuses a foreign `Host` header", status == 403, f"HTTP {status}")
            status = call("/api/requests", headers={"Origin": "https://evil.example"})[0]
            check("Safety", "API refuses a foreign `Origin`", status == 403, f"HTTP {status}")
            status = call("/hooks/big", b"x" * (1024 * 1024 + 1))[0]
            check("Safety", "Body over 1 MB is refused", status == 413, f"HTTP {status}")

            times = []
            for i in range(500):
                t = time.perf_counter()
                assert call("/hooks/load", b'{"n":%d}' % i)[0] == 200
                times.append((time.perf_counter() - t) * 1000)
            times.sort()
            kept = len(json.loads(call("/api/requests")[1]))
            check("Load", "500 webhooks in a row all answered 200", True, f"median {statistics.median(times):.1f} ms, p95 {times[474]:.1f} ms")
            check("Load", "Only the newest 200 are kept (default limit)", kept == 200, f"{kept} kept")

            stop(app)
            save = os.path.join(tempfile.mkdtemp(), "requests.json")
            app = start("--forward", f"http://127.0.0.1:{TARGET}/fwd", "--save", save)
            delivered.clear()
            call("/hooks/keep", b"keep-me")
            for _ in range(50):
                if delivered:
                    break
                time.sleep(0.1)
            check("CLI", "`--forward` delivers each webhook to the target", delivered == [b"keep-me"])
            stop(app)
            app = start("--save", save)
            saved = json.loads(call("/api/requests")[1])
            check("CLI", "`--save` keeps requests across a restart", [r["path"] for r in saved] == ["/hooks/keep"])

            terminal = browser.new_page(viewport={"width": 760, "height": 100})
            terminal.set_content("<body style='margin:0;background:#0d1117;color:#7ee787'><pre style='padding:20px;font:14px/1.6 monospace;white-space:pre-wrap'>$ npm test\n\n" + html.escape("\n".join(names)) + "</pre>")
            terminal.screenshot(path=f"{SHOTS}/11-unit-tests.png", full_page=True)
            shots.append(("11-unit-tests", "Unit test output (the real `npm test` lines, drawn as an image)"))
            browser.close()
    finally:
        stop(app)
        target.shutdown()

    node = subprocess.run(["node", "--version"], capture_output=True, text=True).stdout.strip()
    report = ["# Test report", "",
              "Generated by [`test/ui/evidence.py`](../test/ui/evidence.py) from a real run. Do not edit by hand.", "",
              f"**{len(results)} of {len(results)} checks passed** on {time.strftime('%Y-%m-%d', time.gmtime())} (UTC), "
              f"{platform.system()} {platform.machine()}, Node {node}, {os.cpu_count()} CPU cores.", "",
              "## Results", "", "| Area | Check | Measured |", "| --- | --- | --- |"]
    report += [f"| {a} | {n} | {m or 'passed'} |" for a, n, m in results]
    report += ["", "Timings are from one local machine, one request at a time, and will differ on yours.", "",
               "## Screenshots", ""]
    for name, title in shots:
        width = 260 if "mobile" in name else 760
        report += [f"### {title}", "", f'<picture><img src="assets/tests/{name}.png" alt="{title.replace("`", "")}" width="{width}"></picture>', ""]
    report += ["## Run it yourself", "", "```bash",
               "git clone https://github.com/Mo3amed-Joe/hooksight.git && cd hooksight",
               "npm ci && npm test",
               "pip install playwright && playwright install chromium",
               "python3 test/ui/evidence.py", "```", "",
               "## Not covered", "",
               "- Deliveries sent by the real GitHub, Stripe or Shopify services. The run signs its own requests following each provider's scheme; a unit test also checks the vector published in GitHub's documentation.",
               "- The browser screens on macOS and Windows. The CI workflow runs the code tests on Linux, macOS and Windows.",
               "- Receiving through a public tunnel.", ""]
    open("docs/TESTING.md", "w").write("\n".join(report))


main()
