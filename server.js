import "dotenv/config";
import express from "express";
import nodemailer from "nodemailer";
import { randomInt } from "node:crypto";
import { createServer } from "node:http";
import { Server } from "socket.io";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promises as fs } from "node:fs";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHmac } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const httpServer = createServer(app);
const mailConfigured = !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const mailer = mailConfigured ? nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: String(process.env.SMTP_SECURE || "false").toLowerCase() === "true",
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
}) : null;
const mailFrom = process.env.ADMIN_EMAIL || process.env.SMTP_USER;
async function sendMail(to, subject, text) {
  if (!mailer || !mailFrom) throw new Error("E-posta sunucusu yapılandırılmamış. Sunucu yöneticisi .env SMTP ayarlarını yapmalı.");
  await mailer.sendMail({ from: mailFrom, to, subject, text });
}

const io = new Server(httpServer);
const DATA_DIR = process.env.TSO_DATA_DIR || path.join(__dirname, "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
await fs.mkdir(DATA_DIR, { recursive: true });
let users = {};
try { users = JSON.parse(await fs.readFile(USERS_FILE, "utf8")); } catch { await fs.writeFile(USERS_FILE, "{}\n"); }
async function saveUsers() { await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), { mode: 0o600 }); }
// No default administrator account is created. Players register their own accounts.
const sessions = new Map();
const pendingAuth = new Map();
const attempts = new Map();
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000;
// Launch event: first 30 days from 23 November 2026 (UTC).
const EVENT_START = Date.parse("2026-11-23T00:00:00.000Z");
const EVENT_END = EVENT_START + 30 * 24 * 60 * 60 * 1000;
function grantLaunchRewards(user) {
  const now = Date.now();
  if (now >= EVENT_START && now < EVENT_END && !user.launchRewards) {
    user.launchRewards = { claimed: true, claimedAt: new Date().toISOString(), coins: 5000, starterWeapon: "AK-47", attachments: ["Red Dot", "Dikey tutamak"], badge: "İlk Nesil", goldenAK47: true };
    return true;
  }
  return false;
}

app.use(express.json({ limit: "10kb" }));
app.use("/node_modules", express.static(path.join(__dirname, "node_modules")));
app.use(express.static(path.join(__dirname, "public"), { index: false }));
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "home.html")));
app.get("/play", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.get("/downloads", (_req, res) => res.sendFile(path.join(__dirname, "public", "downloads.html")));
app.get("/health", (_req, res) => res.json({ ok: true, game: "Tactical Strike Online V19" }));

function cookieValue(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return null;
}
function getSession(req) {
  const token = cookieValue(req, "tso_session");
  const session = token && sessions.get(token);
  if (!session || session.expires < Date.now()) { if (token) sessions.delete(token); return null; }
  return { token, ...session };
}
function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `tso_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL / 1000}${secure}`);
}
function setPendingCookie(res, token) {
  res.setHeader("Set-Cookie", `tso_pending=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=600`);
}
function clearPendingCookie(res) { res.append("Set-Cookie", "tso_pending=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"); }
function getPending(req) {
  const token = cookieValue(req, "tso_pending");
  const pending = token && pendingAuth.get(token);
  if (!pending || pending.expires < Date.now()) { if (token) pendingAuth.delete(token); return null; }
  return { token, ...pending };
}
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(buffer) {
  let bits = 0, value = 0, output = "";
  for (const byte of buffer) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { output += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) output += B32[(value << (5 - bits)) & 31];
  return output;
}
function base32Decode(text) {
  let bits = 0, value = 0; const out = [];
  for (const ch of String(text).toUpperCase().replace(/=|\s/g, "")) { const n = B32.indexOf(ch); if (n < 0) continue; value = (value << 5) | n; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function totp(secret, time = Date.now()) {
  const counter = Math.floor(time / 30000); const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secret)).update(msg).digest(); const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24) | ((digest[offset + 1] & 255) << 16) | ((digest[offset + 2] & 255) << 8) | (digest[offset + 3] & 255);
  return String(binary % 1000000).padStart(6, "0");
}
function verifyTotp(secret, code) {
  const value = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(value)) return false;
  return [-30000, 0, 30000].some(delta => timingSafeEqual(Buffer.from(totp(secret, Date.now() + delta)), Buffer.from(value)));
}
function startPending(res, username, purpose) {
  const token = randomBytes(32).toString("hex");
  pendingAuth.set(token, { username, purpose, expires: Date.now() + 10 * 60 * 1000 });
  setPendingCookie(res, token);
}
function finishLogin(res, username) {
  const token = randomBytes(32).toString("hex");
  sessions.set(token, { username, expires: Date.now() + SESSION_TTL });
  setSessionCookie(res, token); clearPendingCookie(res);
  res.json({ ok: true, username });
}

