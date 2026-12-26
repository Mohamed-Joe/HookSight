# Architecture

```
sender --> /hooks --> server --> store --> live dashboard
                        |                      |
                        +--> --forward         +--> verify / test my app / replay
```

| File | One job |
|---|---|
| `src/cli.ts` | Reads options and starts the server |
| `src/server.ts` | Routes HTTP requests |
| `src/store.ts` | Keeps requests in memory and in the optional file |
| `src/signatures.ts` | Checks signatures |
| `src/audit.ts` | Runs the signature checks against your app |
| `src/replay.ts` | Sends a stored request to a URL |
| `src/security.ts` | Decides who may use the dashboard and API |
| `src/types.ts` | Shared types |
| `ui/` | Dashboard: plain HTML, CSS and JavaScript |
| `test/` | Tests for signatures, the server and Test my app, plus an end-to-end run |

Bodies are stored as raw bytes, because a signature check fails if even one space changes.

## Develop

```
npm install
npm test
npm start
```

`dist/src` is committed so that installing from GitHub works without a build step. After changing `src/`, run `npm run build` and commit the result; CI fails if you forget.
