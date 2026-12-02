// F046 — endpoint do MCP do Orion (Streamable HTTP, stateless).
// Spec: /specs/02-features/F046-mcp-do-orion.md · ADR-018
//
// Cada POST monta um `McpServer` novo com o `userId` do token OAuth e responde
// em JSON (sem SSE de longa duração, sem sessão MCP no servidor) — cabe numa
// função serverless e no ADR-002.

import { withMcpAuth } from "better-auth/plugins";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { auth } from "@/lib/auth";
import { usuarioTemCompraVerificada } from "@/lib/compra/servico";
import { criarServidorMcp } from "@/lib/mcp/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

function comCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

const atender = withMcpAuth(auth, async (req, sessao) => {
  const userId = sessao.userId;
  if (!userId) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "Token sem usuário" }, id: null },
      { status: 401 },
    );
  }

  const temAcesso = await usuarioTemCompraVerificada(userId);
  const server = criarServidorMcp({ userId, temAcesso });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  // Em modo JSON a Response só resolve com todas as respostas prontas; o
  // servidor e o transporte morrem com a requisição (nada fica em memória).
  return transport.handleRequest(req);
});

export async function POST(req: Request) {
  const res = comCors(await atender(req));
  if (res.status === 401) {
    // RFC 9728: aponta pro metadado do PRÓPRIO recurso (`/api/mcp`). O
    // `withMcpAuth` aponta pro endpoint interno do Better Auth, que alguns
    // clientes não seguem.
    const origem = new URL(req.url).origin;
    res.headers.set(
      "WWW-Authenticate",
      `Bearer resource_metadata="${origem}/.well-known/oauth-protected-resource/api/mcp"`,
    );
  }
  return res;
}

/** Stateless: não há stream de servidor (GET) nem sessão pra encerrar (DELETE). */
function naoPermitido() {
  return comCors(
    Response.json(
      { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null },
      { status: 405, headers: { Allow: "POST, OPTIONS" } },
    ),
  );
}

export const GET = naoPermitido;
export const DELETE = naoPermitido;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
