const fs = require('fs');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3999;
const LOG_FILE = process.env.LOG_FILE; // pm2's out_file path (set in ecosystem.config.js); unset → no trimming
const LOG_DELIMITER = '-'.repeat(80); // line printed after each request; trimLog cuts on it
const LOG_MAX_BYTES = Number(process.env.LOG_MAX_BYTES ?? 1024 * 1024); // default 1MB
if (!Number.isInteger(LOG_MAX_BYTES) || LOG_MAX_BYTES <= 0) {
  throw new Error(`LOG_MAX_BYTES must be a positive integer (bytes), got "${process.env.LOG_MAX_BYTES}"`);
}

// Keep pm2's log file at most LOG_MAX_BYTES by dropping the oldest entries first.
// Rewrites in place (not rename) so pm2's open append handle keeps writing to the same file.
// chisle: a line pm2 appends during the rewrite can be lost; acceptable for a mock log.
function trimLog() {
  if (!LOG_FILE) return;
  let size;
  try { size = fs.statSync(LOG_FILE).size; } catch { return; }
  if (size <= LOG_MAX_BYTES) return;
  const buf = fs.readFileSync(LOG_FILE);
  const cut = `\n${LOG_DELIMITER}\n`;
  const at = buf.indexOf(cut, buf.length - LOG_MAX_BYTES - cut.length); // cut right after a delimiter line
  fs.writeFileSync(LOG_FILE, at === -1 ? '' : buf.subarray(at + cut.length));
}

// Number of proxies in front of the app (e.g. Cloudflare + local reverse proxy = 2).
// Express then reads the real client IP from X-Forwarded-For. 0 = no proxy, use the socket address.
const TRUST_PROXY_HOPS = Number(process.env.TRUST_PROXY_HOPS ?? 0);
if (!Number.isInteger(TRUST_PROXY_HOPS) || TRUST_PROXY_HOPS < 0) {
  throw new Error(`TRUST_PROXY_HOPS must be a non-negative integer, got "${process.env.TRUST_PROXY_HOPS}"`);
}

app.disable('x-powered-by');
app.set('trust proxy', TRUST_PROXY_HOPS);

// Read every body as plain text, even with no/invalid Content-Type, so bad JSON never fails the request.
// inflate: false → compressed bodies are rejected (and logged) instead of unpacked into huge log lines.
app.use(express.text({ type: () => true, limit: '100kb', inflate: false }));

// Show a JSON body as an object for readability; anything else stays as the raw text.
function parseBody(body) {
  if (typeof body !== 'string') return '';
  try { return JSON.parse(body); } catch { return body; }
}

// One indented JSON block per request, followed by a LOG_DELIMITER line.
function logRequest(req, error) {
  console.log(JSON.stringify({
    time: new Date().toISOString(),
    ip: req.ip,
    method: req.method,
    path: req.path,
    headers: req.headers,
    query: req.query,
    body: parseBody(req.body),
    ...(error && { error }),
  }, null, 2) + '\n' + LOG_DELIMITER);
  trimLog();
}

// Catch-all: any method, any path → log it, reply 200.
app.use((req, res) => {
  logRequest(req);
  res.status(200).json({ ok: true });
});

// Body errors (too large, bad charset, bad gzip) → still log and reply 200, never leak a stack trace.
app.use((err, req, res, next) => {
  logRequest(req, err.message);
  res.status(200).json({ ok: true });
});

const server = app.listen(PORT, () => console.log(`mock api listening on port ${PORT}`));

// Stop slow or stalled clients from holding memory and sockets.
server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.maxConnections = 200;
