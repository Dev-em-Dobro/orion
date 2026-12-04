"use client";

// F032 — grade de cards + seleção em massa.
// Spec: /specs/02-features/F032-interface-do-orion.md

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import {
  descartarEmLote,
  type DescarteLoteState,
} from "@/actions/leads/descartar";
import { exportarLeadsCsv } from "@/actions/leads/exportarCsv";
import { PLANOS_NA_UI } from "@/lib/planos/exibicao";
import { IconeCadeado } from "@/components/icones";
import { ROTULO_ESTAGIO, STATUS_DO_BOARD } from "@/lib/funil";
import { RestaurarSelecionadosButton } from "./descarte-buttons";
import { LeadCard, type LeadCardProps } from "./lead-card";
import { MandarProFunilButton } from "./mandar-pro-funil-button";

const initial: DescarteLoteState = { kind: "idle" };

export function LeadsGrid({
  leads,
  comSelecao = true,
  podeExportar = false,
  destaque = false,
  visaoDescartados = false,
}: {
  leads: LeadCardProps[];
  /** F025 — a Fila do dia mostra os mesmos cards sem ação em massa. */
  comSelecao?: boolean;
  /** F035 — vem do servidor. Sem o recurso, o botão fica visível com cadeado:
   *  ver é o que dá vontade de assinar; sumir não vende nada. */
  podeExportar?: boolean;
  /** Preenche **todos** os cards no verde da marca — usado pela Fila do dia. */
  destaque?: boolean;
  /** F024 (emenda 2026-12-04) — visão de Descartados: a seleção restaura em
   *  vez de mandar pro funil ou descartar de novo. */
  visaoDescartados?: boolean;
}) {
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [state, action, pending] = useActionState(descartarEmLote, initial);
  const [erroCsv, setErroCsv] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [avisoRestauro, setAvisoRestauro] = useState<string | null>(null);

  // O CSV é montado no servidor (F035 AC9): aqui só disparamos o download.
  async function exportar(ids: string[]) {
    setErroCsv(null);
    const r = await exportarLeadsCsv(ids);
    if (r.kind !== "ok") {
      setErroCsv(r.kind === "erro" ? r.mensagem : "Falha ao exportar");
      return;
    }
    const url = URL.createObjectURL(
      new Blob([r.csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "leads-orion.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const idsSelecionados = useMemo(
    () => leads.filter((l) => selecionados.has(l.id)),
    [leads, selecionados],
  );

  // F024 (AC18) — quem já anda no funil sai do kanban ao descartar. Avisar
  // antes do confirmar é o que teria evitado o incidente de 2026-12-04.
  const noFunil = idsSelecionados.filter((l) =>
    STATUS_DO_BOARD.includes(l.status),
  );
  const estagiosNoFunil = [
    ...new Set(noFunil.map((l) => ROTULO_ESTAGIO[l.status])),
  ].join(", ");

  const todosMarcados =
    leads.length > 0 && idsSelecionados.length === leads.length;

  function alternar(id: string, marcado: boolean) {
    setSelecionados((atual) => {
      const proximo = new Set(atual);
      if (marcado) proximo.add(id);
      else proximo.delete(id);
      return proximo;
    });
  }

  function alternarTodos() {
    setSelecionados(todosMarcados ? new Set() : new Set(leads.map((l) => l.id)));
  }

  return (
    // `@container` mora aqui, não na página: o grid tem que medir a largura da
    // **própria grade**. A Fila do dia usa este componente dentro de um card do
    // Dashboard, e sem o container aqui as queries não achavam ancestral e ela
    // caía pra uma coluna só.
    <div className="@container">
      {comSelecao && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        {/* `py-2 -my-2`: sobe o alvo de toque de 16px (o tamanho da caixa) pra
            ~36px sem mudar o layout. O rótulo inteiro é clicável. */}
        <label className="-my-2 inline-flex cursor-pointer items-center gap-2 py-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={todosMarcados}
            onChange={alternarTodos}
            className="check-orion"
          />
          Selecionar todos (desta página)
        </label>

        {idsSelecionados.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">
              {idsSelecionados.length} selecionado(s)
            </span>
            {/* Ação positiva primeiro: a seleção em massa só sabia descartar e
                exportar, então escolher 10 Leads bons obrigava a abrir um por
                um pra mandar cada um pro funil. */}
            {visaoDescartados ? (
              <RestaurarSelecionadosButton
                leadIds={idsSelecionados.map((l) => l.id)}
                onRestaurado={(n) => {
                  setSelecionados(new Set());
                  setAvisoRestauro(`${n} Lead(s) restaurado(s).`);
                }}
              />
            ) : (
              <MandarProFunilButton
                leadIds={idsSelecionados.map((l) => l.id)}
                rotulo={`Mandar pro Funil (${idsSelecionados.length})`}
                variante="ghost"
              />
            )}
            {podeExportar ? (
              <button
                type="button"
                onClick={() => void exportar(idsSelecionados.map((l) => l.id))}
                className="btn-ghost"
              >
                Exportar CSV
              </button>
            ) : PLANOS_NA_UI ? (
              <Link href="/planos?recurso=exportar_csv" className="btn-ghost gap-1.5">
                <IconeCadeado />
                Exportar CSV
              </Link>
            ) : (
              // Caminho morto hoje (o CSV está aberto em todo plano). Com a
              // pausa de 2026-08-17 o cadeado não tem pra onde levar, então
              // vira botão desabilitado em vez de link pra 404.
              <button
                type="button"
                disabled
                title="Indisponível no momento"
                className="btn-ghost gap-1.5 cursor-not-allowed opacity-60"
              >
                <IconeCadeado />
                Exportar CSV
              </button>
            )}
            {/* Dois tempos em vez de `confirm()`: o diálogo do sistema é
                inestilizável, some no fundo escuro e bloqueia a aba inteira. O
                descarte individual (`descarte-buttons.tsx`) já resolvia assim
                — aqui era o único lugar que ainda chamava o nativo. */}
            {visaoDescartados ? null : !confirmando ? (
              <button
                type="button"
                onClick={() => setConfirmando(true)}
                className="btn-ghost"
              >
                Descartar selecionados
              </button>
            ) : (
              <form
                action={action}
                onSubmit={() => {
                  setConfirmando(false);
                  setSelecionados(new Set());
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="hidden"
                  name="lead_ids"
                  value={idsSelecionados.map((l) => l.id).join(",")}
                />
                <span className="text-xs text-muted">
                  Descartar {idsSelecionados.length}? Dá pra restaurar depois.
                </span>
                {noFunil.length > 0 && (
                  <span className="w-full text-xs text-amber-300">
                    {noFunil.length} deles já estão no funil ({estagiosNoFunil})
                    e vão sair do kanban. Restaurar devolve ao mesmo estágio.
                  </span>
                )}
                <button type="submit" disabled={pending} className="btn-ghost">
                  {pending ? "Descartando…" : "Confirmar"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmando(false)}
                  className="btn-ghost"
                >
                  Cancelar
                </button>
              </form>
            )}
          </div>
        )}
      </div>
      )}

      {/* `role="status"` + `aria-live`: o resultado do descarte e do CSV chega
          depois da ação, e sem isto leitor de tela não anuncia nada — a pessoa
          fica sem saber se funcionou. */}
      <div role="status" aria-live="polite">
        {state.kind === "erro" && (
          <p className="mb-3 text-xs text-red-400">{state.mensagem}</p>
        )}
        {erroCsv && <p className="mb-3 text-xs text-red-400">{erroCsv}</p>}
        {avisoRestauro && (
          <p className="mb-3 text-xs text-muted">{avisoRestauro}</p>
        )}
        {state.kind === "ok" && (
          <p className="mb-3 text-xs text-muted">
            {state.descartados} Lead(s) descartado(s).
          </p>
        )}
      </div>

      {/* F032 — breakpoint do **container**, não da viewport: `xl:grid-cols-3`
          media a janela e ignorava os 240px de sidebar, então a 1280px o grid
          montava 3 colunas numa área de 1040px. */}
      <div className="grid gap-3 @2xl:grid-cols-2 @4xl:grid-cols-3 @7xl:grid-cols-4">
        {leads.map((lead) => (
          <LeadCard
            key={lead.id}
            lead={lead}
            destaque={destaque}
            selecionado={selecionados.has(lead.id)}
            onSelecionar={comSelecao ? alternar : undefined}
          />
        ))}
      </div>
    </div>
  );
}
