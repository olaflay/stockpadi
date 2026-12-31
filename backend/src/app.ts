import { createHash } from "node:crypto";
import { handleAccountContext } from "./modules/accounts/account.controller.js";
import { handleAdminRequest } from "./modules/admin/admin.controller.js";
import { handleBroadcastList } from "./modules/broadcasts/broadcast.controller.js";
import { handleSalesList, handleVoidSale, handleRefundSale } from "./modules/sales/sales.controller.js";
import { handleWorkerAudit, handleWorkerAuditExport, handleWorkerList, handleWorkerMember, handleWorkerRequest } from "./modules/workers/worker.controller.js";
import { handleBusinessRegistration } from "./modules/businesses/business.controller.js";
import { handleBranchCreate, handleBranchList, handleBranchMutation } from "./modules/businesses/branch.controller.js";
import { handleBusinessProfileGet, handleBusinessProfileUpdate } from "./modules/businesses/profile.controller.js";
import { businessRoutes } from "./modules/businesses/business.routes.js";
import { branchRoutes } from "./modules/businesses/branch.routes.js";
import { profileRoutes } from "./modules/businesses/profile.routes.js";
import { handleCreditPaymentRequest, handleCustomerDetail, handleCustomerList, handleCustomerRequest } from "./modules/customers/customer.controller.js";
import { customerRoutes } from "./modules/customers/customer.routes.js";
import { handlePurchase, handlePurchaseList } from "./modules/purchases/purchase.controller.js";
import { purchaseRoutes } from "./modules/purchases/purchase.routes.js";
import { handleExpense, handleExpenseList } from "./modules/expenses/expense.controller.js";
import { expenseRoutes } from "./modules/expenses/expense.routes.js";
import { handleCategoryList, handleInventoryList, handleProduct, handleProductImageDelete, handleProductImageUpload, handleProductList, handleStockAdjustment, handleStockCount } from "./modules/inventory/inventory.controller.js";
import { inventoryRoutes } from "./modules/inventory/inventory.routes.js";
import { handleReportSummary, handleReportSummaryGet } from "./modules/reports/report.controller.js";
import { reportRoutes } from "./modules/reports/report.routes.js";
import { handleCloseDaySummary, handleCloseDaySummaryGet, handleReconciliationHistory, handleReconciliationSubmit } from "./modules/reconciliation/reconciliation.controller.js";
import { reconciliationRoutes } from "./modules/reconciliation/reconciliation.routes.js";
import { workerRoutes } from "./modules/workers/worker.routes.js";
import { adminRoutes } from "./modules/admin/admin.routes.js";
import { accountRoutes } from "./modules/accounts/account.routes.js";
import { salesRoutes } from "./modules/sales/sales.routes.js";
import { HttpError } from "./shared/errors/http-error.js";
import { handleSendVerification, handleVerifyEmail } from "./modules/auth/email-verification.controller.js";
import { emailVerificationRoutes } from "./modules/auth/email-verification.routes.js";
import { logger } from "./shared/logging/logger.js";
import { passwordRoutes } from "./modules/auth/password.routes.js";
import { handlePasswordUpdate } from "./modules/auth/password.controller.js";
import { handlePasswordRecoveryComplete, handlePasswordRecoveryRequest } from "./modules/auth/password-recovery.controller.js";
import { handleSyncPush } from "./modules/sync/sync.controller.js";
import { handleSyncPull } from "./modules/sync/sync-pull.controller.js";
import { handleSyncHealth } from "./modules/sync/sync-health.controller.js";
import { syncRoutes } from "./modules/sync/sync.routes.js";
import { API_VERSION, getEnvironmentIdentity } from "./shared/environment.js";
import contract from "./shared/environment-contract.json" with { type: "json" };

// Resolved from the environment rather than written into the source, so a
// forked deployment reports its own service name on the health route.
const serviceName = process.env.SERVICE_NAME || "backend";
const CLIENT_VERSION = contract.clientCompatibilityVersion;
function minimumClientVersion(): string {
  return process.env.MIN_CLIENT_VERSION?.trim() || CLIENT_VERSION;
}

function parseVersion(version: string): number[] | null {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/.exec(version);
  return match ? match.slice(1, 4).map(Number) : null;
}

