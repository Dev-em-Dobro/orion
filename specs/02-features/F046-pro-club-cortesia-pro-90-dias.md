# F046 — PRO do Club ganha cortesia Pro de 90 dias no Orion

## Status
Em implementação — 2026-12-08.

## Contexto

Até aqui o **PRO do Builders Club** abria a porta do Orion só no plano
**Free** (40 Leads/mês) e a cortesia Pro (`trial-pro-*`) era exclusiva do
Elite e da Black Infinita ([F035](F035-planos-e-limites.md) AC28,
[F042](F042-black-infinita-cortesia.md); Club F058).

A partir de 2026-12-08 a oferta PRO da página de vendas passa a incluir
**90 dias de Orion Pro**. Depois dos 90 dias o aluno volta ao que já tinha
(plano Free, pela própria oferta PRO). Decisão do Roberto: vale para toda
compra PRO **a partir do deploy**; quem já era PRO **não** ganha (sem lote
retroativo).

Emenda de [F019](F019-webhook-hubla.md), [F035](F035-planos-e-limites.md) e
do Club F058.

## Comportamento

No `classificarGrant` (webhook Hubla, `customer.member_added`):

- Oferta PRO (`idsOfertaProHubla()`: à vista `XaY8QNfZlOO1XBgjzMfY`, mensal
  `drj7n2oUUYP5CBvzu7b7`, funil `iuuGi4K9xp2DMDMs7aZZ` e `HUBLA_OFFER_ID_PRO`)
  ou produto separado `HUBLA_PRODUCT_ID_CLUB_PRO`:
  - `chaveEntitlement` = offer id PRO (porta de acesso, como antes)
  - `cortesiaPro: true` → mesma cortesia do Elite: `HUBLA_PRODUCT_ID_PRO`
    (`trial-pro-…`) com `expires_at` = fim do dia (America/Sao_Paulo) de
    `granted_at` + `CORTESIA_PRO_DIAS` (90).
- Todas as regras da cortesia do F035 continuam valendo:
  - só com `HUBLA_PRODUCT_ID_PRO` começando em `trial-pro-`;
  - redelivery / renovação do PRO mensal **não** renova o relógio (o
    `granted_at` do entitlement PRO ativo é preservado e a cortesia já vigente
    é mantida);
  - reembolso / cancelamento do PRO revoga a cortesia se não restar Elite
    ativo;
  - vencida, `planoDoUsuario` ignora a cortesia e o aluno cai no Free da
    oferta PRO, sem job.
- PRO + upsell Elite na mesma compra: a cortesia já vigente não é renovada
  (90 dias no total, não 180).

## Fora de escopo

- Quem comprou PRO antes do deploy (sem lote, sem replay).
- Verificação F019.1 no login continua concedendo cortesia **só** para Elite
  (`concederCortesiaProSeElite`), para não dar o bônus retroativo a PRO
  antigos que verifiquem a compra agora.
- TMB Mentoria `1AS249898VN` (boleto) continua Free sem cortesia.

## Critérios

- [x] Spec antes do código
- [x] Oferta PRO (oficiais + env) concede acesso **e** `cortesiaPro: true`
- [x] `HUBLA_PRODUCT_ID_CLUB_PRO` idem
- [x] Elite / Black inalterados
- [x] TMB Mentoria inalterada (sem cortesia)
- [ ] Preview: compra PRO de teste → Orion mostra Pro com fim em +90 dias
