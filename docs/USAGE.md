# Usage

## Install

| Way | Command |
|---|---|
| Run without installing | `npx github:Mohamed-Joe/HookSight` |
| Install globally | `npm install -g https://github.com/Mohamed-Joe/HookSight/archive/refs/heads/main.tar.gz` then `hooksight` |
| From source | `git clone https://github.com/Mohamed-Joe/HookSight && cd HookSight && npm install && npm start` |

## Options

| Option | Default | Meaning |
|---|---|---|
| `-p, --port <n>` | 4000 | Port to listen on |
| `--host <ip>` | 127.0.0.1 | Listen address. `0.0.0.0` lets other devices send webhooks |
| `-f, --forward <url>` | off | Send each webhook on to this URL (a target that loops back to HookSight is sent only once) |
| `-s, --save <file>` | off | Keep requests in a file |
| `--max <n>` | 200 | Number of requests to keep |
| `-h, --help` | | Show help |
| `-v, --version` | | Show version |

## Verify a signature

1. Select a request.
2. Choose the provider. For **Other**, type the header name.
3. Paste the signing secret and press **Verify**.

The secret is used for that check only and is not stored.

## Replay

Type your app's URL, for example `http://localhost:3000/webhook`, and press **Replay**. The status, time and first 5,000 characters of the reply are shown. Redirects are not followed, and a target has 10 seconds to answer.

Old Stripe events fail your app's own timestamp check when replayed. That is expected.

## Test my app

Select a captured request, fill in your webhook URL, the provider and the secret, and press **Run tests**. **Save as CI test** downloads the case; run it with:

```bash
WEBHOOK_SECRET=your_secret hooksight audit webhook-test.json --url http://localhost:3000/webhook
```

The exit code is 0 when every check passes and 1 otherwise. The captured request must carry the provider's signature header.

## Troubleshooting

| Message | Fix |
|---|---|
| `EADDRINUSE` | The port is taken. Use `--port 4001` |
| `The dashboard is only available on this computer` | Open it with `localhost` or `127.0.0.1` |
| Signature does not match | Check the secret and that no proxy rewrites the body |

## Remove

`npm uninstall -g hooksight`, and delete the file you passed to `--save`.