function isVersionOlder(candidate: string, minimum: string): boolean {
  const actual = parseVersion(candidate);
  const required = parseVersion(minimum);
  if (!actual || !required) return true;
  for (let index = 0; index < 3; index += 1) {
    if (actual[index] !== required[index]) return actual[index]! < required[index]!;
  }
  return false;
}

function healthPayload() {
  const identity = getEnvironmentIdentity(process.env, "backend");
  return {
    status: "ok",
    service: serviceName,
    component: identity.component,
    environment: identity.environment,
    apiVersion: API_VERSION,
    buildVersion: identity.buildVersion,
    supabaseProjectRef: identity.supabaseProjectRef,
  };
}

const EXACT_ROUTE_METHODS = new Map<string, readonly string[]>([
  ["/", ["GET"]],
  ["/health", ["GET"]],
  ["/api/health", ["GET"]],
  ["/api/version", ["GET"]],
  ["/robots.txt", ["GET"]],
  [businessRoutes.path, ["POST"]],
  [branchRoutes.list, ["GET", "POST"]],
  [profileRoutes.path, ["GET", "PATCH"]],
  [customerRoutes.list, ["GET", "POST"]],
  [customerRoutes.creditPayment, ["POST"]],
  [purchaseRoutes.list, ["GET"]],
  [purchaseRoutes.receive, ["POST"]],
  [expenseRoutes.list, ["GET", "POST"]],
  [inventoryRoutes.product, ["GET", "POST"]],
  [inventoryRoutes.categories, ["GET"]],
  [inventoryRoutes.stockAdjustment, ["POST"]],
  [inventoryRoutes.stockCount, ["POST"]],
  [inventoryRoutes.stock, ["GET"]],
  [reportRoutes.summary, ["GET", "POST"]],
  [reconciliationRoutes.summary, ["GET", "POST"]],
  [reconciliationRoutes.submit, ["POST"]],
  [reconciliationRoutes.history, ["GET"]],
  [workerRoutes.list.path, ["GET", "POST"]],
  [workerRoutes.audit.path, ["GET"]],
  [workerRoutes.auditExport.path, ["POST"]],
  [adminRoutes.path, ["POST"]],
  ["/api/broadcasts", ["GET"]],
  [accountRoutes.path, ["POST"]],
  [salesRoutes.list, ["GET"]],
  [salesRoutes.path, ["POST"]],
  [salesRoutes.refund, ["POST"]],
  [emailVerificationRoutes.send, ["POST"]],
  [emailVerificationRoutes.verify, ["POST"]],
  [passwordRoutes.update, ["POST"]],
  [passwordRoutes.requestRecovery, ["POST"]],
  [passwordRoutes.completeRecovery, ["POST"]],
  [syncRoutes.pull, ["GET"]],
  [syncRoutes.health, ["GET"]],
  [syncRoutes.push, ["POST"]],
]);

function allowedMethods(pathname: string): readonly string[] | null {
  const methods = EXACT_ROUTE_METHODS.get(pathname);
  if (methods) return methods;
  if (/^\/api\/businesses\/branches\/[^/]+$/.test(pathname)) return ["PATCH", "DELETE"];
  if (/^\/api\/products\/[0-9a-f-]{36}\/image$/i.test(pathname)) return ["PUT", "DELETE"];
  if (/^\/api\/workers\/[^/]+\/action$/.test(pathname)) return ["POST"];
  if (pathname.startsWith(customerRoutes.detailPrefix)) return ["GET"];
  if (pathname.startsWith("/api/workers/") && pathname !== workerRoutes.audit.path && pathname !== workerRoutes.auditExport.path) return ["GET"];
  return null;
}

// Cap request bodies to bound memory use on a raw http server with no
// framework-level body size guard. 1 MiB is ample for every endpoint here
// (the largest payloads are sync batches / close-day submissions, which the
// sync API additionally caps per-batch).
const MAX_BODY_BYTES = 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const GENERAL_REQUEST_LIMIT = 120;
const SYNC_REQUEST_LIMIT = 30;
const RECOVERY_REQUEST_LIMIT = 5;
const MAX_RATE_LIMIT_KEYS = 10_000;

interface RateLimitBucket {
  startedAt: number;
  count: number;
}

const rateLimitBuckets = new Map<string, RateLimitBucket>();

