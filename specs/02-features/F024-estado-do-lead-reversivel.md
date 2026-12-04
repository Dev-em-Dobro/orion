# F024 — Estado do Lead reversível (descartar, restaurar, corrigir)

## Status
Implementada — 2026-08-10 · parte do [revamp do fluxo](../10-revamp-do-fluxo.md) (Fase A)

## Objetivo
Tornar o `status` do Lead **reversível e explícito**. Hoje toda transição é de
mão única: priorizar não tem volta, marcar como enviada não tem desfazer, e um
Lead que o aluno decidiu não trabalhar continua ocupando a lista pra sempre.

Três capacidades:
1. **Descartar** um Lead — sai da fila, das contagens do funil e das cobranças,
   mas continua no banco (e não volta na próxima coleta como novidade).
2. **Restaurar** um Lead descartado.
3. **Corrigir o status** manualmente, inclusive **regredindo** (marquei
   `contatado` sem querer; o Lead na verdade nunca foi abordado).

Sem a F024 o aluno paga caro por qualquer clique errado, e a Fila do dia
([F025](F025-fila-do-dia.md)) não teria como tirar um Lead da frente.

## Conceitos

### Novo status: `descartado`
Estado terminal **lateral** — como `perdido`, pode vir de qualquer estágio, mas
significa coisa diferente:

| Status | Significado |
|--------|-------------|
| `perdido` | Foi abordado e **não fechou** (recusou, sumiu). É resultado de venda. |
| `descartado` | **Nunca vale a pena abordar** (fora do perfil, fechou, é franquia grande, aluno não quer). Não é resultado de venda — é limpeza de base. |

`descartado` **não entra** nas taxas de conversão do funil
([F010](F010-dashboard-funil.md)): um Lead descartado nunca esteve na disputa.

### Motivo do descarte
Campo opcional `Lead.motivo_descarte` (texto curto, ≤ 140 chars) — serve pro
aluno lembrar por quê ("já tem site ótimo", "é rede nacional") e alimenta o
Agente Orion ([F029](F029-agente-orion.md)) quando ele explicar a base.

### Correção de status (regressão permitida)
A regra atual (`podeRegistrarDesfecho` em `src/lib/funil.ts`) impede regressão —
por bom motivo: **desfecho** não deve regredir sozinho. A F024 não muda essa
regra; adiciona uma porta separada e explícita, a **correção**:

- Ação distinta (`corrigirStatus`), com UI distinta (select "Corrigir status"
  dentro do detalhe do Lead, não na linha da lista).