function rateLimit(req, res, next) {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = attempts.get(key) || { count: 0, start: now };
  if (now - entry.start > 15 * 60 * 1000) { entry.count = 0; entry.start = now; }
  entry.count++;
  attempts.set(key, entry);
  if (entry.count > 30) return res.status(429).json({ error: "Çok fazla deneme. 15 dakika sonra tekrar dene." });
  next();
}
app.post("/api/register", rateLimit, async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) return res.status(400).json({ error: "Kullanıcı adı 3-16 karakter olmalı; harf, rakam ve _ kullan." });
  if (password.length < 4 || password.length > 64) return res.status(400).json({ error: "Şifre 4-64 karakter arasında olmalı." });
  const key = username.toLowerCase();
  if (users[key]) return res.status(409).json({ error: "Bu kullanıcı adı zaten alınmış." });
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64);
  users[key] = { username, salt, hash: hash.toString("hex"), createdAt: new Date().toISOString(), role: "player", totpEnabled: false };
  grantLaunchRewards(users[key]);
  await saveUsers();
  finishLogin(res, username);
});
app.post("/api/login", rateLimit, async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const user = users[username.toLowerCase()];
  if (!user) return res.status(401).json({ error: "Kullanıcı adı veya şifre hatalı." });
  const candidate = await scrypt(password, user.salt, 64);
  const expected = Buffer.from(user.hash, "hex");
  if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) return res.status(401).json({ error: "Kullanıcı adı veya şifre hatalı." });
  // Simple account mode: legacy email and authenticator requirements are ignored.
  user.totpEnabled = false;
  delete user.totpSecret;
  await saveUsers();
  finishLogin(res, user.username);
});
app.get("/api/me", async (req, res) => {
  const session = getSession(req);
  if (!session) return res.status(401).json({ authenticated: false });
  const user = users[session.username.toLowerCase()];
  if (!user) return res.status(401).json({ authenticated: false });
  const changed = grantLaunchRewards(user);
  if (changed) await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), { mode: 0o600 });
  res.json({ authenticated: true, username: session.username, role: user.role || "player", twoFactorEnabled: !!user.totpEnabled, profile: { coins: user.launchRewards?.coins || 0, starterPack: !!user.launchRewards?.claimed, starterWeapon: user.launchRewards?.starterWeapon || null, attachments: user.launchRewards?.attachments || [], badge: user.launchRewards?.badge || null, goldenAK47: !!user.launchRewards?.goldenAK47 }});
});
// Per-account loadout persistence (server-side, survives browser restarts).
app.get("/api/loadout", (req, res) => {
  const session = getSession(req);
  if (!session) return res.status(401).json({ error: "Giriş gerekli." });
  const user = users[session.username.toLowerCase()];
  res.json({ loadout: user?.loadout || { weapon: "AK-47", attachments: [], goldFinish: false } });
});
app.put("/api/loadout", async (req, res) => {
  const session = getSession(req);
  if (!session) return res.status(401).json({ error: "Giriş gerekli." });
  const user = users[session.username.toLowerCase()];
  if (!user) return res.status(401).json({ error: "Hesap bulunamadı." });
  const allowedWeapons = ["AK-47", "M4A1", "AWP", "Minigun", "Pump Shotgun"];
  const weapon = allowedWeapons.includes(req.body?.weapon) ? req.body.weapon : "AK-47";
  const allowedAttachments = ["Red Dot", "Dikey tutamak", "Susturucu", "Lazer", "Geniş şarjör"];
  const attachments = Array.isArray(req.body?.attachments) ? [...new Set(req.body.attachments.filter(x => allowedAttachments.includes(x)))] : [];
  const goldFinish = weapon === "AK-47" && !!user.launchRewards?.goldenAK47 && req.body?.goldFinish === true;
  user.loadout = { weapon, attachments, goldFinish, updatedAt: new Date().toISOString() };
  await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2), { mode: 0o600 });
  res.json({ ok: true, loadout: user.loadout });
});