function rateLimitClientKey(request: Request, useBearer = true): string {
  // These headers are used only as a best-effort edge rate-limit key. Auth
  // remains the security boundary; credentials are reduced to a short
  // non-reversible fingerprint and never stored or logged.
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (useBearer && bearer) return `token:${createHash("sha256").update(bearer).digest("hex").slice(0, 24)}`;
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for")?.split(",").at(-1)?.trim();
  if (vercelForwarded) return vercelForwarded;
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return forwarded || "unknown-client";
}

function rateLimitResponse(request: Request, pathname: string): Response | null {
  if (request.method === "OPTIONS" || pathname === "/" || pathname === "/health" || pathname === "/api/health" || pathname === "/robots.txt") return null;
  const now = Date.now();
  const scope = pathname === "/api/sync/push" ? "sync"
    : pathname === passwordRoutes.requestRecovery || pathname === passwordRoutes.completeRecovery ? "recovery"
    : "api";
  const limit = scope === "sync" ? SYNC_REQUEST_LIMIT : scope === "recovery" ? RECOVERY_REQUEST_LIMIT : GENERAL_REQUEST_LIMIT;
  const key = `${scope}:${rateLimitClientKey(request, scope !== "recovery")}`;
  const current = rateLimitBuckets.get(key);
  const bucket = !current || now - current.startedAt >= RATE_LIMIT_WINDOW_MS
    ? { startedAt: now, count: 0 }
    : current;
  bucket.count += 1;
  rateLimitBuckets.delete(key);
  rateLimitBuckets.set(key, bucket);

  if (rateLimitBuckets.size > MAX_RATE_LIMIT_KEYS) {
    for (const [candidateKey, candidate] of rateLimitBuckets) {
      if (now - candidate.startedAt >= RATE_LIMIT_WINDOW_MS) rateLimitBuckets.delete(candidateKey);
      if (rateLimitBuckets.size <= MAX_RATE_LIMIT_KEYS) break;
    }
    while (rateLimitBuckets.size > MAX_RATE_LIMIT_KEYS) {
      const oldestKey = rateLimitBuckets.keys().next().value;
      if (oldestKey === undefined) break;
      rateLimitBuckets.delete(oldestKey);
    }
  }

  if (bucket.count <= limit) return null;
  const retryAfter = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - bucket.startedAt)) / 1000));
  const response = jsonResponse(429, { error: { code: "RATE_LIMITED", message: "Too many requests. Please retry shortly." } }, request.headers.get("origin") ?? undefined);
  response.headers.set("retry-after", String(retryAfter));
  response.headers.set("x-ratelimit-limit", String(limit));
  return response;
}

/** Test-only reset; production code never calls this. */
export function resetRequestRateLimitForTests(): void {
  rateLimitBuckets.clear();
}

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text) return {};
  if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) {
    throw new HttpError(413, "PAYLOAD_TOO_LARGE", `Request body must not exceed ${MAX_BODY_BYTES} bytes`);
  }
  try { return JSON.parse(text); }
  catch { throw new HttpError(400, "INVALID_BODY", "Request body must be valid JSON"); }
}

function allowedOrigins(): Set<string> {
  const configured = process.env.FRONTEND_ORIGINS ?? process.env.FRONTEND_ORIGIN ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");
  return new Set(configured.split(",").map((origin) => origin.trim().replace(/\/$/, "")).filter(Boolean));
}