- Aceita **qualquer** destino, inclusive anterior ao atual.
- Exige confirmação quando regride ("Isso volta o Lead pra `priorizado`. Os
  registros de Abordagem continuam.").
- **Nunca apaga** Diagnóstico, Dor ou Abordagem — só muda o estado do funil.

### Efeito no `status_em`
Toda mudança de status (por qualquer caminho) grava `Lead.status_em = now()`.
É o campo que a Central de Tarefas ([F031](F031-central-de-tarefas.md)) usa pra
saber há quanto tempo algo está parado. Sem ele, "parado há 3 dias" seria
adivinhação sobre `updated_at`.

## Modelo de dados
```prisma
enum LeadStatus {
  novo
  enriquecido
  priorizado
  contatado
  respondeu
  qualificado
  proposta
  ganho
  perdido
  descartado   // F024
}

model Lead {
  // ...
  status_em       DateTime @default(now())  // F024/F031 — quando o status atual foi assumido
  motivo_descarte String?                   // F024 — opcional, ≤ 140 chars
  status_anterior LeadStatus?               // F024 (emenda 2026-12-04) — de onde saiu ao descartar
}
```
Migração: `status_em` faz backfill com `updated_at` (melhor aproximação
disponível); Leads existentes ficam com `motivo_descarte = null`.

## UI

### Na lista `/leads` e na Fila do dia
- Botão **Descartar** (ícone) em cada linha → modal curto com motivo opcional.
- Filtro da lista ganha a opção **Descartados** (default: escondidos).
- Contador de descartados no rodapé do filtro: "12 descartados · ver".

### Na visão de descartados
- Botão **Restaurar** em cada linha → volta pro status anterior ao descarte
  quando ele existir; senão vai pra `priorizado` se tem score confirmado, ou
  `novo` se não tem.
- Ação em lote **Excluir descartados** — apaga de vez (Lead + Diagnósticos +
  Dores + Abordagens em cascata), com confirmação digitando a quantidade.
  É a única exclusão destrutiva da feature, e só alcança descartados.

### No detalhe `/leads/[id]`
- **Descartar / Restaurar** continuam no rodapé (fora das abas).
- **Corrigir status** **não** aparece mais no detalhe — o estágio do Lead
  muda só no funil kanban ([F034](F034-funil-kanban.md)). A action
  `corrigirStatus` permanece (o board chama ela); a UI de select no
  detalhe saiu.

## Emenda 2026-08-20 — estágio só no funil

O detalhe do Lead tinha um segundo lugar pra mudar status (select +
"Corrigir status"), em paralelo ao kanban. Dois caminhos pra a mesma
coisa geravam dúvida e layout torto no rodapé. A partir desta emenda, o
**funil** é a superfície de estágio; o detalhe só descarta/restaura.

### Critérios da emenda
- [ ] **AC12** — `/leads/[id]` não mostra o bloco "Corrigir status".
- [ ] **AC13** — Mover card no `/funil` continua corrigindo o status
      (regressão inclusa), com Diagnósticos/Dores/Abordagens intactos.

## Emenda 2026-12-04 — restaurar devolve o Lead ao estágio em que ele estava

**Incidente.** Um aluno selecionou Leads na aba Leads e usou "Descartar
selecionados" — a seleção incluía Leads que já andavam no funil (Contatado,
Respondeu). O descarte gravava `status = descartado` por cima e **não guardava
de onde o Lead saiu**; restaurar mandava todos para `priorizado`/`novo`, e
`novo` nem aparece no kanban. O funil dele sumiu e restaurar não trazia de
volta. A recuperação foi manual, lendo um branch do Neon no ponto anterior ao
descarte.

Pior: na visão de **Descartados** os cards ainda mostravam **"Mandar pro
Funil"**. A action só promove `novo` (ignora descartado em silêncio) e mesmo
assim redirecionava para `/funil` — a tela carregava "como se tivesse
restaurado" e o Lead continuava descartado. O único Restaurar de verdade
estava escondido no rodapé do detalhe, um por um, contrariando a seção "Na
visão de descartados" desta spec.

### O que muda
1. **`Lead.status_anterior`** (`LeadStatus?`, nullable). Descartar grava ali o
   status de onde o Lead saiu; qualquer outra transição o limpa (o
   `mudarStatus` cuida, igual ao `motivo_descarte`). Não é histórico — é só o
   suficiente pra desfazer o descarte. Leads descartados antes da emenda ficam
   com `null` e restauram pela regra antiga.
2. **Restaurar** devolve a `status_anterior` quando existe; senão,
   `priorizado` se tem Diagnóstico, `novo` se não tem (regra antiga, agora
   fallback). Isso substitui o AC3.
3. **Visão de Descartados**: cada card troca "Mandar pro Funil" por
   **Restaurar**, e a seleção em massa oferece **Restaurar selecionados**
   (sem "Mandar pro Funil" nem "Descartar selecionados", que ali não fazem
   sentido). Exportar CSV continua.
4. **"Mandar pro Funil" não finge mais.** Se nenhum dos Leads pedidos fica no
   board (todos descartados, por exemplo), a action devolve erro explicando
   em vez de redirecionar pra um funil onde eles não estão.
