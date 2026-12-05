const { createHmac, randomBytes, createHash } = require("node:crypto");
const { z } = require("zod");
const { requireAuth } = require("../_lib/auth");
const { ApiError, parseJsonBody, sendJson } = require("../_lib/http");
const { getClientIp, incrementRateLimit } = require("../_lib/rate-limit");
const { getSession } = require("../_lib/session");
const { requireSupabaseServiceConfig } = require("../_lib/env");
const { supabaseHeaders } = require("./admin-comments");

const SESSION_COOKIE = "xirpl_chat_session";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const PAGE_SIZE = 50;
const messageSchema = z.object({
  text: z.string().trim().min(1).max(500),
  reply_to_id: z.string().uuid().nullable().optional(),
}).strict();
const editSchema = z.object({ text: z.string().trim().min(1).max(500) }).strict();
const nameSchema = z.object({
  display_name: z.string().trim().min(2).max(20).regex(/^[\p{L}\p{N} _.-]+$/u),
}).strict();
const reactionSchema = z.object({
  message_id: z.string().uuid(),
  emoji: z.string().min(1).max(8),
}).strict();
const reportSchema = z.object({
  message_id: z.string().uuid(),
  reason: z.string().trim().min(1).max(280),
}).strict();
const settingsSchema = z.object({
  enabled: z.boolean(),
  slow_mode_seconds: z.number().int().min(0).max(3600),
  banned_words: z.array(z.string().trim().min(1).max(40)).max(200),
}).strict();
const banSchema = z.object({
  anon_id: z.string().min(8).max(80).optional(),
  report_id: z.string().uuid().optional(),
  seconds: z.number().int().min(60).max(30 * 24 * 60 * 60),
}).strict().refine(value => Boolean(value.anon_id || value.report_id));

const animalNames = ["Kucing", "Rubah", "Beruang", "Kelinci", "Burung", "Panda", "Rusa", "Kupu-kupu"];
const colorNames = ["Biru", "Senja", "Hijau", "Emas", "Jingga", "Ungu", "Pagi", "Teduh"];
const defaultBannedWords = ["anjing", "bangsat", "brengsek", "bajingan", "kontol", "memek", "ngentot"];
const allowedReactions = new Set(["👍", "❤️", "😂", "🥰", "😮", "😢", "🎉", "🔥", "🙏", "👏", "🤔", "✅"]);

function isChatRoute(route) {
  return route === "chat" || route.startsWith("chat/");
}

async function parseInput(schema, request, message, maxBytes) {
  const body = await parseJsonBody(request, { maxBytes });
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, "INVALID_REQUEST", message);
  return parsed.data;
}

