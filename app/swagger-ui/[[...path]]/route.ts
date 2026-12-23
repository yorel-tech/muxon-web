import { NextRequest } from "next/server";
import { proxyToBackend } from "@/lib/server/backend-proxy";

export const dynamic = "force-dynamic";

export function GET(request: NextRequest) {
  const isRoot = request.nextUrl.pathname === "/swagger-ui";
  return proxyToBackend(request, isRoot ? "/swagger-ui.html" : undefined);
}