5. **Descartar em lote avisa** quando a seleção inclui Leads que já estão no
   funil: "N deles já estão no funil e vão sair do kanban — restaurar devolve
   ao mesmo estágio."
6. Descartar quem já está descartado não sobrescreve `status_anterior`
   (o lote ignora os já descartados).

### Critérios da emenda
- [ ] **AC14** — Descartar (individual ou em lote) um Lead em `contatado` e
      restaurá-lo devolve `contatado`; o card reaparece na mesma coluna do
      funil. Diagnósticos/Dores/Abordagens intactos.
- [ ] **AC15** — Lead descartado sem `status_anterior` (anterior à emenda)
      restaura pela regra antiga (`priorizado` com Diagnóstico, `novo` sem).
- [ ] **AC16** — Na visão de Descartados, card e seleção em massa mostram
      Restaurar; "Mandar pro Funil" e "Descartar selecionados" não aparecem.
      Restaurar em lote é escopado por `user_id` (F015) e limitado a 200.
- [ ] **AC17** — "Mandar pro Funil" com Leads que não ficam no board devolve
      erro visível e não navega.
- [ ] **AC18** — O descarte em lote mostra, antes de confirmar, quantos dos
      selecionados já estão no funil.

## Fluxo

### `descartarLead({ lead_id, motivo? })`
1. Zod (`lead_id` cuid, `motivo` ≤ 140). Escopo por `user_id`
   (`requireLeadOwned`).
2. Grava `status = descartado`, `status_em = now()` e
   `status_anterior = <status atual>` (emenda 2026-12-04).
3. `revalidatePath('/leads')`.

### `restaurarLead({ lead_id })`
1. Zod + escopo.
2. `status = status_anterior ?? (tem Diagnóstico ? 'priorizado' : 'novo')`,
   `motivo_descarte = null`, `status_anterior = null`, `status_em = now()`.
   `restaurarEmLote({ lead_ids })` faz o mesmo para até 200 Leads.
3. `revalidatePath('/leads')`.

### `corrigirStatus({ lead_id, status })`
1. Zod (`status` ∈ `LeadStatus`) + escopo.
2. `update` direto (sem a trava de `podeRegistrarDesfecho`), `status_em = now()`.
3. `revalidatePath('/leads')` e `/leads/[id]`.

### `excluirDescartados()`
1. Escopo por `user_id`. `deleteMany({ user_id, status: 'descartado' })`
   (cascata cuida dos filhos).
2. Retorna quantos foram excluídos. `revalidatePath('/leads')`.

## Emenda 2026-08-14 — descartar sai da tela, e a confirmação para de mentir

**Descartar do detalhe deixava o aluno na tela do Lead que ele acabou de
descartar.** A tela sai do fluxo mas continua aberta, e a volta é por conta
dele. Agora o descarte devolve para a tela de origem (`lib/leads/origem.ts`),
que é a mesma que a seta "voltar" usa.

**"Excluir descartados" recusava a confirmação certa.** O campo tinha como
`placeholder` **o próprio número a digitar** — cinza dentro do campo, lê como
valor já preenchido. Quem clicava direto no botão mandava vazio, e
`z.coerce.number()` transforma `""` em **0**, que é inteiro não-negativo válido:
passava na validação, não batia com a contagem e caía em *"você tem N
descartados — confirme com esse número"*, com N igual ao que parecia estar ali.
A mensagem descrevia o estado certo e a causa errada.

Agora o campo é `required`, o placeholder não é mais a resposta, e vazio tem
mensagem própria ("Digite a quantidade para confirmar"). A confirmação por
número **continua** — é a única ação da feature sem volta.

### Critérios de aceitação da emenda
- [ ] **AC10** — Descartar a partir do detalhe leva de volta à tela de origem
      (lista ou funil), com o Lead já fora dela.
- [ ] **AC11** — Enviar a confirmação de exclusão em branco diz que falta
      digitar o número, e nunca é interpretado como zero.

