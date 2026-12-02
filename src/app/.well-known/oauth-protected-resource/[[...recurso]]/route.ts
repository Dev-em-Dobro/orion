// F046 / ADR-018 — metadados do recurso protegido (RFC 9728). Os clientes MCP
// pedem tanto `/.well-known/oauth-protected-resource` quanto a forma com o
// caminho do recurso (`.../oauth-protected-resource/api/mcp`); as duas caem
// aqui pelo catch-all opcional.

import { oAuthProtectedResourceMetadata } from "better-auth/plugins";
import { auth } from "@/lib/auth";

export const GET = oAuthProtectedResourceMetadata(auth);
