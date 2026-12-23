import { NextRequest } from "next/server";
import { proxyToBackend } from "@/lib/server/backend-proxy";

export const dynamic = "force-dynamic";

/**
 * Sends every /api/v1 path without a route of its own to core-services. A rewrite in
 * next.config.mjs cannot do this, because its destination is fixed when the image is built.
 */
const handler = (request: NextRequest) => proxyToBackend(request);

export {
  handler as DELETE,
  handler as GET,
  handler as HEAD,
  handler as OPTIONS,
  handler as PATCH,
  handler as POST,
  handler as PUT,
};
