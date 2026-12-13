// Rạp "38%": static files + the show state over Server-Sent Events. No runtime dependencies.
//   node server.js               → port 5180
//   node server.js --port=5181   → another port
// Three kinds of client, one server:
//   /            phone   (scan the QR): name, wardrobe, seat, reactions, votes
//   /screen      projector (no controls): the cinema in 3D, the MC, the film, the live vote
//   /host        moderator dashboard: every button, live script editing, seat plan, votes, preview
// State lives in RAM (lib/show.js), so run ONE instance (Render: never scale above 1).
import { createServer } from "node:http";
import { stat } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { randomBytes, createHash } from "node:crypto";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Show } from "./lib/show.js";
import { SEGMENTS } from "./shared/show.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const pub = join(root, "public");
const argPort = process.argv.find((a) => a.startsWith("--port="))?.slice("--port=".length);
const PORT = Number(argPort || process.env.PORT) || 5180;
const HOST_KEY = process.env.HOST_KEY || randomBytes(3).toString("hex");
const ELEVEN_KEY = process.env.ELEVENLABS_API_KEY || "";
const MC_VOICE = process.env.MC_VOICE_ID || "";
const ELEVEN_MODEL = process.env.ELEVENLABS_MODEL || "eleven_v4";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".ico": "image/x-icon", ".map": "application/json",
};
const ROUTES = { "/": "/index.html", "/screen": "/screen.html", "/host": "/host.html" };

// ---------------------------------------------------------------- addresses for the QR code
function lanUrls() {
  const found = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if ((a.family !== "IPv4" && a.family !== 4) || a.internal) continue;
      const virtual = /vethernet|wsl|hyper-v|virtual|vmware|vbox|docker|tailscale|zerotier|loopback|radmin|hamachi|vpn|wireguard|nordlynx|tap-/i.test(name) || a.address.startsWith("169.254.");
      found.push({ url: `http://${a.address}:${PORT}`, virtual });
    }
  }
  return found.sort((a, b) => a.virtual - b.virtual).map((f) => f.url);
}
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, "");
const JOIN_URLS = PUBLIC_URL ? [PUBLIC_URL] : lanUrls();
let joinUrl = JOIN_URLS[0] ?? `http://localhost:${PORT}`;

