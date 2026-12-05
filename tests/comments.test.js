const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const test = require("node:test");
const apiHandler = require("../api/[...path].js");
const { COMMENT_RATE_LIMIT } = require("../api/_routes/comments");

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

function createRequest(
  body,
  ip = "192.0.2.15",
  origin = "https://class.example",
) {
  const request = Readable.from([Buffer.from(JSON.stringify(body))]);
  request.method = "POST";
  request.url = "/api/comments";
  request.headers = {
    "content-type": "application/json",
    origin,
    "x-requested-with": "fetch",
    "x-forwarded-for": ip,
  };
  return request;
}

function createDatabase() {
  const counts = new Map();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  return {
    collection(name) {
      assert.equal(name, "rate_limits");
      return {
        async findOneAndUpdate(filter) {
          const count = (counts.get(filter._id) || 0) + 1;
          counts.set(filter._id, count);
          return { value: { count } };
        },
        async findOne(filter) {
          return { count: counts.get(filter._id), expiresAt };
        },
      };
    },
  };
}

function createHandler({ db, fetchImpl }) {
  return apiHandler.createHandler({
    getDatabase: async () => db,
    getSupabaseConfig: () => ({
      url: "https://comments.example/",
      serviceRoleKey: "sb_secret_server-only-key",
    }),
    fetchImpl,
  });
}

test("anonymous comments are validated and published through the server key", async () => {
  const previousOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://class.example";
  const db = createDatabase();
  let inserted;
  const handler = createHandler({
    db,
    fetchImpl: async (url, options) => {
      assert.equal(String(url), "https://comments.example/rest/v1/comments");
      assert.equal(options.headers.apikey, "sb_secret_server-only-key");
      assert.equal(options.headers.Authorization, undefined);
      assert.equal(options.headers.Prefer, "return=minimal");
      inserted = JSON.parse(options.body);
      return { ok: true };
    },
  });

  try {
    const response = createResponse();
    await handler(createRequest({ content: "  Halo kelas  ", parent_id: null }), response);
    assert.equal(response.statusCode, 201);
    assert.deepEqual(inserted, { content: "Halo kelas", parent_id: null });
    assert.deepEqual(JSON.parse(response.body), { ok: true });
  } finally {
    if (previousOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousOrigin;
  }
});

test("anonymous comments reject forged fields and apply an IP rate limit", async () => {
  const previousOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://class.example";
  const db = createDatabase();
  let upstreamCalls = 0;
  const handler = createHandler({
    db,
    fetchImpl: async () => {
      upstreamCalls += 1;
      return { ok: true };
    },
  });

  try {
    const invalidResponse = createResponse();
    await handler(createRequest({
      content: "Halo",
      author_name: "Palsu",
    }, "192.0.2.16"), invalidResponse);
    assert.equal(invalidResponse.statusCode, 400);
    assert.equal(upstreamCalls, 0);

    for (let attempt = 0; attempt < COMMENT_RATE_LIMIT; attempt += 1) {
      const response = createResponse();
      await handler(createRequest({ content: "Komentar" }), response);
      assert.equal(response.statusCode, 201);
    }

    const limitedResponse = createResponse();
    await handler(createRequest({ content: "Komentar" }), limitedResponse);
    assert.equal(limitedResponse.statusCode, 429);
    assert.ok(Number(limitedResponse.headers["retry-after"]) > 0);
    assert.equal(upstreamCalls, COMMENT_RATE_LIMIT);
  } finally {
    if (previousOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousOrigin;
  }
});

test("anonymous comment writes reject requests from other origins before opening the database", async () => {
  const previousOrigin = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://class.example";
  let databaseOpened = false;
  const handler = apiHandler.createHandler({
    getDatabase: async () => {
      databaseOpened = true;
      return createDatabase();
    },
    getSupabaseConfig: () => {
      throw new Error("Should not resolve Supabase credentials.");
    },
  });

  try {
    const response = createResponse();
    await handler(
      createRequest({ content: "Komentar" }, "192.0.2.15", "https://attacker.example"),
      response,
    );
    assert.equal(response.statusCode, 403);
    assert.equal(JSON.parse(response.body).error.code, "INVALID_ORIGIN");
    assert.equal(databaseOpened, false);
  } finally {
    if (previousOrigin === undefined) delete process.env.APP_ORIGIN;
    else process.env.APP_ORIGIN = previousOrigin;
  }
});