app.post("/api/logout", (req, res) => {
  const session = getSession(req);
  if (session) sessions.delete(session.token);
  res.setHeader("Set-Cookie", ["tso_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0", "tso_pending=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"]);
  res.json({ ok: true });
});

// Only authenticated accounts may establish a game socket connection.
io.use((socket, next) => {
  const raw = socket.handshake.headers.cookie || "";
  const token = raw.split(";").map(v => v.trim()).find(v => v.startsWith("tso_session="))?.slice("tso_session=".length);
  const session = token && sessions.get(decodeURIComponent(token));
  if (!session || session.expires < Date.now()) return next(new Error("AUTH_REQUIRED"));
  socket.data.username = session.username;
  next();
});
const players = new Map();
io.on("connection", (socket) => {
  players.set(socket.id, { id: socket.id, name: socket.data.username, x: (Math.random() - .5) * 8, y: 0, z: (Math.random() - .5) * 8, rot: 0 });
  socket.emit("welcome", { id: socket.id, players: [...players.values()] });
  socket.broadcast.emit("playerJoined", players.get(socket.id));
  socket.on("move", data => { const p=players.get(socket.id); if(!p||!data)return; p.x=Math.max(-45,Math.min(45,Number(data.x)||0)); p.z=Math.max(-45,Math.min(45,Number(data.z)||0)); p.rot=Number(data.rot)||0; socket.broadcast.emit("playerMoved",p); });
  socket.on("setName", name => { const p=players.get(socket.id); if(!p)return; p.name=socket.data.username; io.emit("playerRenamed",{id:socket.id,name:p.name}); });
  socket.on("voice:join",()=>{const peers=[...io.sockets.sockets.keys()].filter(id=>id!==socket.id&&io.sockets.sockets.get(id)?.data.voiceEnabled);socket.data.voiceEnabled=true;socket.emit("voice:peers",peers);socket.broadcast.emit("voice:peer-joined",socket.id);});
  socket.on("voice:leave",()=>{socket.data.voiceEnabled=false;socket.broadcast.emit("voice:peer-left",socket.id);});
  for(const event of ["voice:offer","voice:answer","voice:ice"]) socket.on(event,({to,description,candidate}={})=>{if(typeof to!=="string"||!io.sockets.sockets.get(to)?.data.voiceEnabled)return;io.to(to).emit(event,{from:socket.id,...(description?{description}:{}),...(candidate?{candidate}:{})});});
  socket.on("disconnect",()=>{players.delete(socket.id);socket.broadcast.emit("voice:peer-left",socket.id);io.emit("playerLeft",socket.id);});
});
// Start explicitly so Electron can wait for the actual listening event before
// opening the game window. This avoids a race that left the UI on
// "Sunucuya bağlanılıyor..." indefinitely.
export function startServer(port = Number(process.env.PORT || 3000), host = process.env.HOST || "0.0.0.0") {
  return new Promise((resolve, reject) => {
    if (httpServer.listening) return resolve(httpServer);
    const onError = (error) => { httpServer.off("listening", onListening); reject(error); };
    const onListening = () => { httpServer.off("error", onError); console.log(`Tactical Strike Online V19 running at http://${host}:${httpServer.address().port}`); resolve(httpServer); };
    httpServer.once("error", onError);
    httpServer.once("listening", onListening);
    httpServer.listen(port, host);
  });
}

// Keep `npm start` working while Electron uses startServer() directly.
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await startServer();
export { httpServer };
