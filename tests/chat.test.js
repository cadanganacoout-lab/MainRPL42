const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { Readable } = require("node:stream");
const test = require("node:test");
const {
  allowedReactions,
  containsBannedWord,
  decodeCursor,
  encodeCursor,
  enforceSlowMode,
  handleChatRoute,
  messageSchema,
  nameSchema,
  reactionSchema,
} = require("../api/_routes/chat");
const { ApiError } = require("../api/_lib/http");

function createResponse() {
  return {
    headers: {},
    statusCode: 0,
    body: "",
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(value = "") {
      this.body += value;
      this.writableEnded = true;
    },
  };
}

function createChatRequest(route, body, token = "A".repeat(43)) {
  const request = Readable.from([Buffer.from(JSON.stringify(body))]);
  request.method = "POST";
  request.url = `/api/${route}`;
  request.headers = {
    "content-type": "application/json",
    cookie: `xirpl_chat_session=${token}`,
    "x-forwarded-for": "203.0.113.20",
  };
  return request;
}

function createChatDatabase() {
  const token = "A".repeat(43);
  const sessionId = createHash("sha256").update(token).digest("hex");
  const session = {
    _id: sessionId,
    anonId: "anonymous-12345678",
    displayName: "Rubah Senja 07",
    expiresAt: new Date(Date.now() + 60_000),
  };
  const rateLimits = new Map();
  return {
    collection(name) {
      if (name === "chat_sessions") {
        return {
          async findOne(filter) {
            return filter._id === sessionId ? session : null;
          },
          async findOneAndUpdate(filter, update) {
            const cutoff = filter.$or[1].lastMessageAt.$lte;
            if (session.lastMessageAt && session.lastMessageAt > cutoff) return { value: null };
            Object.assign(session, update.$set);
            return { value: { ...session } };
          },
        };
      }
      if (name === "chat_settings") {
        return {
          async findOne() {
            return { enabled: true, slowModeSeconds: 10, bannedWords: [] };
          },
        };
      }
      if (name === "chat_bans") {
        return { async findOne() { return null; } };
      }
      if (name === "chat_message_metadata") {
        return {
          async updateOne() {
            return { matchedCount: 1 };
          },
        };
      }
      if (name === "rate_limits") {
        return {
          async findOneAndUpdate(filter) {
            const existing = rateLimits.get(filter._id);
            if (!existing || existing.expiresAt <= filter.expiresAt.$gt) return { value: null };
            existing.count += 1;
            return { value: existing };
          },
          async updateOne(filter, update) {
            const existing = rateLimits.get(filter._id);
            if (!existing || existing.expiresAt > filter.expiresAt.$lte) return { modifiedCount: 0 };
            Object.assign(existing, update.$set);
            return { modifiedCount: 1 };
          },
          async insertOne(document) {
            rateLimits.set(document._id, document);
          },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };
}

function supabaseResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return payload; },
  };
}

function chatConfig() {
  return { url: "https://chat.example/", serviceRoleKey: "sb_secret_chat-test-key-long-enough" };
}

test("chat message validation trims text and rejects non-text fields", () => {
  assert.deepEqual(
    messageSchema.parse({ text: "  Halo kelas  ", reply_to_id: null }),
    { text: "Halo kelas", reply_to_id: null },
  );
  assert.throws(() => messageSchema.parse({ text: "   " }));
  assert.throws(() => messageSchema.parse({ text: "halo", image: "data:image/png;base64,..." }));
  assert.throws(() => messageSchema.parse({ text: "x".repeat(501) }));
});

test("chat reply IDs and anonymous names are validated", () => {
  assert.equal(
    messageSchema.parse({
      text: "Balasan",
      reply_to_id: "de305d54-75b4-431b-adb2-eb6b9e546014",
    }).reply_to_id,
    "de305d54-75b4-431b-adb2-eb6b9e546014",
  );
  assert.throws(() => messageSchema.parse({ text: "Balasan", reply_to_id: "not-an-id" }));
  assert.equal(nameSchema.parse({ display_name: "Rubah Senja" }).display_name, "Rubah Senja");
  assert.throws(() => nameSchema.parse({ display_name: "A" }));
});

test("chat pagination cursors preserve both timestamp and message ID", () => {
  const row = {
    created_at: "2026-02-20T10:00:00.000Z",
    id: "de305d54-75b4-431b-adb2-eb6b9e546014",
  };
  assert.deepEqual(decodeCursor(encodeCursor(row)), {
    createdAt: row.created_at,
    id: row.id,
  });
  assert.equal(decodeCursor("not-a-cursor"), null);
});

