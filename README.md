# nodejs-mock-api

A tiny Express server that accepts **any** HTTP request and always answers `200 {"ok":true}`.
Every request is logged (method, path, headers, query, body), so you can see exactly what a caller sent.
Handy as a webhook or callback target while you build or test an integration.

## Requirements

- Node.js 22 or newer (24 LTS recommended — Node 20 is end-of-life)
- [pm2](https://pm2.keymetrics.io/) for hosting

## Quick start

```bash
npm install
npm start                      # runs on http://localhost:3999
```

Send a request:

```bash
curl 'http://localhost:3999/callback?s=123' \
  -H 'X-AUTH: 1234' \
  -H 'Content-Type: application/json' \
  -d '{"username": "abcd"}'
```

Any method (GET, POST, PUT, DELETE, ...) on any path works.

## Run with pm2

```bash
pm2 start ecosystem.config.js
pm2 logs nodejs-mock-api       # watch requests live
```

After changing `ecosystem.config.js`, reload it with:

```bash
pm2 delete nodejs-mock-api && pm2 start ecosystem.config.js
```

## Configuration

Settings live at the top of `ecosystem.config.js`:

| Setting | Default | What it does |
|---|---|---|
| `PORT` | `3999` | Port the server listens on |
| `LOG_MAX_BYTES` | `1048576` (1 MB) | Max size of the output log; the oldest requests are removed first |
| `LOG_FILE` | `logs/nodejs-mock-api-out.log` | File the app trims; must match pm2's `out_file` |
| `TRUST_PROXY_HOPS` | `2` | Proxies in front of the app (Cloudflare + local reverse proxy). Used to read the real client IP from `X-Forwarded-For`. Set `0` when nothing sits in front |

Log files:

- `logs/nodejs-mock-api-out.log` — requests
- `logs/nodejs-mock-api-error.log` — crashes only

## Log format

Each request is one indented JSON block, followed by a line of dashes:

```
{
  "time": "2026-11-26T09:43:10.512Z",
  "ip": "::1",
  "method": "POST",
  "path": "/callback",
  "headers": {
    "x-auth": "1234",
    "content-type": "application/json"
  },
  "query": {
    "s": "123"
  },
  "body": {
    "username": "abcd"
  }
}
--------------------------------------------------------------------------------
```

- A JSON body is shown as an object; any other body is shown as plain text.
- Rejected requests (see below) get an extra `"error"` field and still return 200.

## Limits and safety

- Bodies over **100 KB** are rejected (logged with an error, still 200).
- Compressed bodies (`Content-Encoding: gzip`, etc.) are not unpacked; they're rejected the same way.
- Requests time out after 15 s (headers after 10 s); at most 200 connections at once.
- pm2 restarts the app if it uses more than 300 MB of memory.
- Error responses never include stack traces.

**Before using it in production:**

- Restrict the port in your firewall to the callers you expect — there's no authentication.
- Logs contain every header, including `Authorization` and cookies. Keep the `logs/` folder private.
- Use HTTPS (e.g. nginx or Caddy in front) if real secrets pass through it.
- Keep `instances: 1` and `exec_mode: 'fork'` in the pm2 config, because the app trims the log file itself.
- The logged `ip` is only trustworthy if the origin accepts traffic from Cloudflare alone; a caller who reaches the origin directly can fake `X-Forwarded-For`.