// ---------------------------------------------------------------- clients
/** @type {Set<{res: import('node:http').ServerResponse, role: string, pid?: string}>} */
const clients = new Set();
const send = (c, event, data) => { try { c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { /* closed */ } };
const each = (fn, pred = () => true) => { for (const c of clients) if (pred(c)) fn(c); };
const isStaff = (c) => c.role === "screen" || c.role === "host";

const show = new Show({
  onChange: (what) => dirty.add(what),
  onCmd: (cmd) => each((c) => send(c, "cmd", cmd), (c) => c.role === "screen"),
  onReact: (r) => each((c) => send(c, "react", r), isStaff),
  onKick: (id, wipe) => each((c) => { send(c, "kicked", { wipe: !!wipe }); c.res.end(); clients.delete(c); }, (c) => c.pid === id),
  audioFor: (id) => existsSync(join(pub, "audio", `mc-${id}.mp3`)),
});

// Batch everything that changed within one tick into one message per client.
const dirty = new Set();
setInterval(flush, 90);
function flush() {
  if (!dirty.size) return;
  const what = new Set(dirty);
  dirty.clear();
  const state = what.has("state") ? { ...show.publicState(), joinUrl } : null;
  const roster = what.has("roster") ? show.roster() : null;
  const host = what.has("host") || what.has("state") || what.has("roster") ? show.hostState() : null;
  for (const c of clients) {
    if (state) send(c, "state", state);
    if (roster) send(c, "roster", roster);
    if (c.role === "host" && host) send(c, "host", host);
    if (c.role === "phone" && (what.has("state") || what.has("roster"))) {
      const p = show.players.get(c.pid);
      if (p) send(c, "me", show.me(p));
    }
  }
}
// proxies (Render included) drop silent connections
setInterval(() => each((c) => { try { c.res.write(": ping\n\n"); } catch { /* closed */ } }), 20000);

function openStream(req, res, url) {
  const role = url.searchParams.get("role") ?? "phone";
  const c = { res, role };
  if (role === "screen" || role === "host") {
    if (url.searchParams.get("key") !== HOST_KEY) return json(res, 403, { error: "Sai mã điều khiển" });
    c.preview = url.searchParams.get("preview") === "1";
  } else {
    const p = show.auth(url.searchParams.get("id"), url.searchParams.get("token"));
    if (!p) return json(res, 401, { error: "unknown" });
    c.pid = p.id;
    p.conns++;
    if (p.conns === 1) show.changed("roster", "host");
  }
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.write("retry: 1500\n\n");
  clients.add(c);
  if (role === "screen" && !c.preview) { show.screen.online++; show.changed("host"); }
  send(c, "state", { ...show.publicState(), joinUrl });
  send(c, "roster", show.roster());
  if (role === "host") send(c, "host", show.hostState());
  if (c.pid) send(c, "me", show.me(show.players.get(c.pid)));
  req.on("close", () => {
    clients.delete(c);
    if (role === "screen" && !c.preview) { show.screen.online = Math.max(0, show.screen.online - 1); show.changed("host"); }
    const p = c.pid && show.players.get(c.pid);
    if (p) { p.conns = Math.max(0, p.conns - 1); if (!p.conns) show.changed("roster", "host"); }
  });
}

// ---------------------------------------------------------------- HTTP helpers
function json(res, code, body) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}
async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const ch of req) { size += ch.length; if (size > 64 * 1024) throw new Error("too big"); chunks.push(ch); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

async function serveFile(req, res, path) {
  const file = normalize(join(pub, path));
  if (!file.startsWith(pub + sep)) return json(res, 403, { error: "no" });
  let st;
  try { st = await stat(file); } catch { return json(res, 404, { error: "Không có file" }); }
  if (!st.isFile()) return json(res, 404, { error: "Không có file" });
  const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
  const media = /\.(mp4|mp3)$/i.test(file);
  const headers = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": media ? "public, max-age=86400" : "no-cache" };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (range && media) {
    let start = range[1] ? Number(range[1]) : st.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : st.size - 1;
    start = Math.max(0, start); end = Math.min(end, st.size - 1);
    if (start > end) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${st.size}`, "Content-Length": end - start + 1 });
    if (req.method === "HEAD") return res.end();
    return createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, "Content-Length": st.size });
  if (req.method === "HEAD") return res.end();
  createReadStream(file).pipe(res);
}

// ---------------------------------------------------------------- live MC recordings (optional, ElevenLabs)
// The API key never leaves this process: browsers only ever learn `voice: true/false` from /api/info. What the
// moderator CAN do is spend credits, so a recording is limited to a line that is in the MC script right now (≤ 400
// characters, show.setLineText caps it), one at a time, never twice for the same text, and RECORD_MAX per server run.
const RECORD_MAX = /^\d+$/.test(process.env.RECORD_MAX ?? "") ? Number(process.env.RECORD_MAX) : 30; // 0 = recording off
const liveFiles = new Map(); // hash -> Buffer
let recordCount = 0, recording = false;
async function recordLine(text) {
  if (!ELEVEN_KEY || !MC_VOICE) throw new Error("Server chưa có ELEVENLABS_API_KEY / MC_VOICE_ID");
  if (!show.mc.some((l) => l.text === text)) throw new Error("Chỉ thu được câu đang có trong lời MC");
  if (show.liveAudio.has(text)) return;
  if (recording) throw new Error("Đang thu một câu khác, chờ vài giây");
  if (recordCount >= RECORD_MAX) throw new Error(`Đã thu đủ ${RECORD_MAX} câu trong lần chạy này (giới hạn để không tốn credit)`);
  recording = true;
  recordCount++;
  try { await synth(text); } finally { recording = false; }
}
async function synth(text) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${MC_VOICE}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": ELEVEN_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: ELEVEN_MODEL, language_code: "vi", voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.35, use_speaker_boost: true } }),
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const hash = createHash("sha1").update(text).digest("hex").slice(0, 12);
  liveFiles.set(hash, buf);
  show.liveAudio.set(text, `/live-audio/${hash}.mp3`);
  show.changed("state", "host");
}

async function fetchYoutubeTitle(videoId) {
  if (!videoId) return;
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 4500);
    const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`, { signal: ac.signal });
    clearTimeout(t);
    if (!r.ok) return;
    const d = await r.json().catch(() => null);
    if (d?.title) show.setMusic({ videoId, title: d.author_name ? `${d.title} · ${d.author_name}` : d.title });
  } catch { /* offline or blocked: keep fallback label */ }
}

