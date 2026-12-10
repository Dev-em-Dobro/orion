"use client";

// F034 — board do funil: arrastar OU escolher no seletor.
// Spec: /specs/02-features/F034-funil-kanban.md
//
// Sem biblioteca de kanban (seria lib nova → ADR, e não se justifica): o
// arrastar usa o HTML5 nativo. Como drag & drop nativo não é acessível por
// teclado, o seletor "mover para" não é fallback opcional — é parte da
// entrega, e é por ele que teclado e mobile operam.

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { LeadStatus } from "@prisma/client";
import { corrigirStatus } from "@/actions/leads/corrigirStatus";
import { COLUNAS_FUNIL, statusAoMover } from "@/lib/funil";
import { scoreBadge } from "@/lib/leads/faixa";
import { rotuloCategoria } from "@/lib/nichos/catalogo";

export type CardFunil = {
  id: string;
  nome: string;
  categoria: string;
  score: number;
  /** F025 — score ainda vem da Triagem. Muda o estilo do badge, não o número. */
  scoreEstimado: boolean;
  status: LeadStatus;
  waLink: string | null;
  /** Coluna de origem, vinda do servidor. */
  coluna: string;
};

export type ColunaComTotal = {
  id: string;
  total: number;
  /** `true` quando a coluna tem mais Leads do que os carregados. */
  truncada: boolean;
  /** AC21 — coluna aberta por "ver todos" (teto de 500 em vez de 50). */
  expandida: boolean;
  /** `/funil?expandir=<coluna>` — expande aqui mesmo, sem sair do board. */
  hrefExpandir: string;
  /** `/funil` sem `expandir` — volta ao teto de 50. */
  hrefRecolher: string;
  /** Lista de Leads da coluna, pra quem passa até do teto da expandida. */
  hrefLista: string;
};

