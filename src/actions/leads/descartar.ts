"use server";

// F024 — descartar e restaurar Lead.
// Spec: /specs/02-features/F024-estado-do-lead-reversivel.md

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  mensagemEscopo,
  requireLeadOwned,
  requireTenant,
} from "@/lib/db/scoped";
import type { LeadStatus } from "@prisma/client";
import { mudarStatus, statusAoRestaurar } from "@/lib/leads/status";

const MOTIVO_MAX = 140;

const schemaDescartar = z.object({
  lead_id: z.string().cuid("lead_id inválido"),
  motivo: z
    .string()
    .trim()
    .max(MOTIVO_MAX, `Motivo muito longo (máx. ${MOTIVO_MAX})`)
    .optional(),
});

const schemaRestaurar = z.object({
  lead_id: z.string().cuid("lead_id inválido"),
});

export type DescarteState =
  | { kind: "idle" }
  | { kind: "ok"; status: string }
  | { kind: "erro"; mensagem: string };

function revalidar() {
  revalidatePath("/leads");
  revalidatePath("/funil");
  revalidatePath("/");
}

export async function descartarLead(
  _prev: DescarteState,
  formData: FormData,
): Promise<DescarteState> {
  const motivoBruto = formData.get("motivo");
  const parsed = schemaDescartar.safeParse({
    lead_id: formData.get("lead_id"),
    motivo: typeof motivoBruto === "string" ? motivoBruto : undefined,
  });
  if (!parsed.success) {
    return {
      kind: "erro",
      mensagem: parsed.error.issues[0]?.message ?? "Input inválido",
    };
  }

  try {
    const { lead } = await requireLeadOwned(parsed.data.lead_id);

    if (lead.status === "descartado") {
      // Descartar de novo apagaria o `status_anterior` guardado no primeiro
      // descarte — e com ele o caminho de volta.
      return { kind: "ok", status: "descartado" };
    }

    await prisma.lead.update({
      where: { id: lead.id },
      data: mudarStatus("descartado", {
        motivo: parsed.data.motivo,
        anterior: lead.status,
      }),
    });

    revalidar();
    return { kind: "ok", status: "descartado" };
  } catch (e) {
    const escopo = mensagemEscopo(e);
    if (escopo) return { kind: "erro", mensagem: escopo };
    throw e;
  }
}

const schemaLote = z.object({
  // Vem como CSV de ids no FormData (a seleção da grade da F032).
  lead_ids: z
    .string()
    .transform((s) => s.split(",").map((v) => v.trim()).filter(Boolean))
    .pipe(
      z
        .array(z.string().cuid())
        .min(1, "Selecione ao menos um Lead")
        .max(200, "Selecione no máximo 200 por vez"),
    ),
});

export type DescarteLoteState =
  | { kind: "idle" }
  | { kind: "ok"; descartados: number }
  | { kind: "erro"; mensagem: string };

/**
 * F032 (AC6) — descarte dos Leads selecionados na grade. `updateMany` escopado
 * por `user_id`: ids de outro tenant simplesmente não casam, então o retorno
 * pode ser menor que o pedido — é isso que a UI informa.
 *
 * F024 (emenda 2026-12-04) — cada Lead guarda em `status_anterior` o estágio
 * de onde saiu. O Prisma não copia coluna pra coluna num `updateMany`, então
 * agrupamos por status atual (no máximo um grupo por estágio) e cada grupo
 * leva o seu. O `status` no WHERE garante que ninguém mudou no meio do
 * caminho, e já descartados ficam de fora (não sobrescreve o anterior deles).
 */
