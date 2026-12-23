import { NextRequest } from "next/server";

/**
 * Headers that describe one connection rather than the message, plus the ones `fetch` sets itself.
 * They must not be copied between the browser and the API.
 */
const SKIPPED_REQUEST_HEADERS = new Set([
  "connection",
  "content-length",
  "expect",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** `fetch` has already decompressed the body, so its original encoding and length no longer apply. */
const SKIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "transfer-encoding",
]);

/**
 * API address as seen from this server. Read per request, with a computed key, so that Next.js does
 * not inline the build machine's value: one image has to work wherever it is deployed.
 */
function backendBase(): string {
  const read = (key: string) => (process.env[key] || "").trim();
  const base =
    read("NEXT_PUBLIC_API_BASE") || read("NEXT_PUBLIC_API_URL") || "http://localhost:8080";
  return base.replace(/\/+$/, "");
}

function copyHeaders(source: Headers, skipped: Set<string>): Headers {
  const target = new Headers();
  source.forEach((value, key) => {
    if (!skipped.has(key.toLowerCase())) target.append(key, value);
  });
  return target;
}

/** Forwards a request to core-services and streams both bodies. */
export async function proxyToBackend(request: NextRequest, path?: string): Promise<Response> {
  const url = `${backendBase()}${path ?? request.nextUrl.pathname}${request.nextUrl.search}`;
  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers: copyHeaders(request.headers, SKIPPED_REQUEST_HEADERS),
    body: request.body,
    cache: "no-store",
    redirect: "manual",
    signal: request.signal,
  };
  if (request.body) init.duplex = "half";

  try {
    const response = await fetch(url, init);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: copyHeaders(response.headers, SKIPPED_RESPONSE_HEADERS),
    });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error(`Could not reach the Muxon API at ${url}:`, error);
    return Response.json(
      { code: "API_UNREACHABLE", message: "Could not reach the Muxon API." },
      { status: 502 }
    );
  }
}