export function Board({
  cards,
  colunas,
  destaque = [],
}: {
  cards: CardFunil[];
  colunas: ColunaComTotal[];
  /** Ids recém-mandados pra cá — sobem pro topo da coluna e ganham anel. */
  destaque?: string[];
}) {
  const destacados = new Set(destaque);
  // Otimista: o card muda de coluna na hora e volta se a action falhar.
  const [mudancas, setMudancas] = useState<Record<string, string>>({});
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // AC20 — atalhos: 7 colunas de 256px não cabem na tela, e Ganhos/Perdidos
  // ficavam a um arrasto de barra de distância.
  const colunaRefs = useRef<Record<string, HTMLElement | null>>({});

  function irPara(colunaId: string) {
    colunaRefs.current[colunaId]?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "start",
    });
  }

  function mover(leadId: string, destino: string, origem: string) {
    if (destino === origem) return;
    const status = statusAoMover(destino);
    if (!status) return;

    setErro(null);
    setMudancas((m) => ({ ...m, [leadId]: destino }));

    startTransition(async () => {
      const fd = new FormData();
      fd.set("lead_id", leadId);
      fd.set("status", status);
      const r = await corrigirStatus({ kind: "idle" }, fd);
      if (r.kind === "erro") {
        // Rollback: card nenhum pode ficar preso na coluna errada.
        setMudancas((m) => {
          const proximo = { ...m };
          delete proximo[leadId];
          return proximo;
        });
        setErro(r.mensagem);
      }
    });
  }

  const colunaDe = (card: CardFunil) => mudancas[card.id] ?? card.coluna;

  return (
    <div>
      {erro && <p className="mb-3 text-xs text-red-400">{erro}</p>}

      {/* AC20 — um chip por coluna, com contador: chegar em Ganhos ou Perdidos
          é um clique, não uma rolagem lateral inteira. */}
      <nav
        aria-label="Ir para coluna"
        className="mb-3 flex flex-wrap items-center gap-1.5"
      >
        {COLUNAS_FUNIL.map((def) => {
          const meta = colunas.find((c) => c.id === def.id);
          return (
            <button
              key={def.id}
              type="button"
              onClick={() => irPara(def.id)}
              className="flex items-center gap-1.5 rounded-full border border-border bg-zinc-900/50 px-2.5 py-1 text-xs text-zinc-300 transition-colors hover:border-primary hover:text-zinc-100"
            >
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: def.cor }}
                aria-hidden
              />
              {def.titulo}
              <span className="font-mono text-muted">{meta?.total ?? 0}</span>
            </button>
          );
        })}
      </nav>

      {/* `items-start`: coluna curta não estica até a altura da mais longa. */}
      <div className="flex items-start gap-3 overflow-x-auto pb-4">
        {COLUNAS_FUNIL.map((def) => {
          const meta = colunas.find((c) => c.id === def.id);
          // Destacado vai pro topo: quem acabou de mandar 10 Leads pra cá
          // precisa ver os 10, não caçá-los no meio de uma coluna ordenada por
          // score. `sort` estável mantém a ordem original dentro de cada grupo.
          const daColuna = cards
            .filter((card) => colunaDe(card) === def.id)
            .sort(
              (a, b) =>
                Number(destacados.has(b.id)) - Number(destacados.has(a.id)),
            );

          return (
            <section
              key={def.id}
              ref={(el) => {
                colunaRefs.current[def.id] = el;
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setSobre(def.id);
              }}
              onDragLeave={() => setSobre((s) => (s === def.id ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                setSobre(null);
                // Quem encerra o arrasto é a **coluna**, não o card.
                //
                // `dragend` não dispara quando o elemento de origem sai do DOM
                // durante o drop — e é o que acontece aqui: soltar move o card
                // de coluna, o `<li>` é desmontado da `<ul>` de origem e
                // remontado sob outra `<section>`. Sem isto, `arrastando`
                // ficava com o id preso e o card **novo** nascia com
                // `opacity-50` pra sempre, parecendo carregamento infinito de
                // uma troca de status que já tinha sido salva. Só um reload
                // limpava. (F034, "Card apagado depois de soltar".)
                setArrastando(null);
                const [leadId, origem] = e.dataTransfer
                  .getData("text/plain")
                  .split("|");
                if (leadId && origem) mover(leadId, def.id, origem);
              }}
              // Altura presa à viewport e rolagem por dentro (AC20): com 50
              // cards a coluna passava de 6.000px e a barra horizontal do
              // board ficava lá no fim, fora da tela.
              className={`flex max-h-[calc(100vh-14rem)] w-64 shrink-0 scroll-ml-3 flex-col rounded-xl border p-3 transition-colors ${
                sobre === def.id
                  ? "border-primary bg-primary/5"
                  : "coluna-funil border-border bg-zinc-900/30"
              }`}
            >
              <header className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: def.cor }}
                    aria-hidden
                  />
                  {def.titulo}
                </span>
                <span className="font-mono text-xs text-muted">
                  {meta?.total ?? 0}
                </span>
              </header>

              <ul className="-mr-2 mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-2">
                {daColuna.map((card) => (
                  <li
                    key={card.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        "text/plain",
                        `${card.id}|${def.id}`,
                      );
                      setArrastando(card.id);
                    }}
                    // Continua servindo pro arrasto que **não** termina em
                    // drop: cancelado com `Esc` ou solto fora de qualquer
                    // coluna. Nesses casos o card não sai do DOM, então o
                    // evento chega normalmente.
                    onDragEnd={() => setArrastando(null)}
                    // `relative`: é o que o alvo esticado do link usa como
                    // referência (ver o `after:` no `<Link>` do nome).
                    className={`relative cursor-grab rounded-lg border bg-card p-3 ${
                      destacados.has(card.id)
                        ? "border-primary ring-1 ring-primary"
                        : "border-border"
                    } ${arrastando === card.id ? "opacity-50" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      {/* `?de=funil`: sem isso a seta "voltar" do detalhe
                          largava o aluno em `/leads`, e quem estava operando o
                          kanban perdia o lugar. */}
                      {/* Alvo esticado: o `::after` cobre o card inteiro, então
                          clicar em qualquer ponto abre o Lead. O nome sozinho
                          era 25% da área do card — o aluno acertava mirando no
                          texto e errava mirando no card, que de fora é "às
                          vezes abre, às vezes não".

                          Uma âncora só, com `href` de verdade: nova aba, copiar
                          link e leitor de tela continuam funcionando, que é o
                          que se perderia com `onClick` no `<li>`. Envolver o
                          card em `<a>` seria inválido — ele contém botão e
                          select. */}
                      <Link
                        href={`/leads/${card.id}?de=funil`}
                        className="text-sm font-medium text-zinc-100 hover:text-primary hover:underline after:absolute after:inset-0 after:content-['']"
                      >
                        {card.nome}
                      </Link>
                      <span
                        className={`badge shrink-0 font-mono ${scoreBadge(
                          card.score,
                          card.scoreEstimado,
                        )}`}
                      >
                        {card.score}
                      </span>
                    </div>
                    {/* Categoria em PT. `categoria` guarda o `primaryType` cru
                        do Places ("veterinary_care", "marketing_consultant"), e
                        o card da `/leads` já traduz desde a F032 — o board
                        tinha ficado pra trás mostrando o enum na cara do
                        aluno. */}
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {rotuloCategoria(card.categoria)}
                    </p>

                    {/* `relative z-10`: sobe acima do alvo esticado do card,
                        senão o link do WhatsApp e o select viram área de "abrir
                        o Lead" e param de funcionar. */}
                    <div className="relative z-10 mt-2 flex flex-wrap items-center gap-1">
                      {card.waLink && (
                        <a
                          href={card.waLink}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-ghost"
                        >
                          WhatsApp
                        </a>
                      )}
                      {/* Caminho acessível: teclado e mobile movem por aqui. */}
                      <select
                        aria-label={`Mover ${card.nome} para outra coluna`}
                        value={def.id}
                        onChange={(e) => mover(card.id, e.target.value, def.id)}
                        className="rounded-md border border-border bg-zinc-900/70 px-1.5 py-1 text-xs text-zinc-300"
                      >
                        {COLUNAS_FUNIL.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.titulo}
                          </option>
                        ))}
                      </select>
                    </div>
                  </li>
                ))}
              </ul>

              {/* AC21/AC22 — "ver todos" carrega a coluna aqui mesmo. Era um
                  link pra `/leads`, que tirava o aluno do board — onde ele
                  queria continuar arrastando. `scroll={false}`: a página e a
                  rolagem lateral ficam onde estavam. */}
              {meta && !meta.expandida && meta.truncada && (
                <Link
                  href={meta.hrefExpandir}
                  scroll={false}
                  className="mt-3 block text-center text-xs text-primary hover:underline"
                >
                  ver todos ({meta.total})
                </Link>
              )}
              {meta?.expandida && (
                <div className="mt-3 flex flex-col items-center gap-1 text-xs">
                  {/* Passou até do teto da expandida: a lista é o caminho. */}
                  {meta.truncada && (
                    <Link
                      href={meta.hrefLista}
                      className="text-primary hover:underline"
                    >
                      abrir na lista de Leads ({meta.total})
                    </Link>
                  )}
                  <Link
                    href={meta.hrefRecolher}
                    scroll={false}
                    className="text-muted hover:text-zinc-200 hover:underline"
                  >
                    mostrar menos
                  </Link>
                </div>
              )}
              {daColuna.length === 0 && (
                <p className="mt-3 text-center text-xs text-muted">vazio</p>
              )}
            </section>
          );
        })}
      </div>

      <p className="mt-2 text-xs text-muted">
        Arraste um card ou use o seletor dentro dele. Mover corrige o status —
        Diagnóstico, Dores e Abordagens continuam salvos.
      </p>
    </div>
  );
}
