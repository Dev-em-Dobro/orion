# F045 — Aviso de Abordagem já enviada no Lead

## Status
Em implementação — 2026-12-02.

## Problema
Alunos marcam uma Abordagem como enviada, voltam ao Lead, geram outra e veem de
novo o botão **Marcar como enviada**. Acham que o Orion "não salvou". Na verdade
cada geração cria uma Abordagem nova, com o próprio botão. Se o aluno marca a
nova sem ter mandado outra mensagem, o envio vira um segundo toque (no Desafio
45 dias do Builders, F044, conta como retorno, não como abordagem nova).

## Comportamento
Na aba **Abordagem** do Lead, acima dos cards de gerar, quando o Lead tem pelo
menos uma Abordagem com `enviado = true`, aparece um aviso:

- **"Você já mandou mensagem para este Lead em {data do primeiro envio}."**
- Se houver mais de um envio: "{N} envios marcados · último em {data}".
- Linha de orientação: "Gerar de novo cria uma mensagem nova. Só marque como
  enviada se mandar essa nova mensagem — ela conta como follow-up."

Datas em `dd/mm` no fuso America/Sao_Paulo. Sem envio marcado, nada aparece
(fluxo atual inalterado). Nenhuma regra de gravação muda: gerar e marcar
enviada continuam como na F005/F006.

## Implementação
- Cálculo puro em `src/lib/abordagem/envios.ts` (`resumoEnvios`): recebe as
  Abordagens do Lead e devolve `null` ou `{ total, primeiro, ultimo }`.
- A página do Lead já carrega as Abordagens; só passa a resumir e exibir.

## Critérios de aceitação
- [ ] Lead sem Abordagem enviada: sem aviso.
- [ ] Um envio: aviso com a data do envio.
- [ ] Vários envios: aviso com a data do primeiro, total e data do último.
- [ ] Abordagens não enviadas não contam.
