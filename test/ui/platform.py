"""Runs on a CI machine: the dashboard in real browser engines, then a real public tunnel.

Usage (after npm ci && npm test): python test/ui/platform.py
Downloads Cloudflare's `cloudflared` and opens a temporary public URL for this test run only.
"""
import hashlib, hmac, http.server, json, os, platform, re, stat, subprocess, sys, tarfile, tempfile, threading, time
import urllib.error, urllib.request
from playwright.sync_api import sync_playwright

PORT, SECRET = 4556, "test-secret-123"
BASE = f"http://localhost:{PORT}"
OS = platform.system()
OUT = "platform-results"
results = []


def check(name, condition, measured=""):
    results.append(f"{'PASS' if condition else 'FAIL'} {OS}: {name} {measured}".rstrip())
    print(results[-1], flush=True)
    assert condition, results[-1]


def sign(body):
    return "sha256=" + hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()


def request(url, body=None, headers={}):
    req = urllib.request.Request(url, body, {"user-agent": "hooksight-test", **headers})
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return res.status, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.read()


class App(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        data = self.rfile.read(int(self.headers.get("content-length", 0)))
        self.send_response(200 if self.headers.get("x-hub-signature-256") == sign(data) else 401)
        self.end_headers()

    def log_message(self, *args):
        pass


def dashboard():
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), App)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    body = b'{"action":"opened"}'
    with sync_playwright() as p:
        for engine in ["chromium", "firefox", "webkit"]:
            request(BASE + "/api/requests")
            page = getattr(p, engine).launch().new_page(viewport={"width": 1100, "height": 800})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("dialog", lambda d: d.accept())
            page.goto(BASE)
            page.wait_for_selector("#live.on")
            page.click("#test")
            page.locator("#list li").first.wait_for()
            check(f"{engine}: send test webhook appears live", True)
            request(BASE + "/hooks/github", body, {"x-hub-signature-256": sign(body)})
            page.locator("#list button").filter(has_text="/hooks/github").click()
            page.fill("#verify [name=secret]", SECRET)
            page.click("#verify button")
            page.wait_for_selector("#verify output.ok")
            check(f"{engine}: verify signature", True)
            page.fill("#audit [name=url]", f"http://127.0.0.1:{server.server_address[1]}/")
            page.fill("#audit [name=secret]", SECRET)
            page.click("#audit button.primary")
            page.wait_for_selector("#audit output.ok")
            check(f"{engine}: test my app", page.inner_text("#audit output") == "5 of 5 checks passed")
            with page.expect_download() as download:
                page.click("#save-test")
            check(f"{engine}: save as CI test downloads", download.value.suggested_filename == "webhook-test.json")
            page.screenshot(path=f"{OUT}/{OS}-{engine}.png", full_page=True)
            page.click("#clear")
            page.wait_for_selector("#empty", state="visible")
            check(f"{engine}: clear all, no JavaScript errors", not errors, str(errors) if errors else "")


def cloudflared():
    folder = tempfile.mkdtemp()
    arm = platform.machine().lower() in ("arm64", "aarch64")
    name = {"Linux": "cloudflared-linux-amd64", "Windows": "cloudflared-windows-amd64.exe",
            "Darwin": f"cloudflared-darwin-{'arm64' if arm else 'amd64'}.tgz"}[OS]
    path = os.path.join(folder, name)
    urllib.request.urlretrieve(f"https://github.com/cloudflare/cloudflared/releases/latest/download/{name}", path)
    if name.endswith(".tgz"):
        tarfile.open(path).extract("cloudflared", folder)
        path = os.path.join(folder, "cloudflared")
    os.chmod(path, os.stat(path).st_mode | stat.S_IEXEC)
    return path


def tunnel():
    log = os.path.join(tempfile.mkdtemp(), "tunnel.log")
    proc = subprocess.Popen([cloudflared(), "tunnel", "--url", BASE, "--logfile", log],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        url = None
        for _ in range(60):
            time.sleep(2)
            found = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", open(log).read() if os.path.exists(log) else "")
            if found:
                url = found.group(0)
                break
        check("tunnel: public address created", url is not None)
        body = b'{"via":"public internet"}'
        status = None
        time.sleep(15)
        for _ in range(30):
            try:
                status, _data = request(url + "/hooks/internet", body, {"x-hub-signature-256": sign(body)})
                if status == 200:
                    break
            except OSError as error:
                status = str(error)
            time.sleep(4)
        check("tunnel: webhook sent over the internet is accepted", status == 200, f"({status})")
        saved = next(r for r in json.loads(request(BASE + "/api/requests")[1]) if r["path"] == "/hooks/internet")
        verdict = json.loads(request(f"{BASE}/api/requests/{saved['id']}/verify",
                                     json.dumps({"scheme": "github", "secret": SECRET}).encode())[1])
        check("tunnel: body arrived unchanged and the signature verifies", verdict["valid"])
        for path in ("/", "/api/requests"):
            status = request(url + path)[0]
            check(f"tunnel: dashboard {path} is closed to the public", status == 403, f"(HTTP {status})")
    finally:
        proc.terminate()


os.makedirs(OUT, exist_ok=True)
app = subprocess.Popen(["node", "dist/src/cli.js", "--port", str(PORT)], stdout=subprocess.PIPE, text=True)
app.stdout.readline()
failed = []
try:
    for part in (dashboard, tunnel):
        try:
            part()
        except Exception as error:
            failed.append(f"{part.__name__}: {error}")
            print("ERROR", failed[-1], flush=True)
finally:
    app.terminate()
    open(f"{OUT}/{OS}.txt", "w").write("\n".join(results + failed) + "\n")
sys.exit(1 if failed else 0)
