const { z } = require("zod");
const { ApiError, parseJsonBody, sendJson } = require("../_lib/http");
const {
  getClientIp,
  incrementRateLimit,
  readActiveRateLimit,
} = require("../_lib/rate-limit");
const { requireSupabaseServiceConfig } = require("../_lib/env");
const {
  readUpstreamError,
  supabaseHeaders,
  upstreamFailure,
} = require("./admin-comments");

const commentBodySchema = z
  .object({
    content: z.string().trim().min(1).max(500),
    parent_id: z.number().int().positive().nullable().optional(),
  })
  .strict();

const COMMENT_RATE_LIMIT = 30;
const COMMENT_RATE_WINDOW_SECONDS = 10 * 60;

function isCommentRoute(route) {
  return route === "comments";
}

function retryAfterSeconds(rate) {
  return Math.max(1, Math.ceil((rate.expiresAt.getTime() - Date.now()) / 1000));
}

async function enforceCommentLimit(db, request, response) {
  const keyParts = ["comment-submit", getClientIp(request)];
  const count = await incrementRateLimit(
    db,
    keyParts,
    COMMENT_RATE_WINDOW_SECONDS,
  );
  if (count <= COMMENT_RATE_LIMIT) return;

  const rate = await readActiveRateLimit(db, keyParts);
  response.setHeader(
    "Retry-After",
    String(rate ? retryAfterSeconds(rate) : COMMENT_RATE_WINDOW_SECONDS),
  );
  throw new ApiError(429, "RATE_LIMITED", "Too many comments. Try again later.");
}

async function handleCommentRoute({
  request,
  response,
  db,
  fetchImpl = globalThis.fetch,
  getSupabaseConfig = requireSupabaseServiceConfig,
}) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "Method not allowed.");
  }

  await enforceCommentLimit(db, request, response);
  const input = commentBodySchema.parse(await parseJsonBody(request));
  let config;
  try {
    config = getSupabaseConfig();
  } catch {
    throw new ApiError(503, "COMMENT_SERVICE_UNAVAILABLE", "Comments are not configured.");
  }

  let upstream;
  try {
    upstream = await fetchImpl(new URL("rest/v1/comments", config.url), {
      method: "POST",
      headers: {
        ...supabaseHeaders(config.serviceRoleKey),
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        content: input.content,
        parent_id: input.parent_id ?? null,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    console.warn("Could not connect to Supabase while sending a comment.");
    throw new ApiError(502, "COMMENT_SERVICE_ERROR", "The comment could not be sent.");
  }

  if (!upstream.ok) {
    throw upstreamFailure(upstream, await readUpstreamError(upstream));
  }

  sendJson(response, 201, { ok: true });
}

module.exports = {
  COMMENT_RATE_LIMIT,
  COMMENT_RATE_WINDOW_SECONDS,
  commentBodySchema,
  handleCommentRoute,
  isCommentRoute,
};
