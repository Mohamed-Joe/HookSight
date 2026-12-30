<div align="center">

<picture><img src="docs/assets/readme/hero.svg" alt="HookSight: catch, inspect, verify and replay webhooks on your own machine" width="440"></picture>

<p>
<a href="#run-it"><picture><img src="docs/assets/readme/nav-run.svg" alt="Run" width="62"></picture></a>
<a href="#the-platform"><picture><img src="docs/assets/readme/nav-platform.svg" alt="Platform" width="62"></picture></a>
<a href="#how-it-works"><picture><img src="docs/assets/readme/nav-flow.svg" alt="How it works" width="62"></picture></a>
<a href="#commands"><picture><img src="docs/assets/readme/nav-commands.svg" alt="Commands" width="62"></picture></a>
<a href="#errors-and-fixes"><picture><img src="docs/assets/readme/nav-errors.svg" alt="Errors" width="62"></picture></a>
</p>

[Usage](docs/USAGE.md) &nbsp;·&nbsp; [API](docs/API.md) &nbsp;·&nbsp; [Architecture](docs/ARCHITECTURE.md) &nbsp;·&nbsp; [Security](docs/SECURITY.md) &nbsp;·&nbsp; [Test report](docs/TESTING.md)

</div>

When a webhook misbehaves you need to know three things: **what arrived**, **whether the signature is right**, and **what your code does when it arrives again**. HookSight answers all three on your own computer. No account, no cloud, no runtime dependencies.

<a name="run-it"></a>

## <picture><img src="docs/assets/icons/section-play.svg" width="22" height="22" align="absmiddle" alt=""></picture> Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npx github:Mohamed-Joe/HookSight
```

<picture><img src="docs/assets/readme/terminal.svg" alt="Terminal output after starting HookSight: the dashboard and webhook addresses" width="440"></picture>

1. Open `http://localhost:4000`.
2. Press **Send test webhook**, or send your own to `http://localhost:4000/hooks`.
3. Click a request: read it, verify it, test your app with it, replay it.

<a name="the-platform"></a>

## <picture><img src="docs/assets/icons/section-monitor.svg" width="22" height="22" align="absmiddle" alt=""></picture> The platform

One screen: the list of requests on the left, the selected request on the right.

<picture><img src="docs/assets/screenshot.png" alt="The HookSight dashboard with a captured, verified and replayed GitHub webhook" width="100%"></picture>

| Control | What it does |
|---|---|
| **Send test webhook** | Creates a request so you can try everything at once |
| **Copy** | Copies your webhook address |
| **Copy as cURL** | Turns the request into a command you can share |
| **Verify** | Checks the signature: GitHub, Stripe, Shopify or any HMAC SHA-256 header |
| **Test my app** | Sends the event to your app signed, forged, altered and unsigned, and reports what it wrongly accepts |
| **Save as CI test** | Downloads that check as a file you can run in a terminal or CI |
| **Replay** | Sends the exact bytes and headers to a URL you type, and shows the answer |
| **Delete** / **Clear all** | Removes one request, or all of them after asking |

<details>
<summary><b>Signature accepted and rejected (screenshots)</b></summary>

<picture><img src="docs/assets/tests/04-github-verified.png" alt="A GitHub signature that matches" width="100%"></picture>

<picture><img src="docs/assets/tests/03-github-rejected.png" alt="A GitHub signature rejected because the secret is wrong" width="100%"></picture>

</details>

<a name="how-it-works"></a>

## <picture><img src="docs/assets/icons/section-workflow.svg" width="22" height="22" align="absmiddle" alt=""></picture> How it works

<picture><img src="docs/assets/readme/how-it-works.svg" alt="The sender posts to HookSight, which captures, answers 200, shows and verifies the request, then replays or forwards it to your app" width="440"></picture>

<a name="test-your-app-not-just-the-webhook"></a>

## <picture><img src="docs/assets/icons/section-shield-check.svg" width="22" height="22" align="absmiddle" alt=""></picture> Test your app, not just the webhook

Capture one real event, then let HookSight attack your own endpoint with it.

| Sent to your app | A safe app answers |
|---|---|
| Correctly signed | 2xx |
| Same event again | 2xx |
| Signed with a wrong secret | 4xx |
| Body changed after signing | 4xx |
| No signature | 4xx |
| Signed 10 minutes ago (Stripe) | 4xx |

1. Select a request, open **Test my app**, enter your URL, provider and secret, then press **Run tests**.
2. Press **Save as CI test** to download `webhook-test.json`.
3. Run it anywhere, including CI, with your app started:

```bash
WEBHOOK_SECRET=your_secret npx github:Mohamed-Joe/HookSight audit webhook-test.json --url http://localhost:3000/webhook
```

The exit code is 1 when a check fails. The file holds no secret, but it does hold the event body: remove private data before committing it. The checks read HTTP status codes only, so they cannot prove that a repeated event was processed once. Run them against a development copy.

<picture><img src="docs/assets/tests/12-audit-weak.png" alt="Test my app catching an application that does not check signatures" width="760"></picture>

