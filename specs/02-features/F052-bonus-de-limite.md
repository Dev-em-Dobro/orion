# F052 — Bônus de limite por aluno (Desafio de dezembro/janeiro)

## Status
Em implementação — 2026-12-15

## Objetivo
Dar a um **grupo de alunos escolhido a dedo** um teto maior numa operação
mensal da [F035](F035-planos-e-limites.md), **por tempo limitado**, sem mexer
no plano deles nem no de ninguém mais.

Caso que motivou: os participantes do Desafio de dezembro/janeiro passam de
**300 para 500 Leads novos por mês** em dezembro de 2026 e janeiro de 2027.
Em 01/02/2027 voltam sozinhos ao teto do plano.

## Relação com as specs existentes
- Estende a [F035](F035-planos-e-limites.md): o teto de uma operação deixa de
  ser só `CATALOGO_PLANOS[plano].limites[op]` e passa a ser o **maior** entre
  ele e os bônus vigentes do aluno.
- **Não** é plano nem entitlement. Não aparece na Hubla, não dá acesso ao app,
  não muda o que `planoDoUsuario` responde. Por isso mora numa tabela própria
  e não em `HublaEntitlement`: uma linha "ativa" lá pode liberar acesso em
  checagens que aceitam qualquer produto.

## Comportamento
- Um bônus é: **e-mail**, **operação** (uma das `OPERACOES_MENSAIS`),
  **teto**, **início**, **fim** e **motivo** (texto livre, ex.
  `desafio-2026-12`).
- Vigente quando `inicio <= agora <= fim`.
- O teto efetivo da operação é `max(teto do plano, maior teto de bônus vigente)`.
  O bônus **nunca diminui** o limite: um aluno Agência (800) com bônus de 500
  continua com 800.
- O aluno é casado por e-mail do mesmo jeito que o plano: `purchaseEmail` e
  `email` de login, normalizados (trim + minúsculas). O bônus vale para quem
  ainda não criou conta: quando criar, já entra com o teto maior.
- O medidor da topbar (e o detalhe dele) e o `/planos` mostram o teto efetivo
  (ex. `120 / 500`).
- A coleta barra e corta pelo teto efetivo, igual barra hoje pelo do plano.

## Como conceder
Pelo script, sem UI nesta versão:

```
npx tsx scripts/conceder-bonus-limite.mts --arquivo=lista.txt --dry-run
npx tsx scripts/conceder-bonus-limite.mts --arquivo=lista.txt
npx tsx scripts/conceder-bonus-limite.mts --arquivo=lista.txt --revogar
```

Padrões do script (o caso do Desafio): operação `lead_novo`, teto `500`,
início `2026-12-01`, fim `2027-01-31` (fim do dia em São Paulo), motivo
`desafio-2026-12`. Todos mudam por flag (`--operacao`, `--teto`, `--inicio`,
`--fim`, `--motivo`).

Rodar de novo com a mesma lista é seguro (upsert por e-mail + operação +
motivo). `--revogar` apaga os bônus daquele motivo para os e-mails da lista.

## Critérios de aceitação
- **AC1** — Aluno Pro sem bônus: teto de `lead_novo` continua 300.
- **AC2** — Aluno Pro com bônus vigente de 500: teto 500 no medidor, no `/planos`
  e na coleta (que só barra depois do 500º Lead novo do mês).
- **AC3** — Bônus fora da janela (antes do início ou depois do fim) é
  ignorado: em 01/02/2027 o mesmo aluno volta a 300 sem ninguém rodar nada.
- **AC4** — Bônus menor que o teto do plano não reduz o limite.
- **AC5** — Bônus casa por `purchaseEmail` ou por `email`, normalizados.
- **AC6** — O bônus não muda o plano mostrado nem libera acesso ao app.

## Fora do escopo
- Tela no `/admin` para conceder/revogar (script basta para um evento).
- Bônus aditivo ("+200"): o pedido é um teto, e `max` não tem a armadilha de
  somar duas vezes quando o aluno está em duas listas.
