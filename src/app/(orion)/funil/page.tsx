// F034 — funil kanban: operar o funil, não só olhar.
// Spec: /specs/02-features/F034-funil-kanban.md
//
// A F010 (dashboard) continua sendo a leitura analítica — taxas de conversão.
// Aqui é a operação: mover o card corrige o status (F024), o que grava
// `status_em` e alimenta as cobranças da F031.

import type { Metadata } from "next";
import { Prisma, type LeadStatus } from "@prisma/client";
import { Suspense } from "react";
import { prisma } from "@/lib/db";
import { requireTenant } from "@/lib/db/scoped";
import { redirectSeRecursoBloqueado } from "@/lib/planos";
import {
  COLUNA_POR_ID,
  COLUNAS_FUNIL,
  colunaDoStatus,
  STATUS_DO_BOARD,
} from "@/lib/funil";
import { hrefDoEstagio } from "@/lib/leads/filtros";
import { linkWhatsapp } from "@/lib/abordagem/whatsappLink";
import { EmptyState } from "@/components/empty-state";
import { SkeletonPulse } from "@/components/page-skeleton";
import { Board, type CardFunil, type ColunaComTotal } from "./board";

export const metadata: Metadata = { title: "Funil" };

export const dynamic = "force-dynamic";

/** Teto de cards exibidos por coluna (F034 AC7). */
const POR_COLUNA = 50;

/**
 * Teto da coluna expandida por "ver todos" (F034 AC21). Acima disso a coluna
 * ainda oferece a lista de Leads — proteção de desempenho (F028).
 */
const POR_COLUNA_EXPANDIDA = 500;

type LinhaCard = {
  id: string;
  nome: string;
  categoria: string;
  score: number;
  score_estimado: boolean;
  status: LeadStatus;
  telefone: string | null;
  abordagem: string | null;
};