// ---------------------------------------------------------------- API
const PHONE_ACTIONS = {
  name: (p, b) => show.setName(p, b.name),
  look: (p, b) => show.setLook(p, b.look),
  seat: (p, b) => (b.seat == null ? show.leaveSeat(p) : show.takeSeat(p, Number(b.seat))),
  vote: (p, b) => show.castVote(p, String(b.key ?? "")),
  react: (p, b) => show.react(p, String(b.emoji ?? "")),
};

const HOST_ACTIONS = {
  next: () => show.next(),
  start: () => show.start(),
  line: (b) => (show.gotoLine(Number(b.i)), true),
  prevLine: () => (show.prevLine(), true),
  mcExit: () => (show.mcExit(), true),
  play: (b) => show.playSegment(String(b.seg)),
  openVote: (b) => show.openVote(String(b.choice)),
  closeVote: () => show.closeVote(),
  extend: (b) => show.extendVote(Number(b.secs) || 15),
  winner: (b) => show.setWinner(String(b.key)),
  playWinner: () => show.playWinner(),
  flashback: (b) => show.flashback(b.choice ? String(b.choice) : undefined),
  finish: () => show.finish(),
  pause: (b) => show.setPaused(!!b.on),
  seek: (b) => { if (show.phase !== "film") return false; show.onCmd({ cmd: "seek", to: b.to, token: show.segToken }); return true; },
  setLine: (b) => show.setLineText(Number(b.i), b.text),
  addLine: (b) => show.addLine(b.after == null ? undefined : Number(b.after), b.text),
  removeLine: (b) => show.removeLine(Number(b.i)),
  resetLines: () => (show.resetLines(), true),
  setting: (b) => show.setSetting(String(b.key), b.value),
  kick: (b) => show.kick(String(b.id)),
  move: (b) => show.moveSeat(String(b.id), b.seat == null ? null : Number(b.seat)),
  rename: (b) => show.rename(String(b.id), b.name),
  resetShow: () => (show.resetShow(), true),
  resetAll: () => (show.resetAll(), true),
  wipeAll: () => { show.wipeAll(); liveFiles.clear(); return true; },
  joinUrl: (b) => { const u = String(b.url ?? "").trim(); if (!/^https?:\/\//.test(u)) return false; joinUrl = u.replace(/\/+$/, ""); show.changed("state"); return true; },
  music: (b) => {
    const r = show.setMusic(b);
    if (r?.ok && typeof b.url === "string" && r.videoId) fetchYoutubeTitle(r.videoId);
    return r;
  },
  reload: () => { show.onCmd({ cmd: "reload" }); return true; },
};

const SCREEN_ACTIONS = {
  ended: (b) => show.segmentEnded(Number(b.token)),
  spoken: (b) => show.lineSpoken(Number(b.i)),
  progress: (b) => {
    if (b.token !== show.segToken) return false;
    show.screen.progress = { seg: show.seg, t: Number(b.t) || 0, dur: Number(b.dur) || 0, paused: !!b.paused, at: Date.now() };
    show.changed("host");
    return true;
  },
  preload: (b) => { show.screen.preload = { done: Number(b.done) || 0, total: Number(b.total) || 0, bytes: Number(b.bytes) || 0, local: !!b.local || !!show.screen.preload?.local, armed: !!b.armed }; show.changed("host"); return true; },
  musicError: (b) => { show.setMusic({ error: String(b.error ?? "") }); return true; },
  musicTitle: (b) => { show.setMusic({ videoId: String(b.videoId ?? ""), title: String(b.title ?? "") }); return true; },
};

async function api(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean); // api, <group>, <action>
  const b = req.method === "POST" ? await body(req) : {};
  if (parts[1] === "join") {
    const r = show.join(b.name, b.look, Number.isInteger(b.seat) ? b.seat : undefined);
    return json(res, r.error ? 400 : 200, r);
  }
  if (parts[1] === "me") {
    const p = show.auth(b.id, b.token);
    if (!p) return json(res, 401, { error: "unknown" });
    const fn = PHONE_ACTIONS[parts[2]];
    if (!fn) return json(res, 404, { error: "?" });
    const r = fn(p, b);
    return json(res, r?.error ? 400 : 200, r ?? { ok: true });
  }
  if (parts[1] === "host" || parts[1] === "screen") {
    if (url.searchParams.get("key") !== HOST_KEY && b.key !== HOST_KEY) return json(res, 403, { error: "Sai mã điều khiển" });
    if (parts[1] === "host" && parts[2] === "record") {
      try { await recordLine(String(b.text ?? "").trim()); return json(res, 200, { ok: true }); } catch (e) { return json(res, 400, { error: String(e.message ?? e) }); }
    }
    const table = parts[1] === "host" ? HOST_ACTIONS : SCREEN_ACTIONS;
    const fn = table[parts[2]];
    if (!fn) return json(res, 404, { error: "?" });
    const resVal = fn(b);
    if (resVal && typeof resVal === "object") return json(res, resVal.error ? 400 : 200, resVal);
    return json(res, resVal === false ? 409 : 200, { ok: resVal !== false });
  }
  if (parts[1] === "info") {
    return json(res, 200, {
      joinUrl,
      segments: Object.keys(SEGMENTS),
      voice: !!(ELEVEN_KEY && MC_VOICE),
      seatsTaken: show.seats.filter(Boolean).length,
      seatCount: show.seats.length,
      playersCount: show.players.size,
      phase: show.phase,
    });
  }
  json(res, 404, { error: "?" });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/events") return openStream(req, res, url);
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (url.pathname.startsWith("/live-audio/")) {
      const buf = liveFiles.get(url.pathname.slice(12).replace(/\.mp3$/, ""));
      if (!buf) return json(res, 404, { error: "Không có file" });
      res.writeHead(200, { "Content-Type": "audio/mpeg", "Content-Length": buf.length, "Cache-Control": "no-cache" });
      return res.end(buf);
    }
    if (url.pathname === "/healthz") return json(res, 200, { ok: true });
    if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "GET" });
    return await serveFile(req, res, ROUTES[url.pathname] ?? decodeURIComponent(url.pathname));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: "Lỗi server" });
  }
});
server.on("error", (err) => {
  if (err.code === "EADDRINUSE") console.error(`Cổng ${PORT} đang bị dùng. Tắt server cũ hoặc chạy: node server.js --port=${PORT + 1}`);
  else console.error(err);
  process.exit(1);
});
server.listen(PORT, () => {
  const base = PUBLIC_URL || `http://localhost:${PORT}`;
  console.log(`\n  Rạp "38%" đang chạy\n`);
  console.log(`  Máy chiếu:          ${base}/screen?key=${HOST_KEY}`);
  console.log(`  Bảng điều khiển:    ${base}/host?key=${HOST_KEY}`);
  console.log(`  Điện thoại (QR):    ${joinUrl}`);
  if (!PUBLIC_URL && JOIN_URLS.length > 1) console.log(`  (địa chỉ LAN khác:  ${JOIN_URLS.slice(1).join("  ")})`);
  console.log(ELEVEN_KEY && MC_VOICE ? "  Giọng MC trực tiếp: bật (ElevenLabs)\n" : "  Giọng MC trực tiếp: tắt (thiếu ELEVENLABS_API_KEY / MC_VOICE_ID)\n");
});
