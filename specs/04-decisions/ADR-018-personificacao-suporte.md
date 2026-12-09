# ADR-018 — Personificação de suporte com o plugin `admin` do Better Auth

## Status
Aceita — 2026-12-09. Feature: [F051](../02-features/F051-personificacao-suporte.md).

## Contexto

Relato de aluno chega como texto e print ("ver todos abre a lista errada",
"meu funil não mostra os abordados"). Pra reproduzir, o time precisa **ver a
Orion com os dados daquele aluno** — e o isolamento da F015 existe justamente
pra que ninguém veja. Hoje a alternativa é consultar o banco na mão e
imaginar a tela, o que é lento e erra.

A [F043](../02-features/F043-admin-acesso-trial.md) deixou "impersonate" fora
de escopo. Esta decisão o traz pra dentro, com regras.

## Decisão

1. **Usar o plugin `admin` do Better Auth** (`better-auth/plugins`), que já
   vem no pacote instalado (`better-auth@1.6.x`). **Não é dependência nova** —
   este ADR existe porque muda a superfície de autenticação, não por causa de
   lib.
   - Ele cria uma sessão do aluno marcada com `session.impersonatedBy`,
     guarda a sessão do admin num cookie assinado `admin_session` e a devolve
     no `stopImpersonating`.
   - Já recusa personificar outro admin (`allowImpersonatingAdmins: false`).
   - Reescreve o cookie cache da ADR-015 na hora da troca — a defasagem de
     5 min não se aplica a entrar/sair.
2. **Todos os endpoints HTTP `/admin/*` do plugin ficam desligados** via
   `disabledPaths`. O plugin traz 15 rotas (ban, set-role, create-user,
   set-user-password…); a Orion não precisa de nenhuma pela rede. Entrar e
   sair da personificação passam por **Server Actions** que chamam
   `auth.api.*` no servidor (o `disabledPaths` só vale pro roteador HTTP) e
   exigem `requireAdmin()` antes.
3. **Somente leitura.** Sessão com `impersonatedBy` não executa Server Action
   nem POST de rota: o guard mora no `requireUser` (por onde as 24 actions já
   passam) e é ativado pelo header `next-action`. Motivo: na Orion escrever
   custa dinheiro do aluno — as chaves são dele (BYOK, F016), a cota mensal
   é dele (F035) — e mover um card muda o funil e as cobranças dele (F031).
   Suporte precisa **ver**; pra corrigir algo, usa o `/admin`.
4. **Sessão curta:** 30 minutos.
5. **Auditoria:** a linha em `session` com `impersonatedBy` é o registro de
   quem viu quem e quando. Sessões personificadas não contam como "último
   login" do aluno no `/admin`.

## Alternativas descartadas

- **Personificação própria** (cookie + override do `user_id` no
  `requireTenant`): reimplementa o que o plugin faz, sem a troca de cookie
  cache e sem o bloqueio de admins. Mais código de auth caseiro.
- **Painel admin "espelho"** (renderizar as telas do aluno passando `userId`):
  cada tela teria de aceitar um usuário que não é o da sessão — fura o
  princípio da F015 em dezenas de lugares.
- **Personificação com escrita**: descartada pelo item 3.

## Consequências

- Migração: `user.banned`, `user.banReason`, `user.banExpires` (exigidos
  pelo schema do plugin, sem uso na Orion) e `session.impersonatedBy`.
- Se um dia a Orion quiser banir aluno pela UI, a base já existe — mas exige
  reabrir o `disabledPaths` com nova decisão.
- Admin recém-promovido pelo self-heal do `requireAdmin` pode esperar até
  5 min (cookie cache) até o plugin enxergar o `role=admin` novo.
