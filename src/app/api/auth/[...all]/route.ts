// F014 — route handlers do Better Auth (OAuth callback + magic link).
// F046 — também serve o OAuth do MCP do Orion (`/api/auth/mcp/*`).

import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { forcarConsentimento } from "@/lib/mcp/consentimento";

const handler = toNextJsHandler(auth);

export const POST = handler.POST;

export async function GET(request: Request) {
  return handler.GET(forcarConsentimento(request));
}
