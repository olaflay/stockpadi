import type { IncomingMessage, ServerResponse } from "node:http";
import { assertRuntimeEnvironment, CLIENT_COMPATIBILITY_VERSION, getEnvironmentIdentity } from "../src/shared/environment.js";

function compatibilityHeaders(): Record<string, string> {
  return {
    "x-build-version": getEnvironmentIdentity(process.env, "backend").buildVersion,
    "x-min-client-version": process.env.MIN_CLIENT_VERSION?.trim() || CLIENT_COMPATIBILITY_VERSION,
  };
}

let cachedHandler: ((request: IncomingMessage, response: ServerResponse) => Promise<void>) | undefined;

export function restorePublicUrl(request: Pick<IncomingMessage, "headers" | "url">) {
  const rawHost = typeof request.headers.host === "string" ? request.headers.host.trim() : "";
  const host = rawHost && !/[\s/@\\]/.test(rawHost) ? rawHost : "localhost";
  const url = new URL(request.url ?? "/", `http://${host}`);
  const rewrittenPath = url.searchParams.get("__path");
  if (rewrittenPath === null) return url.pathname;

  url.searchParams.delete("__path");
  const search = url.searchParams.toString();
  const pathname = `/${rewrittenPath}`;
  request.url = `${pathname}${search ? `?${search}` : ""}`;
  return pathname;
}

/** Vercel Node handler. Health stays independent of the application bundle. */
export default async function handler(request: IncomingMessage, response: ServerResponse) {
  const pathname = restorePublicUrl(request);

  if (process.env.NODE_ENV !== "test") {
    try {
      assertRuntimeEnvironment(process.env, "backend");
    } catch (cause) {
      response.writeHead(500, { "content-type": "application/json", ...compatibilityHeaders() });
      response.end(JSON.stringify({ error: { code: "INVALID_RUNTIME_CONFIGURATION", message: "Backend runtime configuration is invalid" } }));
      return;
    }
  }

  if (request.method === "GET" && (pathname === "/" || pathname === "/health")) {
    response.writeHead(200, { "content-type": "application/json", ...compatibilityHeaders() });
    response.end(JSON.stringify({
      status: "ok",
      service: process.env.SERVICE_NAME || "backend",
      ...getEnvironmentIdentity(process.env, "backend"),
    }));
    return;
  }

  try {
    if (!cachedHandler) {
      const { createApp } = await import("../src/app.js");
      cachedHandler = createApp();
    }
    await cachedHandler(request, response);
  } catch (cause) {
    console.error("backend function bootstrap failed", cause);
    if (response.headersSent) return response.end();
    response.writeHead(500, { "content-type": "application/json", ...compatibilityHeaders() });
    response.end(JSON.stringify({ error: { code: "FUNCTION_BOOT_FAILED", message: "Backend function could not start" } }));
  }
}