function jsonResponse(status: number, body: unknown, requestOrigin?: string) {
  const origin = requestOrigin?.replace(/\/$/, "");
  const headers = new Headers({
    "content-type": "application/json",
    "access-control-allow-headers": "authorization, content-type, x-client-version",
    "access-control-expose-headers": "x-build-version, x-min-client-version",
    "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "x-robots-tag": "noindex, nofollow",
    "referrer-policy": "strict-origin-when-cross-origin",
    "cache-control": "private, no-store, max-age=0",
    vary: "Origin",
  });
  headers.set("x-build-version", getEnvironmentIdentity(process.env, "backend").buildVersion);
  headers.set("x-min-client-version", minimumClientVersion());
  if (origin && allowedOrigins().has(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-credentials", "true");
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

export async function handleRequest(request: Request, pathnameOverride?: string): Promise<Response> {
  const startedAt = Date.now();
  const pathname = pathnameOverride ?? new URL(request.url).pathname;
  const workerActionMatch = pathname.match(/^\/api\/workers\/([^/]+)\/action$/);
  const branchDetailMatch = pathname.match(/^\/api\/businesses\/branches\/([^/]+)$/);
  const productImageMatch = pathname.match(/^\/api\/products\/([0-9a-f-]{36})\/image$/i);
  const requestOrigin = request.headers.get("origin") ?? undefined;
  logger.info("request started", { method: request.method, path: pathname });

  try {
    if (request.method === "OPTIONS") {
      const response = jsonResponse(204, null, requestOrigin);
      response.headers.set("access-control-max-age", "86400");
      return response;
    }
    const methods = allowedMethods(pathname);
    if (methods && !methods.includes(request.method)) {
      const response = jsonResponse(405, { error: { code: "METHOD_NOT_ALLOWED", message: "This method is not allowed for the requested route." } }, requestOrigin);
      response.headers.set("allow", methods.join(", "));
      return response;
    }
    if (pathname === "/robots.txt" && request.method === "GET") {
      return new Response("User-agent: *\nDisallow: /\n", {
        status: 200,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
          "x-content-type-options": "nosniff",
          "x-robots-tag": "noindex, nofollow",
        },
      });
    }
    if (pathname === "/api/version" && request.method === "GET") {
      const identity = getEnvironmentIdentity(process.env, "backend");
      const response = jsonResponse(200, { build: identity.buildVersion, minClient: minimumClientVersion() }, requestOrigin);
      response.headers.set("cache-control", "no-store, max-age=0");
      return response;
    }
    if (pathname.startsWith("/api/") && pathname !== "/api/version") {
      const clientVersion = request.headers.get("x-client-version")?.trim() || CLIENT_VERSION;
      if (isVersionOlder(clientVersion, minimumClientVersion())) {
        return jsonResponse(426, {
          error: {
            code: "CLIENT_UPGRADE_REQUIRED",
            message: "This app version must be updated before it can sync.",
          },
        }, requestOrigin);
      }
    }
    const limited = rateLimitResponse(request, pathname);
    if (limited) return limited;
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: { code: "PAYLOAD_TOO_LARGE", message: `Request body must not exceed ${MAX_BODY_BYTES} bytes` } }, requestOrigin);
    }
    if (request.method === "GET" && (pathname === "/" || pathname === "/health" || pathname === "/api/health")) return jsonResponse(200, healthPayload(), requestOrigin);
    if (request.method === "GET" && pathname === "/api/broadcasts") return jsonResponse(200, await handleBroadcastList(request), requestOrigin);
    if (request.method === "GET" && pathname === workerRoutes.list.path) return jsonResponse(200, await handleWorkerList(request), requestOrigin);
    if (request.method === "GET" && pathname === inventoryRoutes.product) return jsonResponse(200, await handleProductList(request), requestOrigin);
    if (request.method === "GET" && pathname === inventoryRoutes.categories) return jsonResponse(200, await handleCategoryList(request), requestOrigin);
    if (request.method === "GET" && pathname === inventoryRoutes.stock) return jsonResponse(200, await handleInventoryList(request), requestOrigin);
    if (request.method === "GET" && pathname === salesRoutes.list) return jsonResponse(200, await handleSalesList(request), requestOrigin);
    if (request.method === "GET" && pathname === expenseRoutes.list) return jsonResponse(200, await handleExpenseList(request), requestOrigin);
    if (request.method === "GET" && pathname === branchRoutes.list) return jsonResponse(200, await handleBranchList(request), requestOrigin);
    if (request.method === "GET" && pathname === profileRoutes.path) return jsonResponse(200, await handleBusinessProfileGet(request), requestOrigin);
    if (branchDetailMatch && (request.method === "PATCH" || request.method === "DELETE")) {
      const body = request.method === "PATCH" ? await readBody(request) : {};
      return jsonResponse(200, await handleBranchMutation(request, decodeURIComponent(branchDetailMatch[1]), body), requestOrigin);
    }
    if (productImageMatch && (request.method === "PUT" || request.method === "DELETE")) {
      const body = request.method === "PUT" ? await readBody(request) : {};
      const productId = decodeURIComponent(productImageMatch[1]!);
      return jsonResponse(200, request.method === "PUT"
        ? await handleProductImageUpload(request, productId, body)
        : await handleProductImageDelete(request, productId), requestOrigin);
    }
    if (request.method === "GET" && pathname === syncRoutes.pull) return jsonResponse(200, await handleSyncPull(request), requestOrigin);
    if (request.method === "GET" && pathname === syncRoutes.health) return jsonResponse(200, await handleSyncHealth(request), requestOrigin);
    if (request.method === "GET" && pathname === purchaseRoutes.list) return jsonResponse(200, await handlePurchaseList(request), requestOrigin);
    if (request.method === "GET" && pathname === reportRoutes.summary) return jsonResponse(200, await handleReportSummaryGet(request), requestOrigin);
    if (request.method === "GET" && pathname === reconciliationRoutes.summary) return jsonResponse(200, await handleCloseDaySummaryGet(request), requestOrigin);
    if (request.method === "GET" && pathname === reconciliationRoutes.history) return jsonResponse(200, await handleReconciliationHistory(request), requestOrigin);
    if (request.method === "GET" && pathname.startsWith(customerRoutes.detailPrefix) && pathname !== customerRoutes.list) return jsonResponse(200, await handleCustomerDetail(request, pathname.slice(customerRoutes.detailPrefix.length)), requestOrigin);
    if (request.method === "GET" && pathname === workerRoutes.audit.path) return jsonResponse(200, await handleWorkerAudit(request), requestOrigin);
    if (request.method === "GET" && pathname.startsWith("/api/workers/") && pathname !== workerRoutes.audit.path && pathname !== workerRoutes.auditExport.path) return jsonResponse(200, await handleWorkerMember(request, pathname.split("/").pop()!), requestOrigin);
    if (request.method !== "POST" && request.method !== "GET" && request.method !== "PATCH" && request.method !== "PUT" && request.method !== "DELETE") return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Route not found" } }, requestOrigin);

    const body = await readBody(request);
    if (pathname === emailVerificationRoutes.send) return jsonResponse(200, await handleSendVerification(request), requestOrigin);
    if (pathname === emailVerificationRoutes.verify) return jsonResponse(200, await handleVerifyEmail(request, body), requestOrigin);
    if (pathname === passwordRoutes.update) return jsonResponse(200, await handlePasswordUpdate(request, body), requestOrigin);
    if (pathname === passwordRoutes.requestRecovery) return jsonResponse(200, await handlePasswordRecoveryRequest(body), requestOrigin);
    if (pathname === passwordRoutes.completeRecovery) return jsonResponse(200, await handlePasswordRecoveryComplete(body), requestOrigin);
    if (request.method === "POST" && workerActionMatch) {
      const actionBody = body && typeof body === "object" ? body as Record<string, unknown> : {};
      return jsonResponse(200, await handleWorkerRequest(request, { ...actionBody, userId: decodeURIComponent(workerActionMatch[1]) }), requestOrigin);
    }
    if (request.method === "POST" && pathname === workerRoutes.auditExport.path) return jsonResponse(200, await handleWorkerAuditExport(request, body), requestOrigin);
    if (pathname === workerRoutes.create.path) return jsonResponse(200, await handleWorkerRequest(request, body), requestOrigin);
    if (pathname === adminRoutes.path) return jsonResponse(200, await handleAdminRequest(request, body), requestOrigin);
    if (pathname === salesRoutes.path) return jsonResponse(200, await handleVoidSale(request, body), requestOrigin);
    if (pathname === salesRoutes.refund) return jsonResponse(200, await handleRefundSale(request, body), requestOrigin);
    if (pathname === accountRoutes.path) return jsonResponse(200, await handleAccountContext(request), requestOrigin);
    if (pathname === businessRoutes.path) return jsonResponse(200, await handleBusinessRegistration(request, body), requestOrigin);
    if (pathname === profileRoutes.path && request.method === "PATCH") return jsonResponse(200, await handleBusinessProfileUpdate(request, body), requestOrigin);
    if (pathname === branchRoutes.create) return jsonResponse(200, await handleBranchCreate(request, body), requestOrigin);
    if (request.method === "GET" && pathname === customerRoutes.list) return jsonResponse(200, await handleCustomerList(request), requestOrigin);
    if (pathname === customerRoutes.create) return jsonResponse(200, await handleCustomerRequest(request, body), requestOrigin);
    if (pathname === customerRoutes.creditPayment) return jsonResponse(200, await handleCreditPaymentRequest(request, body), requestOrigin);
    if (pathname === purchaseRoutes.receive) return jsonResponse(200, await handlePurchase(request, body), requestOrigin);
    if (pathname === expenseRoutes.create) return jsonResponse(200, await handleExpense(request, body), requestOrigin);
    if (pathname === inventoryRoutes.product) return jsonResponse(200, await handleProduct(request, body), requestOrigin);
    if (pathname === inventoryRoutes.stockAdjustment) return jsonResponse(200, await handleStockAdjustment(request, body), requestOrigin);
    if (pathname === inventoryRoutes.stockCount) return jsonResponse(200, await handleStockCount(request, body), requestOrigin);
    if (pathname === reportRoutes.summary) return jsonResponse(200, await handleReportSummary(request, body), requestOrigin);
    if (pathname === reconciliationRoutes.summary) return jsonResponse(200, await handleCloseDaySummary(request, body), requestOrigin);
    if (pathname === reconciliationRoutes.submit) return jsonResponse(200, await handleReconciliationSubmit(request, body), requestOrigin);
    if (pathname === syncRoutes.push) return jsonResponse(200, await handleSyncPush(request, body), requestOrigin);
    return jsonResponse(404, { error: { code: "NOT_FOUND", message: "Route not found" } }, requestOrigin);
  } catch (cause) {
    if (cause instanceof HttpError) {
      logger.warn("request rejected", { method: request.method, path: pathname, status: cause.status, code: cause.code, durationMs: Date.now() - startedAt });
      return jsonResponse(cause.status, { error: { code: cause.code, message: cause.message } }, requestOrigin);
    }
    logger.error("unhandled backend request error", { method: request.method, path: pathname, status: 500, durationMs: Date.now() - startedAt }, cause);
    return jsonResponse(500, { error: { code: "INTERNAL_ERROR", message: "Internal server error" } }, requestOrigin);
  }
}

