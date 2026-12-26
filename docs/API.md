# API

Base URL: `http://localhost:4000`. The API answers only to this computer.

| Method and path | Result |
|---|---|
| any `/hooks` or `/hooks/...` | Records the request. Returns `{"received":true,"id":"..."}` |
| `GET /api/requests` | All requests, newest first |
| `GET /api/requests/:id` | One request |
| `DELETE /api/requests/:id` | Delete one |
| `DELETE /api/requests` | Delete all |
| `POST /api/requests/:id/verify` | Body `{"scheme":"github","secret":"...","header":""}`. Schemes: `github`, `stripe`, `shopify`, `hmac` |
| POST | `/api/requests/:id/audit` | Body `{scheme, secret, header, url}`. Sends the signature checks to `url` and returns `{passed, total, checks}` |
| `POST /api/requests/:id/replay` | Body `{"url":"http://localhost:3000/webhook"}` |
| `GET /api/events` | Server-sent events, one `changed` message per change |

A request record holds `id`, `receivedAt`, `method`, `path`, `query`, `headers`, `body` (base64 of the raw bytes) and `size`.

## Example

```
curl -X POST http://localhost:4000/hooks/demo -d '{"hello":"world"}'
curl http://localhost:4000/api/requests
```