async function Conteudo({
  destaque,
  expandir,
}: {
  destaque: string[];
  /** Id de coluna já validado, ou `null`. */
  expandir: string | null;
}) {
  const { userId, whereUser } = await requireTenant();

  // Duas queries: os contadores (exatos, por groupBy) e os cards (limitados).
  // Assim o número no topo da coluna nunca mente, mesmo quando a lista está
  // truncada.
  //
  // Os cards saem de SQL cru porque o teto de 50 é **por coluna** (AC19). Antes
  // era um `findMany` com `take: 50 × 7` global por score: Prontos, cheia de
  // score alto, comia a cota e Abordados aparecia com 3 cards e "ver todos
  // (60)". `ROW_NUMBER() OVER (PARTITION BY coluna)` corta no banco, e o
  // LATERAL traz a última Abordagem na mesma ida — uma query, não 7.
  const colunaSql = Prisma.sql`CASE ${Prisma.join(
    COLUNAS_FUNIL.map(
      (c) =>
        Prisma.sql`WHEN l.status::text IN (${Prisma.join(c.status)}) THEN ${c.id}`,
    ),
    " ",
  )} END`;

  const [contagens, leads] = await Promise.all([
    prisma.lead.groupBy({
      by: ["status"],
      where: { ...whereUser, status: { in: STATUS_DO_BOARD } },
      _count: { _all: true },
    }),
    prisma.$queryRaw<LinhaCard[]>`
      SELECT r.id, r.nome, r.categoria, r.score, r.score_estimado,
             r.status::text AS status, r.telefone, ult.conteudo AS abordagem
      FROM (
        SELECT l.id, l.nome, l.categoria, l.score, l.score_estimado, l.status,
               l.telefone, l.status_em, ${colunaSql} AS coluna,
               ROW_NUMBER() OVER (
                 PARTITION BY ${colunaSql}
                 ORDER BY l.score DESC, l.status_em ASC
               ) AS rn
        FROM "Lead" l
        WHERE l.user_id = ${userId}
          AND l.status::text IN (${Prisma.join(STATUS_DO_BOARD)})
      ) r
      LEFT JOIN LATERAL (
        SELECT o.conteudo FROM "Outreach" o
        WHERE o.lead_id = r.id
        ORDER BY o.gerado_em DESC
        LIMIT 1
      ) ult ON TRUE
      WHERE r.rn <= ${POR_COLUNA}
         OR (r.coluna = ${expandir ?? ""} AND r.rn <= ${POR_COLUNA_EXPANDIDA})
      ORDER BY r.score DESC, r.status_em ASC
    `,
  ]);

  const totalPorColuna = new Map<string, number>();
  for (const c of contagens) {
    const coluna = colunaDoStatus(c.status);
    if (!coluna) continue;
    totalPorColuna.set(
      coluna.id,
      (totalPorColuna.get(coluna.id) ?? 0) + c._count._all,
    );
  }

  const total = [...totalPorColuna.values()].reduce((s, n) => s + n, 0);
  if (total === 0) {
    return (
      <EmptyState
        titulo="Funil vazio"
        descricao="Assim que um Lead for diagnosticado, ele aparece em Prontos e você move daqui pra frente."
        acao={{ href: "/leads", label: "Buscar Leads" }}
      />
    );
  }

  const porColuna = new Map<string, number>();
  const cards: CardFunil[] = [];

  for (const lead of leads) {
    const coluna = colunaDoStatus(lead.status);
    if (!coluna) continue;
    porColuna.set(coluna.id, (porColuna.get(coluna.id) ?? 0) + 1);

    cards.push({
      id: lead.id,
      nome: lead.nome,
      categoria: lead.categoria,
      scoreEstimado: lead.score_estimado,
      score: lead.score,
      status: lead.status,
      coluna: coluna.id,
      waLink: lead.abordagem
        ? linkWhatsapp(lead.telefone, lead.abordagem)
        : null,
    });
  }

  // A URL do board sem `expandir`, preservando o resto (ex.: `destaque`).
  const hrefFunil = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (destaque.length > 0) p.set("destaque", destaque.join(","));
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    const q = p.toString();
    return q ? `/funil?${q}` : "/funil";
  };

  const colunas: ColunaComTotal[] = COLUNAS_FUNIL.map((c) => {
    const totalColuna = totalPorColuna.get(c.id) ?? 0;
    return {
      id: c.id,
      total: totalColuna,
      truncada: totalColuna > (porColuna.get(c.id) ?? 0),
      expandida: c.id === expandir,
      // AC21 — "ver todos" expande a coluna aqui mesmo, por URL (funciona no
      // modo suporte da F051, que bloqueia Server Action).
      hrefExpandir: hrefFunil({ expandir: c.id }),
      hrefRecolher: hrefFunil({}),
      // Só pra coluna que passa do teto da expandida.
      hrefLista: hrefDoEstagio(c.id),
    };
  });

  return <Board cards={cards} colunas={colunas} destaque={destaque} />;
}

export default async function FunilPage({
  searchParams,
}: {
  searchParams: Promise<{ destaque?: string; expandir?: string }>;
}) {
  // F035 — gate de plano no servidor, **antes** do JSX: dentro de um
  // <Suspense> o redirect chegaria depois do shell, e viraria 200.
  const { userId } = await requireTenant();
  await redirectSeRecursoBloqueado(userId, "kanban");

  // Ids que acabaram de ser mandados pra cá (F034). Só ids, sem consulta: o
  // board já tem os cards e só precisa saber quais subir e destacar.
  const sp = await searchParams;
  const destaque = (sp.destaque ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  // Só id de coluna conhecido vai pro SQL (já parametrizado, mas sem lixo).
  const expandir =
    sp.expandir && COLUNA_POR_ID.has(sp.expandir) ? sp.expandir : null;

  return (
    <main className="mx-auto max-w-[100rem] px-6 py-10">
      <h1 className="text-2xl font-bold tracking-tight">Funil</h1>
      <p className="mt-1 text-sm text-muted">
        Onde cada Lead está na jornada. Mover um card corrige o status — as
        taxas de conversão continuam no Dashboard.
      </p>

      <div className="mt-6">
        <Suspense fallback={<SkeletonPulse className="h-64 w-full" />}>
          <Conteudo destaque={destaque} expandir={expandir} />
        </Suspense>
      </div>
    </main>
  );
}
