# F051 — Personificação de suporte ("Ver como aluno")

## Status
Em implementação — 2026-12-09 · decisão em [ADR-018](../04-decisions/ADR-018-personificacao-suporte.md)

## Objetivo
Quando um aluno reporta um problema, o admin abre a Orion **como aquele
aluno** e vê exatamente a tela dele — mesmo funil, mesmos Leads, mesmas
Tarefas — sem pedir print, sem consultar o banco na mão.

## Relação com as specs existentes
- Estende o `/admin` da [F043](F043-admin-acesso-trial.md) (que deixava
  impersonate fora de escopo).
- Não fura a [F015](F015-multi-tenant.md): o admin **vira** a sessão do aluno,
  e todas as telas continuam escopadas por `user_id` da sessão.

## Comportamento

### Entrar
- Aba **Alunos** do `/admin`: cada aluno **com conta** e **não admin** ganha o
  botão **"Ver como aluno"**.
- O clique troca a sessão para a do aluno e abre `/` (o Dashboard dele).

### Durante
- Faixa fixa no topo de todas as telas: **"Você está vendo como
  `<e-mail>` · somente leitura"** + botão **"Voltar pra minha conta"**.
- **Somente leitura:** qualquer Server Action (coletar, diagnosticar, gerar
  Abordagem, mover card, salvar chave…) e o POST do Agente respondem com
  *"Modo suporte: somente leitura. Volte pra sua conta pra agir."* — nada é
  gravado, nenhuma chave do aluno é usada, nenhuma cota é consumida.
- A sessão expira em **30 minutos**.

### Sair
- "Voltar pra minha conta" restaura a sessão do admin e abre
  `/admin?tab=alunos`.

## Regras
- Só `User.role = admin` personifica; alvo admin é recusado.
- Os endpoints HTTP `/admin/*` do plugin ficam desligados (`disabledPaths`);
  entrar/sair passam por Server Actions com `requireAdmin()`.
- Sessão personificada **não** conta como "último login" do aluno no `/admin`.
- A linha em `session` com `impersonatedBy` é o registro de auditoria.

## Critérios de aceitação
- [ ] **AC1** — Admin clica "Ver como aluno" e vê o Dashboard, `/leads` e
      `/funil` com os dados do aluno.
- [ ] **AC2** — A faixa de modo suporte aparece em todas as telas enquanto a
      sessão é personificada, e só nela.
- [ ] **AC3** — Qualquer Server Action durante a personificação retorna a
      mensagem de somente leitura e não grava nada (ex.: mover card no funil
      volta o card e mostra o erro).
- [ ] **AC4** — "Voltar pra minha conta" restaura a sessão do admin sem novo
      login e abre `/admin?tab=alunos`.
- [ ] **AC5** — Aluno admin não tem botão; chamada direta é recusada.
- [ ] **AC6** — Não-admin não consegue personificar (action exige
      `requireAdmin`; `POST /api/auth/admin/impersonate-user` responde 404).
- [ ] **AC7** — A coluna "Login" do `/admin` ignora sessões personificadas.
- [ ] **AC8** — A sessão personificada expira em 30 minutos.

## Decisões de implementação
- Plugin `admin()` em `src/lib/auth/index.ts`; sem `adminClient` (o client não
  chama `/admin/*`).
- Guard em `src/lib/auth/require-user.ts`: `ImpersonacaoSomenteLeituraError`
  quando a sessão tem `impersonatedBy` e o request é Server Action (header
  `next-action`). Erro próprio, **não** `AuthError` — o layout trata
  `AuthError` deslogando. Entra no `mensagemEscopo` pra virar mensagem
  amigável nas actions.
- `/api/agente` chama o guard explicitamente (POST de rota não tem
  `next-action`).
- Actions em `src/actions/admin/personificar.ts`.
- Faixa em `src/components/faixa-personificacao.tsx`, renderizada pelo
  layout `(orion)`.

## Fora do escopo
- Personificar com escrita.
- Banir aluno / trocar papel pela UI (o plugin permite; fica desligado).
- Avisar o aluno de que foi visto (a política de Privacidade já deve cobrir
  acesso de suporte — revisar texto à parte).

## Custo estimado
**$0** — só banco e UI.
