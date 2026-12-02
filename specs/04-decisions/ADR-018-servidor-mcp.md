# ADR-018 — Servidor MCP remoto com OAuth do Better Auth

## Status
Aceita — 2026-12-02 (para a [F046](../02-features/F046-mcp-do-orion.md)).

## Contexto
A [F046](../02-features/F046-mcp-do-orion.md) expõe as ferramentas do Agente
([F029](../02-features/F029-agente-orion.md)) e algumas ações reversíveis pelo
**Model Context Protocol**, pra que o aluno use o Orion de dentro do Claude,
ChatGPT ou Cursor.

Três decisões precisam de registro: **transporte**, **autenticação** e a
**lib nova** (regra do projeto: "sem nova lib sem ADR").

### Constraints
- Multi-tenant ([ADR-008](ADR-008-multi-tenant.md)) inegociável.
- Sem workers ([ADR-002](ADR-002-sem-workers-fase-1.md)) — serverless na Vercel.
- Aluno não é dev de infraestrutura: conectar tem que ser "colar uma URL".
- Login é Better Auth, sem senha ([ADR-007](ADR-007-better-auth.md)).

## Decisão
1. **Servidor remoto, Streamable HTTP, stateless**, numa rota do próprio Next
   (`/api/mcp`). Cada requisição monta um `McpServer` novo com o `userId` no
   closure; sem sessão MCP, sem SSE de longa duração.
2. **OAuth 2.1 + PKCE + Dynamic Client Registration pelo plugin `mcp` do
   Better Auth**, que já está instalado. O token é emitido pelo mesmo servidor
   de identidade do app. **Consentimento forçado** em toda autorização
   (`prompt=consent` injetado no `/api/auth/mcp/authorize`) — o plugin só pede
   consentimento quando o cliente pede, e DCR aberto sem consentimento deixa
   qualquer site obter token de aluno logado.
3. **`@modelcontextprotocol/sdk`** (SDK oficial) como implementação do
   protocolo, usando `McpServer` + `WebStandardStreamableHTTPServerTransport`
   (Request/Response nativos, sem Express).

## Alternativas consideradas

| Opção | Avaliação |
|-------|-----------|
| **Remoto HTTP (escolhida)** | Aluno cola a URL; funciona em Claude web/desktop, ChatGPT, Cursor |
| Local (stdio, `npx orion-mcp`) | Exigiria credencial de banco ou um token + API própria na máquina do aluno; não funciona no Claude web/ChatGPT |
| **OAuth do Better Auth (escolhida)** | Zero lib nova de auth; mesmo login; padrão que os clientes MCP esperam |
| Token pessoal (PAT) colado no cliente | Mais simples, mas Claude/ChatGPT esperam OAuth em conector remoto; fica como v2 pra clientes sem OAuth |
| `@better-auth/oauth-provider` (sucessor do plugin `mcp`) | Pacote novo e separado; o plugin `mcp` resolve hoje com o que já está instalado. Migrar quando o `mcp` for removido |
| **SDK oficial (escolhida)** | Mantido pela Anthropic/comunidade MCP; transporte Web Standard nativo; zod compatível |
| `mcp-handler` (Vercel) | Camada sobre o mesmo SDK; traz Redis opcional pra SSE que não usamos. Uma dependência a mais sem ganho |
| Implementar JSON-RPC na mão | Protocolo muda rápido (versões, capabilities); manter na mão é dívida |

## Consequências

### Positivas
- Aluno conecta em 1 minuto, com o login que já tem.
- Isolamento por construção: `userId` vem do token; ferramentas não têm campo
  de usuário (mesma regra 2 do [ADR-014](ADR-014-agente-orion.md)).
- Custo marginal ~zero: o LLM é do cliente do aluno.

### Negativas / a aceitar
- **Três tabelas novas** do plugin (`oauthApplication`, `oauthAccessToken`,
  `oauthConsent`). DCR aberto cria uma linha por cliente que se registra —
  aceitável no volume atual; limpar registros órfãos se crescer.
- O plugin `mcp` do Better Auth é marcado como legado em favor do
  `@better-auth/oauth-provider`. Migração futura provável (troca de plugin,
  tabelas parecidas).
- **Prompt injection** com ferramentas de escrita: a v1 aceita o risco porque
  as escritas são reversíveis, unitárias e gratuitas. Qualquer ferramenta
  paga ou irreversível exige rever este ADR.
- Login por magic link aberto em **outro navegador** perde o contexto da
  autorização (cookie de 10 min do plugin). O aluno logado só repete o
  "Conectar" — a segunda vez vai direto pra tela de autorização.
