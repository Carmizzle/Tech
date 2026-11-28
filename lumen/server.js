/**
 * Lumen — local server
 * ------------------------------------------------------------------
 * Zero dependencies. Needs Node.js 18+ (uses built-in fetch).
 *
 * Why a tiny server instead of a bare HTML file?
 *   - Your API keys stay on your machine in .env and are never put into
 *     browser code.
 *   - It avoids CORS problems with the AI providers.
 *   - It lets the Download buttons save files instead of opening tabs.
 *
 * Run:  node server.js   (or double-click start.bat on Windows)
 * Open: http://localhost:4321
 * ------------------------------------------------------------------
 */

const http = require("http");
const fs = require("fs");
const path = require("path");

// ── Load .env (tiny parser, no dependency) ─────────────────────────
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && !line.trim().startsWith("#")) {
      process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
    }
  }
}

// ════════════════════════════════════════════════════════════════════
//  🔑 API KEYS
//  Preferred: put them in the .env file (see .env.example).
//  Alternative: paste them directly between the quotes below.
// ════════════════════════════════════════════════════════════════════
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || ""; // ← or paste OpenRouter key here
const FAL_KEY = process.env.FAL_KEY || "";                       // ← or paste fal.ai key here
// ════════════════════════════════════════════════════════════════════

const PORT = Number(process.env.PORT) || 4321;
const DEFAULT_CHAT_MODEL = process.env.DEFAULT_CHAT_MODEL || "deepseek/deepseek-chat";

// fal.ai models the Studio is allowed to call. Add more here if you like.
const FAL_MODELS = {
  image: "fal-ai/flux/dev",                                   // text → image
  video: "fal-ai/kling-video/v2.1/standard/image-to-video",   // image → video
  videoFast: "fal-ai/wan-i2v",                                // cheaper/faster alt
};
const ALLOWED_FAL_MODELS = new Set(Object.values(FAL_MODELS));

const PUBLIC_DIR = path.join(__dirname, "public");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

// ── helpers ────────────────────────────────────────────────────────
function sendJSON(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("Request too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch { reject(new Error("Invalid JSON")); }
    });
    req.on("error", reject);
  });
}

// ── /api/status — tells the UI which keys are configured ───────────
function handleStatus(res) {
  sendJSON(res, 200, {
    openrouter: Boolean(OPENROUTER_API_KEY),
    fal: Boolean(FAL_KEY),
    defaultModel: DEFAULT_CHAT_MODEL,
    falModels: FAL_MODELS,
  });
}

// ── /api/chat — streams from OpenRouter (OpenAI-compatible) ────────
async function handleChat(req, res) {
  if (!OPENROUTER_API_KEY) return sendJSON(res, 400, { error: "OPENROUTER_API_KEY is missing. Add it to .env and restart." });
  const body = await readBody(req);
  const upstream = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://localhost",
      "X-Title": "Lumen",
    },
    body: JSON.stringify({
      model: body.model || DEFAULT_CHAT_MODEL,
      messages: body.messages || [],
      temperature: body.temperature ?? 0.9,
      max_tokens: body.max_tokens ?? 2048,
      stream: true,
    }),
  });

  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => "");
    return sendJSON(res, upstream.status || 502, { error: `OpenRouter error ${upstream.status}: ${text.slice(0, 500)}` });
  }

  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const reader = upstream.body.getReader();
  req.on("close", () => reader.cancel().catch(() => {}));
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

// ── /api/fal — submit a job to the fal queue & wait for result ─────
async function handleFal(req, res) {
  if (!FAL_KEY) return sendJSON(res, 400, { error: "FAL_KEY is missing. Add it to .env and restart." });
  const { model, input } = await readBody(req);
  if (!ALLOWED_FAL_MODELS.has(model)) return sendJSON(res, 400, { error: `Model not allowed: ${model}` });

  const headers = { Authorization: `Key ${FAL_KEY}`, "Content-Type": "application/json" };
  const submit = await fetch(`https://queue.fal.run/${model}`, { method: "POST", headers, body: JSON.stringify(input || {}) });
  const job = await submit.json().catch(() => ({}));
  if (!submit.ok) return sendJSON(res, submit.status, { error: job.detail ? JSON.stringify(job.detail) : `fal submit failed (${submit.status})` });

  // Poll until done (video can take a few minutes).
  const started = Date.now();
  const TIMEOUT = 15 * 60 * 1000;
  while (Date.now() - started < TIMEOUT) {
    await new Promise((r) => setTimeout(r, 2500));
    const st = await fetch(job.status_url, { headers }).then((r) => r.json()).catch(() => ({}));
    if (st.status === "COMPLETED") {
      const result = await fetch(job.response_url, { headers });
      const data = await result.json().catch(() => ({}));
      if (!result.ok) return sendJSON(res, result.status, { error: data.detail ? JSON.stringify(data.detail) : "fal job failed" });
      return sendJSON(res, 200, data);
    }
    if (st.status === "FAILED" || st.error) return sendJSON(res, 502, { error: st.error || "fal job failed" });
  }
  sendJSON(res, 504, { error: "Timed out waiting for fal.ai" });
}

// ── /api/download?url=…&name=… — save fal output as a file ─────────
async function handleDownload(req, res, url) {
  const target = url.searchParams.get("url") || "";
  const name = (url.searchParams.get("name") || "lumen-file").replace(/[^\w.-]/g, "_");
  let host;
  try { host = new URL(target).hostname; } catch { return sendJSON(res, 400, { error: "Bad url" }); }
  // Only proxy fal's own CDN hosts.
  if (!/(^|\.)fal\.(media|ai|run)$/.test(host) && host !== "storage.googleapis.com") {
    return sendJSON(res, 400, { error: "Host not allowed" });
  }
  const r = await fetch(target);
  if (!r.ok || !r.body) return sendJSON(res, 502, { error: "Download failed" });
  res.writeHead(200, {
    "Content-Type": r.headers.get("content-type") || "application/octet-stream",
    "Content-Disposition": `attachment; filename="${name}"`,
  });
  const reader = r.body.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

// ── static files ───────────────────────────────────────────────────
function serveStatic(res, pathname) {
  const file = path.normalize(path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}

// ── router ─────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === "/api/status") return handleStatus(res);
    if (url.pathname === "/api/chat" && req.method === "POST") return await handleChat(req, res);
    if (url.pathname === "/api/fal" && req.method === "POST") return await handleFal(req, res);
    if (url.pathname === "/api/download") return await handleDownload(req, res, url);
    return serveStatic(res, url.pathname);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) sendJSON(res, 500, { error: e.message || "Server error" });
    else res.end();
  }
});

// Bind to localhost only — nothing on your network can reach it.
server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n  Lumen running →  http://localhost:${PORT}`);
  console.log(`  OpenRouter key: ${OPENROUTER_API_KEY ? "✓ loaded" : "✗ missing (Writer disabled)"}`);
  console.log(`  fal.ai key:     ${FAL_KEY ? "✓ loaded" : "✗ missing (Studio disabled)"}\n`);
});