export async function descartarEmLote(
  _prev: DescarteLoteState,
  formData: FormData,
): Promise<DescarteLoteState> {
  const parsed = schemaLote.safeParse({ lead_ids: formData.get("lead_ids") });
  if (!parsed.success) {
    return {
      kind: "erro",
      mensagem: parsed.error.issues[0]?.message ?? "Seleção inválida",
    };
  }

  try {
    const { whereUser } = await requireTenant();

    const atuais = await prisma.lead.findMany({
      where: {
        ...whereUser,
        id: { in: parsed.data.lead_ids },
        status: { not: "descartado" },
      },
      select: { id: true, status: true },
    });

    const porStatus = new Map<LeadStatus, string[]>();
    for (const l of atuais) {
      porStatus.set(l.status, [...(porStatus.get(l.status) ?? []), l.id]);
    }

    const agora = new Date();
    const resultados = await prisma.$transaction(
      [...porStatus].map(([status, ids]) =>
        prisma.lead.updateMany({
          where: { ...whereUser, id: { in: ids }, status },
          data: mudarStatus("descartado", { anterior: status, agora }),
        }),
      ),
    );
    const count = resultados.reduce((total, r) => total + r.count, 0);

    revalidar();
    return { kind: "ok", descartados: count };
  } catch (e) {
    const escopo = mensagemEscopo(e);
    if (escopo) return { kind: "erro", mensagem: escopo };
    throw e;
  }
}

export async function restaurarLead(
  _prev: DescarteState,
  formData: FormData,
): Promise<DescarteState> {
  const parsed = schemaRestaurar.safeParse({
    lead_id: formData.get("lead_id"),
  });
  if (!parsed.success) {
    return { kind: "erro", mensagem: "lead_id inválido" };
  }

  try {
    const { lead, userId } = await requireLeadOwned(parsed.data.lead_id);

    if (lead.status !== "descartado") {
      // Idempotente: restaurar quem não está descartado não é erro nem no-op
      // silencioso — devolve o estado atual.
      return { kind: "ok", status: lead.status };
    }

    // Emenda 2026-12-04: volta pro estágio de onde saiu. O fallback ("tem
    // score confirmado" = tem Diagnóstico) só vale pra descartes antigos,
    // sem `status_anterior`.
    const diagnosticos = lead.status_anterior
      ? 0
      : await prisma.diagnostico.count({
          where: { lead_id: lead.id, user_id: userId },
        });
    const destino = statusAoRestaurar(diagnosticos > 0, lead.status_anterior);

    await prisma.lead.update({
      where: { id: lead.id },
      data: mudarStatus(destino),
    });

    revalidar();
    return { kind: "ok", status: destino };
  } catch (e) {
    const escopo = mensagemEscopo(e);
    if (escopo) return { kind: "erro", mensagem: escopo };
    throw e;
  }
}

export type RestauroLoteState =
  | { kind: "idle" }
  | { kind: "ok"; restaurados: number }
  | { kind: "erro"; mensagem: string };

/**
 * F024 (emenda 2026-12-04, AC16) — restaurar os Leads selecionados na visão
 * de Descartados. Mesma regra do individual: cada um volta pro seu
 * `status_anterior`; sem ele, `priorizado` com Diagnóstico ou `novo` sem.
 * Agrupado por destino, escopado por `user_id` e só alcança `descartado`.
 */
export async function restaurarEmLote(
  _prev: RestauroLoteState,
  formData: FormData,
): Promise<RestauroLoteState> {
  const parsed = schemaLote.safeParse({ lead_ids: formData.get("lead_ids") });
  if (!parsed.success) {
    return {
      kind: "erro",
      mensagem: parsed.error.issues[0]?.message ?? "Seleção inválida",
    };
  }

  try {
    const { whereUser } = await requireTenant();

    const descartados = await prisma.lead.findMany({
      where: {
        ...whereUser,
        id: { in: parsed.data.lead_ids },
        status: "descartado",
      },
      select: {
        id: true,
        status_anterior: true,
        _count: { select: { diagnosticos: true } },
      },
    });

    const porDestino = new Map<LeadStatus, string[]>();
    for (const l of descartados) {
      const destino = statusAoRestaurar(
        l._count.diagnosticos > 0,
        l.status_anterior,
      );
      porDestino.set(destino, [...(porDestino.get(destino) ?? []), l.id]);
    }

    const agora = new Date();
    const resultados = await prisma.$transaction(
      [...porDestino].map(([destino, ids]) =>
        prisma.lead.updateMany({
          where: { ...whereUser, id: { in: ids }, status: "descartado" },
          data: mudarStatus(destino, { agora }),
        }),
      ),
    );
    const restaurados = resultados.reduce((total, r) => total + r.count, 0);

    revalidar();
    return { kind: "ok", restaurados };
  } catch (e) {
    const escopo = mensagemEscopo(e);
    if (escopo) return { kind: "erro", mensagem: escopo };
    throw e;
  }
}
