// F046 / ADR-018 — consentimento obrigatório na autorização do MCP.
//
// O plugin `mcp` do Better Auth só mostra a tela de consentimento quando o
// cliente manda `prompt=consent`; senão emite o código direto. Com Dynamic
// Client Registration aberto, isso deixaria qualquer site registrar um cliente
// e, com um link, levar o token de um aluno logado sem ele ver nada. Aqui a
// requisição de autorização é reescrita pra sempre pedir consentimento.
// Puro: Request → Request.

const ROTA_AUTORIZAR = "/api/auth/mcp/authorize";

export function forcarConsentimento(request: Request): Request {
  const url = new URL(request.url);
  if (url.pathname !== ROTA_AUTORIZAR) return request;
  if (url.searchParams.get("prompt") === "consent") return request;
  // O plugin compara `prompt === "consent"` exato: "login consent" não serve.
  url.searchParams.set("prompt", "consent");
  return new Request(url, request);
}