test("chat message creation preserves a validated reply reference", async () => {
  const db = createChatDatabase();
  const replyId = "de305d54-75b4-431b-adb2-eb6b9e546014";
  let inserted;
  const response = createResponse();
  await handleChatRoute({
    request: createChatRequest("chat/messages", { text: "  Balas pesan  ", reply_to_id: replyId }),
    response,
    route: "chat/messages",
    db,
    getSupabaseConfig: chatConfig,
    fetchImpl: async (url, options) => {
      if (options.method === "POST") {
        inserted = JSON.parse(options.body);
        return supabaseResponse([{ id: "c2d5a5bc-7600-4b6c-9a7f-d27a831d2b88" }], 201);
      }
      return supabaseResponse([]);
    },
  });
  assert.equal(response.statusCode, 201);
  assert.equal(inserted.text, "Balas pesan");
  assert.equal(inserted.reply_to_id, replyId);
});

test("chat reactions toggle off an existing reaction and accept only listed emoji", async () => {
  const db = createChatDatabase();
  const messageId = "de305d54-75b4-431b-adb2-eb6b9e546014";
  let reactionExists = false;
  let insertedReaction;
  const fetchImpl = async (url, options) => {
    const requestUrl = new URL(url);
    if (requestUrl.pathname.endsWith("/chat_messages")) {
      return supabaseResponse([{ id: messageId, deleted_at: null }]);
    }
    if (requestUrl.pathname.endsWith("/chat_reactions") && options.method === "POST") {
      insertedReaction = JSON.parse(options.body);
      reactionExists = true;
      return supabaseResponse(null, 201);
    }
    if (requestUrl.pathname.endsWith("/chat_reactions") && options.method === "DELETE") {
      reactionExists = false;
      return supabaseResponse(null, 204);
    }
    if (requestUrl.pathname.endsWith("/chat_reactions")) {
      return supabaseResponse(reactionExists ? [{ message_id: messageId }] : []);
    }
    throw new Error(`Unexpected Supabase request: ${url}`);
  };
  const getSupabaseConfig = chatConfig;
  const first = createResponse();
  await handleChatRoute({
    request: createChatRequest("chat/reactions", { message_id: messageId, emoji: "🥰" }),
    response: first,
    route: "chat/reactions",
    db,
    getSupabaseConfig,
    fetchImpl,
  });
  assert.equal(JSON.parse(first.body).active, true);
  assert.equal(insertedReaction.emoji, "🥰");

  const second = createResponse();
  await handleChatRoute({
    request: createChatRequest("chat/reactions", { message_id: messageId, emoji: "🥰" }),
    response: second,
    route: "chat/reactions",
    db,
    getSupabaseConfig,
    fetchImpl,
  });
  assert.equal(JSON.parse(second.body).active, false);
  assert.equal(reactionExists, false);

  const invalid = createResponse();
  await assert.rejects(
    handleChatRoute({
      request: createChatRequest("chat/reactions", { message_id: messageId, emoji: "🧨" }),
      response: invalid,
      route: "chat/reactions",
      db,
      getSupabaseConfig,
      fetchImpl,
    }),
    error => error instanceof ApiError && error.code === "CHAT_EMOJI_NOT_ALLOWED",
  );
});

test("chat slow mode atomically rejects a second message before its interval", async () => {
  const record = { _id: "session-1" };
  const now = new Date("2026-02-20T10:00:00.000Z");
  const db = {
    collection(name) {
      assert.equal(name, "chat_sessions");
      return {
        async findOneAndUpdate(filter, update) {
          const canSend = !record.lastMessageAt || record.lastMessageAt <= filter.$or[1].lastMessageAt.$lte;
          if (!canSend) return { value: null };
          record.lastMessageAt = update.$set.lastMessageAt;
          return { value: { ...record } };
        },
        async findOne() {
          return { lastMessageAt: record.lastMessageAt };
        },
      };
    },
  };
  const principal = { isAdmin: false, record };
  await enforceSlowMode(db, principal, 10, now);
  await assert.rejects(
    enforceSlowMode(db, principal, 10, new Date(now.getTime() + 9_999)),
    error => error instanceof ApiError && error.code === "CHAT_SLOW_MODE",
  );
});

test("reactions are restricted to the offered emoji set and profanity checks whole words", () => {
  assert.equal(reactionSchema.parse({
    message_id: "de305d54-75b4-431b-adb2-eb6b9e546014",
    emoji: "🥰",
  }).emoji, "🥰");
  assert.equal(allowedReactions.has("🥰"), true);
  assert.equal(allowedReactions.has("🧨"), false);
  assert.equal(containsBannedWord("Pergi anjing!", ["anjing"]), true);
  assert.equal(containsBannedWord("anjingnya lucu", ["anjing"]), false);
});