async function nodeRequest(incoming: import("node:http").IncomingMessage) {
  const declaredLength = Number(incoming.headers["content-length"] ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    throw new HttpError(413, "PAYLOAD_TOO_LARGE", `Request body must not exceed ${MAX_BODY_BYTES} bytes`);
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  await new Promise<void>((resolve, reject) => {
    let overflowed = false;
    incoming.on("data", (rawChunk: Buffer | string) => {
      if (overflowed) return;
      const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
      totalBytes += chunk.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        overflowed = true;
        chunks.length = 0;
        reject(new HttpError(413, "PAYLOAD_TOO_LARGE", `Request body must not exceed ${MAX_BODY_BYTES} bytes`));
        return;
      }
      chunks.push(chunk);
    });
    incoming.on("end", () => {
      if (!overflowed) resolve();
    });
    incoming.on("error", (err) => {
      if (!overflowed) reject(err);
    });
  });
  const body = chunks.length ? Buffer.concat(chunks).toString("utf8") : undefined;
  const rawHost = incoming.headers.host?.trim();
  const host = rawHost && !/[\s/@\\]/.test(rawHost) ? rawHost : "localhost";
  const path = incoming.url ?? "/";
  let url: string;
  try {
    url = new URL(path, `http://${host}`).toString();
  } catch {
    url = new URL("/", "http://localhost").toString();
  }
  return new Request(url, {
    method: incoming.method,
    headers: incoming.headers as HeadersInit,
    ...(body === undefined ? {} : { body }),
  });
}

export function createApp() {
  return async (incoming: import("node:http").IncomingMessage, response: import("node:http").ServerResponse) => {
    try {
      const result = await handleRequest(await nodeRequest(incoming));
      result.headers.forEach((value, key) => response.setHeader(key, value));
      response.writeHead(result.status);
      response.end(Buffer.from(await result.arrayBuffer()));
    } catch (cause) {
      const origin = typeof incoming.headers.origin === "string" ? incoming.headers.origin : undefined;
      if (cause instanceof HttpError && cause.status === 413) {
        response.setHeader("connection", "close");
      }
      const result = cause instanceof HttpError
        ? jsonResponse(cause.status, { error: { code: cause.code, message: cause.message } }, origin)
        : jsonResponse(500, { error: { code: "INTERNAL_ERROR", message: "Internal server error" } }, origin);
      result.headers.forEach((value, key) => response.setHeader(key, value));
      response.writeHead(result.status);
      response.end(Buffer.from(await result.arrayBuffer()));
    }
  };
}