function cookieToken(request) {
  const header = request.headers.cookie;
  if (typeof header !== "string") return null;
  for (const part of header.split(";")) {
    const [name, ...valueParts] = part.trim().split("=");
    if (name !== SESSION_COOKIE) continue;
    const value = valueParts.join("=");
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
  }
  return null;
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function chatSessionCookie(token) {
  const secure = process.env.NODE_ENV === "production" || ["preview", "production"].includes(process.env.VERCEL_ENV);
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

function randomDisplayName() {
  const animal = animalNames[randomBytes(2).readUInt16BE(0) % animalNames.length];
  const color = colorNames[randomBytes(2).readUInt16BE(0) % colorNames.length];
  const number = String(randomBytes(2).readUInt16BE(0) % 100).padStart(2, "0");
  return `${animal} ${color} ${number}`;
}

function safeSession(session) {
  return {
    anonId: session.anonId,
    displayName: session.displayName,
    isAdmin: false,
  };
}

function isMainAdmin(session) {
  return session?.user?.role === "admin" && session.user.username === "admin";
}

async function getPrincipal(db, request, { create = false, response } = {}) {
  const accountSession = await getSession(db, request);
  if (isMainAdmin(accountSession) && !accountSession.mustChangePassword) {
    return { isAdmin: true, anonId: "admin-primary", displayName: "Admin utama", session: accountSession };
  }

  const token = cookieToken(request);
  const sessions = db.collection("chat_sessions");
  let current = token
    ? await sessions.findOne({ _id: hashToken(token), expiresAt: { $gt: new Date() } })
    : null;

  if (!current && create) {
    const freshToken = randomBytes(32).toString("base64url");
    current = {
      _id: hashToken(freshToken),
      anonId: randomBytes(16).toString("hex"),
      displayName: randomDisplayName(),
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + SESSION_TTL_SECONDS * 1000),
    };
    await sessions.insertOne(current);
    response.setHeader("Set-Cookie", chatSessionCookie(freshToken));
  }
  if (!current) return null;
  return { isAdmin: false, anonId: current.anonId, displayName: current.displayName, record: current };
}

async function getSettings(db) {
  const collection = db.collection("chat_settings");
  let settings = await collection.findOne({ _id: "global" });
  if (!settings) {
    try {
      await collection.insertOne({
        _id: "global",
        enabled: true,
        slowModeSeconds: 10,
        bannedWords: defaultBannedWords,
        updatedAt: new Date(),
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    settings = await collection.findOne({ _id: "global" });
  }
  return {
    enabled: settings.enabled !== false,
    slowModeSeconds: Number.isInteger(settings.slowModeSeconds) ? settings.slowModeSeconds : 10,
    bannedWords: Array.isArray(settings.bannedWords) ? settings.bannedWords : defaultBannedWords,
  };
}

function normalizeText(text) {
  return text.toLocaleLowerCase("id-ID").normalize("NFKC");
}

function containsBannedWord(text, words) {
  const normalized = normalizeText(text);
  return words.some(word => {
    const value = normalizeText(word).trim();
    if (!value) return false;
    const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(normalized);
  });
}

function hashIp(ip, secret) {
  if (typeof secret !== "string" || secret.length < 32) {
    throw new ApiError(503, "CHAT_SERVICE_UNAVAILABLE", "Layanan chat belum dikonfigurasi.");
  }
  return createHmac("sha256", secret).update(ip).digest("hex");
}

async function getConfig(getSupabaseConfig) {
  try {
    return getSupabaseConfig();
  } catch {
    throw new ApiError(503, "CHAT_SERVICE_UNAVAILABLE", "Layanan chat belum dikonfigurasi.");
  }
}

async function supabaseRequest(fetchImpl, config, path, options = {}) {
  let response;
  try {
    response = await fetchImpl(new URL(`rest/v1/${path}`, config.url), {
      ...options,
      headers: {
        ...supabaseHeaders(config.serviceRoleKey),
        ...(options.headers || {}),
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ApiError(502, "CHAT_SERVICE_ERROR", "Chat sementara tidak dapat dijangkau.");
  }
  if (!response.ok) {
    const code = await readSupabaseCode(response);
    if (code === "23503") throw new ApiError(400, "CHAT_REPLY_NOT_FOUND", "Pesan yang dibalas tidak ditemukan.");
    if (code === "23505") throw new ApiError(409, "CHAT_DUPLICATE_REACTION", "Reaksi sudah tercatat.");
    console.warn("Chat request rejected by Supabase.", { status: response.status, code: safeDatabaseCode(code) });
    throw new ApiError(502, "CHAT_SERVICE_ERROR", "Chat tidak dapat memproses permintaan ini.");
  }
  if (response.status === 204) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function readSupabaseCode(response) {
  try {
    const body = await response.json();
    return typeof body?.code === "string" ? body.code : "";
  } catch {
    return "";
  }
}

function safeDatabaseCode(code) {
  return ["PGRST204", "PGRST205", "42501", "23503", "23505", "23514"].includes(code) ? code : "UNKNOWN";
}

function encodeCursor(row) {
  return Buffer.from(JSON.stringify({
    createdAt: row.created_at,
    id: row.id,
  })).toString("base64url");
}

function decodeCursor(value) {
  if (typeof value !== "string" || value.length > 256 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const cursor = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (
      typeof cursor.createdAt !== "string" ||
      Number.isNaN(Date.parse(cursor.createdAt)) ||
      typeof cursor.id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(cursor.id)
    ) return null;
    return { createdAt: new Date(cursor.createdAt).toISOString(), id: cursor.id };
  } catch {
    return null;
  }
}

async function enforceIpRateLimit(db, request, response, secret) {
  const ipHash = hashIp(getClientIp(request), secret);
  const count = await incrementRateLimit(db, ["chat-message-ip", ipHash], 60);
  if (count <= 30) return ipHash;
  response.setHeader("Retry-After", "60");
  throw new ApiError(429, "CHAT_RATE_LIMITED", "Terlalu banyak pesan. Coba lagi sebentar.");
}

async function enforceSlowMode(db, principal, seconds, now = new Date()) {
  if (principal.isAdmin || seconds === 0) return;
  const sessions = db.collection("chat_sessions");
  const cutoff = new Date(now.getTime() - seconds * 1000);
  const updated = await sessions.findOneAndUpdate(
    {
      _id: principal.record._id,
      expiresAt: { $gt: now },
      $or: [{ lastMessageAt: { $exists: false } }, { lastMessageAt: { $lte: cutoff } }],
    },
    { $set: { lastMessageAt: now } },
    { returnDocument: "after" },
  );
  const session = updated && Object.prototype.hasOwnProperty.call(updated, "value") ? updated.value : updated;
  if (session) return;
  const current = await sessions.findOne({ _id: principal.record._id }, { projection: { lastMessageAt: 1 } });
  const remaining = Math.max(1, Math.ceil((seconds * 1000 - (now.getTime() - current.lastMessageAt.getTime())) / 1000));
  throw new ApiError(429, "CHAT_SLOW_MODE", `Mode lambat aktif. Coba kirim lagi dalam ${remaining} detik.`);
}

async function assertNotBanned(db, principal, ipHash) {
  const now = new Date();
  const clauses = [{ anonId: principal.anonId }];
  if (ipHash) clauses.push({ ipHash });
  const ban = await db.collection("chat_bans").findOne({
    until: { $gt: now },
    $or: clauses,
  });
  if (ban) {
    const seconds = Math.max(1, Math.ceil((ban.until.getTime() - now.getTime()) / 1000));
    throw new ApiError(403, "CHAT_TEMPORARILY_BLOCKED", `Akses chat dibatasi sementara (${seconds} detik).`);
  }
}

function dbUuidFilter(ids) {
  return `in.(${ids.join(",")})`;
}

async function fetchRows(fetchImpl, config, table, params) {
  const query = new URLSearchParams(params);
  const rows = await supabaseRequest(fetchImpl, config, `${table}?${query.toString()}`);
  return Array.isArray(rows) ? rows : [];
}

async function listMessages({ request, response, db, fetchImpl, getSupabaseConfig }) {
  const config = await getConfig(getSupabaseConfig);
  const principal = await getPrincipal(db, request);
  const settings = await getSettings(db);
  const requestUrl = new URL(request.url, "http://localhost");
  const before = requestUrl.searchParams.get("before");
  const cursor = before ? decodeCursor(before) : null;
  if (before && !cursor) {
    throw new ApiError(400, "INVALID_CURSOR", "Cursor pesan tidak valid.");
  }
  const params = {
    select: "id,anon_id,display_name,text,reply_to_id,created_at,edited_at,deleted_at,is_admin",
    order: "created_at.desc,id.desc",
    limit: String(PAGE_SIZE + 1),
  };
  if (cursor) {
    params.or = `(created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id}))`;
  }
  const fetched = await fetchRows(fetchImpl, config, "chat_messages", params);
  const hasMore = fetched.length > PAGE_SIZE;
  const rows = fetched.slice(0, PAGE_SIZE).reverse();
  const ids = [...new Set(rows.map(row => row.reply_to_id).filter(Boolean))];
  const replyRows = ids.length
    ? await fetchRows(fetchImpl, config, "chat_messages", {
        select: "id,anon_id,display_name,text,created_at,edited_at,deleted_at,is_admin",
        id: dbUuidFilter(ids),
      })
    : [];
  const replyMap = new Map(replyRows.map(row => [row.id, row]));
  const messageIds = rows.map(row => row.id);
  const reactionRows = messageIds.length
    ? await fetchRows(fetchImpl, config, "chat_reactions", {
        select: "message_id,anon_id,emoji",
        message_id: dbUuidFilter(messageIds),
      })
    : [];
  const messages = rows.map(row => {
    const reactions = new Map();
    for (const reaction of reactionRows) {
      if (reaction.message_id !== row.id) continue;
      const current = reactions.get(reaction.emoji) || { emoji: reaction.emoji, count: 0, reacted: false };
      current.count += 1;
      if (principal?.anonId && reaction.anon_id === principal.anonId) current.reacted = true;
      reactions.set(reaction.emoji, current);
    }
    const reply = replyMap.get(row.reply_to_id);
    return {
      ...row,
      text: row.deleted_at ? "" : row.text,
      reactions: [...reactions.values()],
      reply_to: reply ? { ...reply, text: reply.deleted_at ? "" : reply.text } : null,
    };
  });
  sendJson(response, 200, {
    messages,
    hasMore,
    nextCursor: hasMore && rows.length ? encodeCursor(rows[0]) : null,
    settings: { enabled: settings.enabled, slowModeSeconds: settings.slowModeSeconds },
  });
}

async function createMessage({ request, response, db, fetchImpl, getSupabaseConfig }) {
  const input = await parseInput(messageSchema, request, "Pesan harus berisi 1–500 karakter teks saja.", 4096);
  const principal = await getPrincipal(db, request);
  if (!principal) throw new ApiError(401, "CHAT_SESSION_REQUIRED", "Sesi anonim tidak tersedia. Muat ulang halaman.");
  const settings = await getSettings(db);
  if (!settings.enabled) throw new ApiError(403, "CHAT_DISABLED", "Chat sedang dinonaktifkan oleh admin.");
  const config = await getConfig(getSupabaseConfig);
  const ipHash = await enforceIpRateLimit(db, request, response, process.env.CHAT_IP_HASH_SECRET || config.serviceRoleKey);
  await assertNotBanned(db, principal, ipHash);
  if (containsBannedWord(input.text, settings.bannedWords)) {
    throw new ApiError(400, "CHAT_LANGUAGE_FILTER", "Pesan tidak terkirim. Coba gunakan kata-kata yang lebih ramah.");
  }
  if (!principal.isAdmin) {
    const latest = await fetchRows(fetchImpl, config, "chat_messages", {
      select: "text",
      anon_id: `eq.${principal.anonId}`,
      is_admin: "eq.false",
      order: "created_at.desc",
      limit: "1",
    });
    if (latest[0]?.text && normalizeText(latest[0].text.trim()) === normalizeText(input.text)) {
      throw new ApiError(400, "CHAT_DUPLICATE_MESSAGE", "Pesan yang sama sudah dikirim. Tambahkan sedikit konteks.");
    }
  }
  await enforceSlowMode(db, principal, settings.slowModeSeconds);
  const row = {
    anon_id: principal.isAdmin ? null : principal.anonId,
    display_name: principal.displayName,
    text: input.text,
    reply_to_id: input.reply_to_id ?? null,
    is_admin: principal.isAdmin,
  };
  const saved = await supabaseRequest(fetchImpl, config, "chat_messages", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(row),
  });
  const message = Array.isArray(saved) ? saved[0] : null;
  if (!message?.id) {
    throw new ApiError(502, "CHAT_SERVICE_ERROR", "Chat tidak dapat memastikan pesan tersimpan.");
  }
  await db.collection("chat_message_metadata").updateOne(
    { _id: message.id },
    {
      $set: {
        anonId: principal.isAdmin ? null : principal.anonId,
        ipHash,
        isAdmin: principal.isAdmin,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      },
    },
    { upsert: true },
  );
  sendJson(response, 201, { ok: true });
}

async function updateMessage({ request, response, db, fetchImpl, getSupabaseConfig, id }) {
  const input = await parseInput(editSchema, request, "Pesan harus berisi 1–500 karakter teks saja.", 4096);
  const principal = await getPrincipal(db, request);
  if (!principal) throw new ApiError(401, "CHAT_SESSION_REQUIRED", "Sesi anonim tidak tersedia.");
  if (principal.isAdmin) throw new ApiError(403, "FORBIDDEN", "Admin hanya dapat menghapus pesan.");
  const config = await getConfig(getSupabaseConfig);
  const rows = await fetchRows(fetchImpl, config, "chat_messages", {
    select: "id,anon_id,created_at,deleted_at",
    id: `eq.${id}`,
    limit: "1",
  });
  const message = rows[0];
  if (!message || message.anon_id !== principal.anonId || message.deleted_at) {
    throw new ApiError(404, "CHAT_MESSAGE_NOT_FOUND", "Pesan tidak ditemukan atau bukan milik Anda.");
  }
  if (Date.now() - new Date(message.created_at).getTime() > 5 * 60 * 1000) {
    throw new ApiError(403, "CHAT_EDIT_EXPIRED", "Pesan hanya dapat diedit dalam 5 menit.");
  }
  const settings = await getSettings(db);
  if (containsBannedWord(input.text, settings.bannedWords)) {
    throw new ApiError(400, "CHAT_LANGUAGE_FILTER", "Pesan tidak tersimpan. Coba gunakan kata-kata yang lebih ramah.");
  }
  await supabaseRequest(fetchImpl, config, `chat_messages?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ text: input.text, edited_at: new Date().toISOString() }),
  });
  sendJson(response, 200, { ok: true });
}

async function deleteMessage({ request, response, db, fetchImpl, getSupabaseConfig, id }) {
  const principal = await getPrincipal(db, request);
  if (!principal) throw new ApiError(401, "CHAT_SESSION_REQUIRED", "Sesi anonim tidak tersedia.");
  const config = await getConfig(getSupabaseConfig);
  const rows = await fetchRows(fetchImpl, config, "chat_messages", {
    select: "id,anon_id,deleted_at",
    id: `eq.${id}`,
    limit: "1",
  });
  const message = rows[0];
  if (!message || message.deleted_at) throw new ApiError(404, "CHAT_MESSAGE_NOT_FOUND", "Pesan tidak ditemukan.");
  if (!principal.isAdmin && message.anon_id !== principal.anonId) {
    throw new ApiError(403, "FORBIDDEN", "Anda hanya dapat menghapus pesan sendiri.");
  }
  await supabaseRequest(fetchImpl, config, `chat_messages?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ text: "", deleted_at: new Date().toISOString() }),
  });
  await supabaseRequest(fetchImpl, config, `chat_reactions?message_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  sendJson(response, 200, { ok: true });
}

async function toggleReaction({ request, response, db, fetchImpl, getSupabaseConfig }) {
  const input = await parseInput(reactionSchema, request, "Reaksi tidak valid.", 2048);
  if (!allowedReactions.has(input.emoji)) throw new ApiError(400, "CHAT_EMOJI_NOT_ALLOWED", "Emoji reaksi tidak tersedia.");
  const principal = await getPrincipal(db, request);
  if (!principal) throw new ApiError(401, "CHAT_SESSION_REQUIRED", "Sesi chat diperlukan untuk memberi reaksi.");
  const config = await getConfig(getSupabaseConfig);
  const message = await fetchRows(fetchImpl, config, "chat_messages", {
    select: "id,deleted_at",
    id: `eq.${input.message_id}`,
    limit: "1",
  });
  if (!message[0] || message[0].deleted_at) throw new ApiError(404, "CHAT_MESSAGE_NOT_FOUND", "Pesan tidak ditemukan.");
  const filter = `chat_reactions?message_id=eq.${encodeURIComponent(input.message_id)}&anon_id=eq.${encodeURIComponent(principal.anonId)}&emoji=eq.${encodeURIComponent(input.emoji)}&select=message_id`;
  const existing = await supabaseRequest(fetchImpl, config, filter);
  if (Array.isArray(existing) && existing.length) {
    await supabaseRequest(fetchImpl, config, filter.replace("&select=message_id", ""), { method: "DELETE" });
    sendJson(response, 200, { ok: true, active: false });
    return;
  }
  try {
    await supabaseRequest(fetchImpl, config, "chat_reactions", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ message_id: input.message_id, anon_id: principal.anonId, emoji: input.emoji }),
    });
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "CHAT_DUPLICATE_REACTION") throw error;
  }
  sendJson(response, 200, { ok: true, active: true });
}

async function createReport({ request, response, db, fetchImpl, getSupabaseConfig }) {
  const input = await parseInput(reportSchema, request, "Alasan laporan wajib diisi (maksimal 280 karakter).", 4096);
  const principal = await getPrincipal(db, request);
  if (!principal || principal.isAdmin) throw new ApiError(401, "CHAT_SESSION_REQUIRED", "Sesi anonim diperlukan untuk melaporkan pesan.");
  const config = await getConfig(getSupabaseConfig);
  const message = await fetchRows(fetchImpl, config, "chat_messages", {
    select: "id",
    id: `eq.${input.message_id}`,
    limit: "1",
  });
  if (!message[0]) throw new ApiError(404, "CHAT_MESSAGE_NOT_FOUND", "Pesan tidak ditemukan.");
  await supabaseRequest(fetchImpl, config, "chat_reports", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      message_id: input.message_id,
      reason: input.reason,
    }),
  });
  sendJson(response, 201, { ok: true });
}

async function handleAdminSettings({ request, response, db }) {
  const session = await requireAuth(db, request);
  if (!isMainAdmin(session)) throw new ApiError(403, "FORBIDDEN", "Aksi ini hanya untuk admin utama.");
  const collection = db.collection("chat_settings");
  if (request.method === "GET") {
    sendJson(response, 200, { settings: await getSettings(db) });
    return;
  }
  if (request.method !== "PATCH") {
    response.setHeader("Allow", "GET, PATCH");
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "Metode tidak diizinkan.");
  }
  const input = await parseInput(settingsSchema, request, "Pengaturan chat tidak valid.", 16 * 1024);
  const bannedWords = [...new Set(input.banned_words.map(word => word.toLocaleLowerCase("id-ID").trim()).filter(Boolean))];
  await collection.updateOne(
    { _id: "global" },
    {
      $set: {
        enabled: input.enabled,
        slowModeSeconds: input.slow_mode_seconds,
        bannedWords,
        updatedAt: new Date(),
      },
    },
    { upsert: true },
  );
  sendJson(response, 200, {
    settings: { enabled: input.enabled, slowModeSeconds: input.slow_mode_seconds, bannedWords },
  });
}

async function listReports({ request, response, db, fetchImpl, getSupabaseConfig }) {
  const session = await requireAuth(db, request);
  if (!isMainAdmin(session)) throw new ApiError(403, "FORBIDDEN", "Aksi ini hanya untuk admin utama.");
  const config = await getConfig(getSupabaseConfig);
  const reports = await fetchRows(fetchImpl, config, "chat_reports", {
    select: "id,message_id,reason,created_at",
    order: "created_at.desc",
    limit: "100",
  });
  const ids = [...new Set(reports.map(report => report.message_id))];
  const messages = ids.length
    ? await fetchRows(fetchImpl, config, "chat_messages", {
        select: "id,display_name,text,created_at,deleted_at",
        id: dbUuidFilter(ids),
      })
    : [];
  const messageMap = new Map(messages.map(message => [message.id, message]));
  sendJson(response, 200, {
    reports: reports.map(report => ({
      ...report,
      message: messageMap.get(report.message_id) || null,
    })),
  });
}

async function banPrincipal({ request, response, db, fetchImpl, getSupabaseConfig }) {
  const session = await requireAuth(db, request);
  if (!isMainAdmin(session)) throw new ApiError(403, "FORBIDDEN", "Aksi ini hanya untuk admin utama.");
  const input = await parseInput(banSchema, request, "Target blokir tidak valid.", 4096);
  let anonId = input.anon_id;
  let ipHash = null;
  if (input.report_id) {
    const config = await getConfig(getSupabaseConfig);
    const rows = await fetchRows(fetchImpl, config, "chat_reports", {
      select: "message_id",
      id: `eq.${input.report_id}`,
      limit: "1",
    });
    if (!rows[0]) throw new ApiError(404, "CHAT_REPORT_NOT_FOUND", "Laporan tidak ditemukan.");
    const metadata = await db.collection("chat_message_metadata").findOne(
      { _id: rows[0].message_id, expiresAt: { $gt: new Date() } },
      { projection: { anonId: 1, ipHash: 1, isAdmin: 1 } },
    );
    if (!metadata) throw new ApiError(404, "CHAT_BAN_TARGET_NOT_FOUND", "Identitas moderasi pesan sudah tidak tersedia.");
    if (metadata.isAdmin) throw new ApiError(403, "CHAT_ADMIN_BAN_FORBIDDEN", "Pesan admin tidak dapat diblokir.");
    anonId = metadata.anonId;
    ipHash = metadata.ipHash;
  }
  await db.collection("chat_bans").insertOne({
    anonId: anonId || null,
    ipHash,
    until: new Date(Date.now() + input.seconds * 1000),
    createdAt: new Date(),
  });
  sendJson(response, 201, { ok: true });
}

async function renameSession({ request, response, db }) {
  if (request.method !== "PATCH") {
    response.setHeader("Allow", "PATCH");
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "Metode tidak diizinkan.");
  }
  const input = await parseInput(nameSchema, request, "Nama samaran harus 2–20 karakter dan hanya berisi huruf, angka, spasi, titik, atau tanda hubung.", 2048);
  if (/^(admin\b|administrator\b)/i.test(input.display_name)) {
    throw new ApiError(400, "CHAT_NAME_RESERVED", "Nama tersebut tidak dapat digunakan.");
  }
  const principal = await getPrincipal(db, request);
  if (!principal || principal.isAdmin) throw new ApiError(401, "CHAT_SESSION_REQUIRED", "Sesi anonim tidak tersedia.");
  const collision = await db.collection("chat_sessions").findOne({
    anonId: { $ne: principal.anonId },
    displayName: { $regex: `^${input.display_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
    expiresAt: { $gt: new Date() },
  });
  if (collision) throw new ApiError(409, "CHAT_NAME_IN_USE", "Nama samaran itu sedang digunakan. Pilih nama lain.");
  await db.collection("chat_sessions").updateOne(
    { _id: principal.record._id },
    { $set: { displayName: input.display_name } },
  );
  sendJson(response, 200, { session: safeSession({ ...principal.record, displayName: input.display_name }) });
}

async function handleChatRoute({
  request,
  response,
  route,
  db,
  fetchImpl = globalThis.fetch,
  getSupabaseConfig = requireSupabaseServiceConfig,
}) {
  if (route === "chat/session") {
    if (request.method === "GET") {
      const principal = await getPrincipal(db, request, { create: true, response });
      sendJson(response, 200, {
        session: principal.isAdmin
          ? { anonId: "admin-primary", displayName: "Admin utama", isAdmin: true }
          : safeSession(principal),
      });
      return;
    }
    if (request.method === "PATCH") {
      await renameSession({ request, response, db });
      return;
    }
    response.setHeader("Allow", "GET, PATCH");
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "Metode tidak diizinkan.");
  }

  if (route === "chat/messages" && request.method === "GET") {
    await listMessages({ request, response, db, fetchImpl, getSupabaseConfig });
    return;
  }
  if (route === "chat/messages" && request.method === "POST") {
    await createMessage({ request, response, db, fetchImpl, getSupabaseConfig });
    return;
  }
  const messageMatch = route.match(/^chat\/messages\/([0-9a-f-]{36})$/i);
  if (messageMatch && request.method === "PATCH") {
    await updateMessage({ request, response, db, fetchImpl, getSupabaseConfig, id: messageMatch[1] });
    return;
  }
  if (messageMatch && request.method === "DELETE") {
    await deleteMessage({ request, response, db, fetchImpl, getSupabaseConfig, id: messageMatch[1] });
    return;
  }
  if (route === "chat/reactions" && request.method === "POST") {
    await toggleReaction({ request, response, db, fetchImpl, getSupabaseConfig });
    return;
  }
  if (route === "chat/reports" && request.method === "POST") {
    await createReport({ request, response, db, fetchImpl, getSupabaseConfig });
    return;
  }
  if (route === "chat/admin/settings") {
    await handleAdminSettings({ request, response, db });
    return;
  }
  if (route === "chat/admin/reports" && request.method === "GET") {
    await listReports({ request, response, db, fetchImpl, getSupabaseConfig });
    return;
  }
  if (route === "chat/admin/ban" && request.method === "POST") {
    await banPrincipal({ request, response, db, fetchImpl, getSupabaseConfig });
    return;
  }
  throw new ApiError(404, "NOT_FOUND", "Rute chat tidak ditemukan.");
}

module.exports = {
  SESSION_COOKIE,
  containsBannedWord,
  handleChatRoute,
  isChatRoute,
  messageSchema,
  nameSchema,
  reactionSchema,
  reportSchema,
  settingsSchema,
  allowedReactions,
  enforceSlowMode,
  decodeCursor,
  encodeCursor,
};