<a name="commands"></a>

## <picture><img src="docs/assets/icons/section-terminal.svg" width="22" height="22" align="absmiddle" alt=""></picture> Commands

| Command | Result |
|---|---|
| `hooksight` | Starts on port 4000, reachable from this computer only |
| `hooksight --port 5000` | Uses another port |
| `hooksight --forward http://localhost:3000/webhook` | Passes every webhook on to your app |
| `hooksight --save requests.json` | Keeps requests between runs |
| `hooksight --max 500` | Keeps 500 requests instead of 200 |
| `hooksight --host 0.0.0.0` | Accepts webhooks from your network; the dashboard stays local |
| `hooksight audit webhook-test.json --url <url>` | Runs a saved test; the secret comes from `WEBHOOK_SECRET` |
| `hooksight --help` / `--version` | Help and version |

With `npx`, put the options at the end: `npx github:Mohamed-Joe/HookSight --port 5000`.

<a name="connect-a-service"></a>

## <picture><img src="docs/assets/icons/section-plug.svg" width="22" height="22" align="absmiddle" alt=""></picture> Connect a service

Services on the internet cannot reach `localhost`. Run a tunnel of your choice to port 4000, keep its original Host header ([why](docs/SECURITY.md)), then:

| Service | Where to paste `https://<your-tunnel>/hooks`, and the secret |
|---|---|
| GitHub | Repository → Settings → Webhooks → Payload URL<br>**Secret:** The secret you set on that webhook |
| Stripe | Workbench → Webhooks → Endpoint URL<br>**Secret:** The endpoint signing secret (`whsec_...`) |
| Shopify | Settings → Notifications → Webhooks<br>**Secret:** The signing key shown on that page |

<a name="errors-and-fixes"></a>

## <picture><img src="docs/assets/icons/section-wrench.svg" width="22" height="22" align="absmiddle" alt=""></picture> Errors and fixes

| You see | Why, and how to fix it |
|---|---|
| `port 4000 is already in use` | Another program has the port<br>**Fix:** `hooksight --port 4001` |
| `--port must be a number from 0 to 65535` | Bad option value<br>**Fix:** Give a whole number |
| `Unknown option '--x'` | Misspelled option<br>**Fix:** `hooksight --help` |
| `Cannot write <file>` | The `--save` folder is missing or read-only<br>**Fix:** Create the folder or choose another path |
| `Cannot read <file>` | The saved file is not valid JSON<br>**Fix:** Delete it or choose another path |
| `Signature does not match` | Wrong secret, or the body was changed on the way<br>**Fix:** Copy the secret again; check your tunnel does not rewrite bodies |
| `The request has no "…" header` | Wrong provider selected, or no secret set at the sender<br>**Fix:** Pick the right provider and set a secret |
| `The Stripe header has no timestamp` | The header is not a Stripe signature<br>**Fix:** Choose **Other (HMAC SHA-256)** |
| `it is …s old` (Stripe note) | The event is older than 300 s<br>**Fix:** Trigger a new event before testing with Stripe's library |
| `connect ECONNREFUSED` on replay or forward | Your app is not running at that address<br>**Fix:** Start it and check the port |
| `Only http and https targets are allowed` | Unsupported URL<br>**Fix:** Use `http://` or `https://` |
| `set the WEBHOOK_SECRET environment variable…` | `audit` needs the secret<br>**Fix:** Set it for that command |
| `… is not a test saved by HookSight` | Wrong file given to `audit`<br>**Fix:** Use the file from **Save as CI test** |
| `Correctly signed event is accepted` fails | Wrong URL or secret<br>**Fix:** Fix that first; the other checks are skipped |
| `Body is larger than 1 MB` (413) | Over the size limit<br>**Fix:** Send a smaller payload |
| `The dashboard is only available on this computer` (403) | Opened through a tunnel or another machine<br>**Fix:** Open `http://localhost:4000` locally |
| **Reconnecting** badge | HookSight stopped<br>**Fix:** Start it again |

<a name="tested-with-proof"></a>

## <picture><img src="docs/assets/icons/section-clipboard-check.svg" width="22" height="22" align="absmiddle" alt=""></picture> Tested, with proof

The [**test report**](docs/TESTING.md) lists every check from a real end-to-end run, with screenshots, measured timings, what is not covered, and one command to reproduce it.

<a name="limits"></a>

## <picture><img src="docs/assets/icons/section-gauge.svg" width="22" height="22" align="absmiddle" alt=""></picture> Limits

- Request bodies up to 1 MB; the newest 200 requests are kept.
- HookSight always answers `200`. It does not simulate errors or custom responses.
- It is a development tool, not a production webhook gateway.

<a name="license"></a>

## <picture><img src="docs/assets/icons/section-scale.svg" width="22" height="22" align="absmiddle" alt=""></picture> License

[Apache-2.0](LICENSE). Copyright 2026 Mr. Joe.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/signature-dark.svg?v=2026">
    <img src="docs/assets/signature-light.svg?v=2026" alt="Signature of Mr. Joe, copyright 2026" width="260">
  </picture>
</p>
