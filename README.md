<div align="center">

<picture><img src="docs/assets/banner.svg" alt="HookSight: catch, inspect, verify and replay webhooks on your own machine" width="520"></picture>

[**Download ZIP**](https://github.com/Mo3amed-Joe/hooksight/archive/refs/heads/main.zip) &nbsp;&middot;&nbsp; [**Usage**](docs/USAGE.md) &nbsp;&middot;&nbsp; [**API**](docs/API.md) &nbsp;&middot;&nbsp; [**Architecture**](docs/ARCHITECTURE.md) &nbsp;&middot;&nbsp; [**Security**](docs/SECURITY.md) · [Test report](docs/TESTING.md)

</div>

**HookSight** is a small tool for developers who work with webhooks. It gives you a local address, records everything sent to it, shows it in a live dashboard, checks the signature, and sends the same request to your app as many times as you need.

No account, no cloud, no runtime dependencies.

## Quick start

You need [Node.js](https://nodejs.org) 20 or newer.

```
npx github:Mo3amed-Joe/hooksight
```

1. Open `http://localhost:4000`.
2. Press **Send test webhook**, or send your own to `http://localhost:4000/hooks`.
3. Click a request to see its body and headers.

## What you can do

| Feature | What it does |
|---|---|
| Live list | New requests appear without refreshing |
| Inspect | Method, path, query, headers and formatted body |
| Verify | GitHub, Stripe, Shopify, or any HMAC SHA-256 header |
| Replay | Sends the exact bytes and headers to a URL you choose |
| Forward | `--forward <url>` passes every webhook on to your app |
| Keep | `--save <file>` keeps requests between runs |
| cURL | Copies a request as a command |

<p align="center"><picture><img src="docs/assets/screenshot.png" alt="The HookSight dashboard showing a verified and replayed GitHub webhook" width="100%"></picture></p>

## Tested, with proof

[**Test report**](docs/TESTING.md): every check from a real end-to-end run, with screenshots, measured timings, what is not covered, and one command to reproduce it.

## Receiving from the internet

Services such as GitHub cannot reach `localhost`. Run a tunnel of your choice to port 4000 and give the service `https://<your-tunnel>/hooks`. Keep the tunnel's original Host header so the dashboard stays private ([details](docs/SECURITY.md)).

## Limits

- Request bodies up to 1 MB.
- The newest 200 requests are kept (`--max` changes this).
- HookSight always answers `200`. It does not simulate errors or custom responses.
- It is a development tool, not a production webhook gateway.

## License

[Apache-2.0](LICENSE). Copyright 2026 Mr. Joe.
