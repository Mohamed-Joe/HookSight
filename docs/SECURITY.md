# Security

- HookSight listens on `127.0.0.1` unless you change `--host`.
- `/hooks` accepts anything from anyone who can reach it.
- The dashboard and API require a connection from this computer, a local `Host` name and a matching `Origin`.
- A tunnel connects from this computer. The `Host` check keeps the dashboard closed to tunnel visitors, so **do not** configure the tunnel to rewrite the Host header to `localhost`.
- Webhook content is shown as text only, never as HTML.
- Signing secrets are not stored or logged.
- **Test my app** sends forged and unsigned requests to the URL you type. Point it only at an application you own, on a development copy.
- A saved test file has no secret and no `Authorization` or `Cookie` header, but it keeps the event body and other headers. Check it before committing.
- A `--save` file contains full requests, which may include tokens. It is created readable by you only (on Linux and macOS). Do not commit it.

To report a problem, open an issue without including real secrets.
