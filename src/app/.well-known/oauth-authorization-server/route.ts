// F046 / ADR-018 — metadados do servidor OAuth (RFC 8414) pros clientes MCP.

import { oAuthDiscoveryMetadata } from "better-auth/plugins";
import { auth } from "@/lib/auth";

export const GET = oAuthDiscoveryMetadata(auth);
