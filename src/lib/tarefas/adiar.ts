// F031 — registro de adiamento/dispensa de uma cobrança, escopado por userId.
// Spec: /specs/02-features/F031-central-de-tarefas.md · F046 (MCP do Orion)
//
// A Tarefa não é persistida; o adiamento é. Ele guarda o `marco` do fato que
// originou a cobrança — se o marco mudar (nova Abordagem, status novo), a
// cobrança volta sozinha. Usado pela Server Action e pela MCP.

import type { TipoTarefa } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ADIAR_MS } from "./regras";

export const TIPOS_TAREFA = [
  "CONFIRMAR_RESPOSTA",
  "MANDAR_FOLLOWUP",
  "ENVIAR_ABORDAGEM",
  "AVANCAR_RESPONDEU",
  "COBRAR_PROPOSTA",
  "APROFUNDAR_FILA",
] as const satisfies readonly TipoTarefa[];

export type ChaveTarefa = {
  tipo: TipoTarefa;
  lead_id: string | null;
  marco: Date;
};

export async function registrarAdiamento(
  userId: string,
  { tipo, lead_id, marco }: ChaveTarefa,
  dados: { adiada_ate?: Date; dispensada_em?: Date },
): Promise<void> {
  // `upsert` não serve: no Postgres, NULLs são distintos num índice único,
  // então a tarefa agregada (lead_id null) nunca casaria.
  const existente = await prisma.tarefaAdiamento.findFirst({
    where: { user_id: userId, lead_id, tipo },
    select: { id: true },
  });

  const valores = {
    marco,
    adiada_ate: dados.adiada_ate ?? null,
    dispensada_em: dados.dispensada_em ?? null,
  };

  if (existente) {
    await prisma.tarefaAdiamento.update({
      where: { id: existente.id },
      data: valores,
    });
  } else {
    await prisma.tarefaAdiamento.create({
      data: { user_id: userId, lead_id, tipo, ...valores },
    });
  }
}

/** Adia a cobrança por `ADIAR_MS` (1 dia). Devolve até quando. */
export async function adiarTarefaDoUsuario(
  userId: string,
  chave: ChaveTarefa,
  agora = new Date(),
): Promise<Date> {
  const ate = new Date(agora.getTime() + ADIAR_MS);
  await registrarAdiamento(userId, chave, { adiada_ate: ate });
  return ate;
}