> **Consequência aceita (2026-08-16): excluir tira a proteção do dedupe.**
>
> A coleta deduplica por linha existente — `createMany({ skipDuplicates: true })`
> sobre o unique `(user_id, place_id)` — e só cobra cota do que virou Lead
> ([F035](F035-planos-e-limites.md) AC15). Enquanto um Lead descartado **existe**,
> rebuscar o mesmo nicho o traz de volta e ele é ignorado de graça.
>
> Excluído de vez, o `place_id` some do banco: numa rebusca o mesmo
> estabelecimento entra como **novo** e **consome cota de novo**. No Free, com 40
> Leads/mês, limpar 20 descartados e rebuscar o mesmo nicho custa metade do mês
> seguinte.
>
> **Fica assim, deliberadamente.** A alternativa era uma lápide de `place_id`
> excluído (tabela de ignorados que o dedupe também consultasse), e ela paga uma
> migração e um segundo lugar de verdade sobre "o que este aluno já viu" para
> resolver um caso que só acontece com quem exclui **e** rebusca o mesmo nicho.
> Quem escolhe apagar assume o custo de reencontrar.
>
> Registrado aqui porque não é dedutível pela UI e ninguém vai reencontrar
> sozinho: sem esta nota, o próximo a topar com isso abre como bug de cota.

## Critérios de aceitação
- [ ] **AC1** — Descartar um Lead o remove da lista padrão, da Fila do dia
      (F025) e da Central de Tarefas (F031), sem apagar nada do banco.
- [ ] **AC2** — Lead `descartado` **não** aparece nas contagens nem nas taxas de
      conversão do dashboard (F010).
- [ ] **AC3** — ~~Restaurar devolve o Lead à lista: `priorizado` se ele já tinha
      score confirmado, `novo` caso contrário.~~ Substituído pelo AC14/AC15
      (emenda 2026-12-04).
- [ ] **AC4** — Corrigir status (via funil / action) aceita regressão
      (ex.: `contatado` → `priorizado`) e mantém Diagnósticos, Dores e
      Abordagens intactos.
- [ ] **AC5** — Toda mudança de status (descartar, restaurar, corrigir,
      desfecho da F006, promoção automática da F025) grava `status_em`.
- [ ] **AC6** — Uma nova coleta que reencontre um `place_id` descartado **não**
      recria nem "ressuscita" o Lead (o `skipDuplicates` já cobre; o AC garante
      que continua valendo pro estado descartado).
- [ ] **AC7** — "Excluir descartados" só apaga Leads `descartado` do usuário
      logado, exige confirmação e nunca alcança outro tenant (F015).
- [ ] **AC8** — Inputs inválidos ou Lead de outro usuário → `{ erro }`, sem
      efeito colateral.

## Decisões de implementação
- `src/actions/leads/descartar.ts`, `restaurar.ts`, `corrigirStatus.ts`,
  `excluirDescartados.ts` — finas, no padrão das existentes.
- `src/lib/funil.ts`: `descartado` entra em `ESTAGIOS_FUNIL` mas **fora** de
  `FUNIL_VENDA` e de `ESTAGIOS_EM_ABERTO`; `RANK` recebe o mesmo valor terminal
  de `ganho`/`perdido`.
- Um helper único `mudarStatus(tx, lead_id, status)` que sempre escreve
  `status_em` — todas as actions passam por ele (evita esquecer o campo).
- Sem lib nova → **sem ADR**.

## Fora do escopo (F024)
- **Histórico de mudanças de status** (event log). `status_em` guarda só a
  última transição. Histórico completo é pré-requisito das métricas temporais
  que a [visão](../00-product-vision.md) já lista como fora de escopo.
- Descarte em lote por filtro ("descartar todos os de score < 30") — avaliar
  depois da Fila do dia (F025) em uso.
- Desfazer (undo) genérico de qualquer ação.

## Custo estimado
Zero API externa. **$0/mês.**
