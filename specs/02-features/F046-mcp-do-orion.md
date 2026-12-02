# F046 — MCP do Orion (o Orion dentro do Claude, ChatGPT e Cursor)

## Status
Em construção — 2026-12-02 · decisão arquitetural em
[ADR-018](../04-decisions/ADR-018-servidor-mcp.md)

> IDs: F045 e F050 estão reservados por branches não mergeadas
> (`feature/F045-abordagem-ja-enviada`, `feature/F050-desafio`).

## Objetivo
O aluno conecta o Orion no assistente que ele **já usa** (Claude, ChatGPT,
Cursor, Claude Code) e, de lá, **tira dúvidas** e **executa ações simples**
sobre os próprios dados — sem abrir o app.

Exemplos que precisam funcionar:
- *"Quem eu abordo hoje no Orion?"*
- *"Por que a Clínica Sorriso está com score 82?"*
- *"Marca como enviada a Abordagem da Pizzaria do Zé."*
- *"O Dr. Paulo respondeu, registra isso."*
- *"Descarta a Padaria Central, fechou as portas."* / *"Desfaz, foi engano."*
- *"Como eu precifico um site de clínica?"* (material do Builders Club)

É a [F029](F029-agente-orion.md) (Agente) servida por um protocolo aberto
([Model Context Protocol](https://modelcontextprotocol.io)) em vez do chat
interno: **mesmas ferramentas de leitura, mesmas regras de isolamento** — mais
um conjunto pequeno de **ações reversíveis**.

## Princípios
1. **Isolamento é do servidor** (herdado da F029/ADR-014). O `user_id` vem do
   token OAuth, no servidor. **Nenhuma ferramenta tem parâmetro de usuário.**
2. **Só ações reversíveis.** Toda escrita tem um caminho de volta pela própria
   MCP (`descartar_lead` ↔ `restaurar_lead`; `registrar_desfecho` ↔
   `corrigir_status`) e nunca apaga Diagnóstico, Dor nem Abordagem
   ([F024](F024-estado-do-lead-reversivel.md)).
3. **Nada pago na v1.** Nenhuma ferramenta chama Places, PageSpeed nem LLM —
   coleta, Diagnóstico e geração de Abordagem continuam no app. O LLM que
   conversa é o do **cliente** do aluno; o servidor MCP só consulta banco.
4. **Uma coisa por vez.** Escritas recebem **um** id. Não há lote pela MCP —
   limita o estrago de uma instrução maliciosa vinda de dado de terceiro
   (prompt injection, ver Riscos).
5. **Mesma regra de negócio do app.** As ferramentas de escrita chamam as
   mesmas funções de `src/lib/` que as Server Actions — não existe uma segunda
   implementação de "registrar desfecho".
6. **Linguagem ubíqua** nas descrições e respostas: Lead, Diagnóstico, Dor,
   Abordagem, score.

## Conexão (o que o aluno faz)
1. No cliente MCP, adiciona um conector remoto com a URL
   `https://<host do Orion>/api/mcp`.
2. O cliente descobre o servidor OAuth (`/.well-known/oauth-protected-resource`
   e `/.well-known/oauth-authorization-server`), registra-se sozinho (Dynamic
   Client Registration) e abre o navegador.
3. Sem sessão → tela de login normal do Orion (Google ou magic link). Com
   sessão → direto pra tela de **autorização**.
4. Tela `/mcp/autorizar`: "**<nome do cliente>** quer acessar seu Orion: ler
   seus Leads, fila e tarefas e fazer ações reversíveis (marcar enviada,
   registrar desfecho, descartar/restaurar, adiar tarefa)". Botões
   **Permitir** / **Negar**.
5. Permitir → o cliente recebe o token e as ferramentas aparecem.

A tela de autorização é **obrigatória em toda conexão** (o servidor força
`prompt=consent`). Sem ela, qualquer site poderia registrar um cliente e, com
um link, obter token de um aluno logado sem ele perceber.

## Autenticação
- **OAuth 2.1 com PKCE**, servido pelo plugin `mcp` do Better Auth
  (já é dependência — [ADR-007](../04-decisions/ADR-007-better-auth.md)).
- Access token: **1 hora**. Refresh token: **7 dias** (defaults do plugin).
- Tabelas novas do plugin: `oauthApplication`, `oauthAccessToken`,
  `oauthConsent`.
- Toda chamada valida: token existe e não expirou → `userId` →
  **compra verificada** ([F019.1](F019.1-ativacao-acesso.md)). Sem compra
  verificada, todas as ferramentas devolvem a mesma mensagem: "ative seu
  acesso em /ativar-acesso".

## Transporte
**Streamable HTTP**, **stateless** (sem sessão MCP no servidor, sem SSE de longa
duração), em `POST /api/mcp`, runtime Node. Uma requisição = uma resposta JSON.
Encaixa no modelo serverless da Vercel e no [ADR-002](../04-decisions/ADR-002-sem-workers-fase-1.md)
(sem workers). `GET`/`DELETE` em `/api/mcp` → 405.

## Ferramentas

### Leitura (as da F029, mesmos handlers)
| Ferramenta | Devolve |
|------------|---------|
| `listar_leads` | Leads com filtros (status, categoria, score mínimo, site, atendimento), ≤ 25 |
| `detalhar_lead` | Lead + último Diagnóstico + Dores + Abordagens (com `id`, sem o texto) |
| `explicar_score` | Decomposição da [F003](F003-score-e-priorizacao.md) |
| `resumo_do_funil` | Contagem por status + taxas de conversão |
| `fila_do_dia` | A fila da [F025](F025-fila-do-dia.md) |
| `tarefas_pendentes` | Cobranças da [F031](F031-central-de-tarefas.md), com `marco` (necessário pra adiar) |
| `follow_up_pendente` | Leads abordados fora da janela de follow-up |

Anotação MCP: `readOnlyHint: true`.

### Dúvidas
| Ferramenta | Devolve |
|------------|---------|
| `buscar_ajuda` | Até 3 trechos dos materiais do Builders Club (guia de setup do Orion, scripts de venda, precificação, contrato, briefing, prompts, portfólio) que casam com a pergunta, com título e link pra tela de Entregáveis |

Busca por palavra-chave nos `.md` de `content/entregaveis/` (fora o arsenal de
sites, que é HTML). Sem embeddings, sem RAG — fora do escopo como na F029.

### Ações reversíveis
| Ferramenta | Parâmetros | Faz | Desfaz com |
|------------|-----------|-----|-----------|
| `marcar_abordagem_enviada` | `abordagem_id` | Igual ao botão "Marquei como enviada" ([F006](F006-follow-up-e-funil.md)): marca enviada e, se o Lead estava em `priorizado`/`enriquecido`, move pra `contatado` | `corrigir_status` |
| `registrar_desfecho` | `lead_id`, `desfecho` (`respondeu`, `qualificado`, `proposta`, `ganho`, `perdido`) | Igual ao desfecho da F006, com a mesma trava `podeRegistrarDesfecho` (não regride) | `corrigir_status` |
| `corrigir_status` | `lead_id`, `status` | Igual à correção da F024 (pode regredir; não apaga nada) | `corrigir_status` |
| `mandar_pro_funil` | `lead_id` | `novo` → `enriquecido` ([F034](F034-funil-kanban.md)); em outro status, não muda nada | `corrigir_status` |
| `descartar_lead` | `lead_id`, `motivo?` (≤ 140) | Descarte da F024 | `restaurar_lead` |
| `restaurar_lead` | `lead_id` | Restauração da F024 | `descartar_lead` |
| `adiar_tarefa` | `tipo`, `lead_id?`, `marco` | Adia a cobrança por 1 dia ([F031](F031-central-de-tarefas.md)) | volta sozinha |

Anotações MCP: `readOnlyHint: false`, `destructiveHint: false`,
`idempotentHint: true`. Clientes como o Claude pedem confirmação do aluno antes
de ferramentas que não são read-only.

Toda resposta de escrita diz **o estado final** (`status` do Lead) — o modelo
não precisa adivinhar se funcionou.

Fora da v1 (exigem chamada paga ou não são reversíveis): coletar Leads,
diagnosticar, aprofundar, gerar Abordagem/proposta, excluir descartados,
exportar CSV, dispensar tarefa, ações em lote.

## Limites
- ≤ 25 registros por chamada de leitura (igual F029).
- Sem cota diária na v1: leitura e escrita custam só consulta ao banco. O uso
  fica registrado no log do servidor (ferramenta + `userId`) pra medir e, se
  preciso, criar a operação de cota `mcp_chamada` numa emenda.

## Critérios de aceitação
- [ ] **AC1** — Um cliente MCP (Claude) conecta pela URL `/api/mcp`, passa pelo
      login e pela tela de autorização e lista as 15 ferramentas.
- [ ] **AC2** — Sem token ou com token expirado, `/api/mcp` responde 401 com
      `WWW-Authenticate` apontando pro `/.well-known/oauth-protected-resource`.
- [ ] **AC3** — `/mcp/autorizar` aparece **em toda** autorização, inclusive
      quando o aluno já está logado e o cliente não pediu `prompt=consent`.
- [ ] **AC4** — **Isolamento**: com o token do aluno A, nenhuma ferramenta lê
      ou altera Lead, Abordagem ou tarefa do aluno B, mesmo passando o id
      certo do aluno B. Coberto por teste automatizado.
- [ ] **AC5** — Aluno sem compra verificada recebe a mensagem de ativação em
      qualquer ferramenta, sem tocar nos dados.
- [ ] **AC6** — `descartar_lead` seguido de `restaurar_lead` devolve o Lead ao
      status da regra da F024; `registrar_desfecho` errado é desfeito com
      `corrigir_status`.
- [ ] **AC7** — Nenhuma ferramenta importa coleta, Diagnóstico, LLM ou cota
      (verificado por teste de import, como no AC5 da F029).
- [ ] **AC8** — As Server Actions de desfecho, correção, envio, descarte,
      restauração e adiamento continuam com o mesmo comportamento na UI
      (passam a chamar a mesma função de `src/lib/`).
- [ ] **AC9** — `buscar_ajuda("como precificar site")` devolve trecho do guia de
      precificação.

## Decisões de implementação
- `src/lib/mcp/servidor.ts` — monta o `McpServer` por requisição, com
  `userId` fechado no closure.
- `src/lib/mcp/ferramentas-leitura.ts` — adapta as ferramentas da F029
  (`src/lib/agente/ferramentas.ts`) pro formato MCP, sem reescrever handler.
- `src/lib/leads/acoes.ts` e `src/lib/tarefas/adiar.ts` — regras de escrita
  escopadas por `userId`, usadas pelas Server Actions **e** pela MCP.
- `src/lib/mcp/ajuda.ts` — busca nos materiais.
- `src/app/api/mcp/route.ts` — `withMcpAuth` do Better Auth +
  `WebStandardStreamableHTTPServerTransport` stateless.
- `src/app/.well-known/oauth-*/route.ts` — metadados de descoberta.
- `src/app/(orion)/mcp/autorizar/` — tela de autorização.
- `GET /api/auth/mcp/authorize` passa a forçar `prompt=consent`.
- Lib nova: `@modelcontextprotocol/sdk` → [ADR-018](../04-decisions/ADR-018-servidor-mcp.md).

## Riscos
| Risco | Mitigação |
|-------|-----------|
| **Prompt injection** via dado de terceiro (nome do negócio, texto do site) instruindo o modelo a agir | Só ações reversíveis, uma por chamada, nada pago; cliente pede confirmação nas escritas |
| Site malicioso obtendo token de aluno logado (cliente registrado dinamicamente) | Tela de autorização obrigatória, com o nome do cliente |
| Token vazado | Expira em 1 h; refresh em 7 dias; revogação manual pela tabela até existir tela (ver Fora do escopo) |
| Abuso de leitura (loop do cliente) | ≤ 25 registros por chamada; log por chamada; cota como emenda se precisar |
| Divergência de regra entre app e MCP | Escritas chamam a mesma função de `src/lib/` (AC8) |

## Fora do escopo (F046)
- Tela de "apps conectados" com revogação (v2; por ora, apagar o
  `oauthAccessToken` resolve).
- Ferramentas pagas (coleta, Diagnóstico, Abordagem, proposta).
- Ações em lote.
- Resources e prompts MCP (só ferramentas na v1 — é o que todo cliente suporta).
- Token pessoal (PAT) para clientes sem OAuth.
