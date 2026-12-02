// F046 — regras de escrita do Lead escopadas por `userId`.
// Specs: F006 (desfecho, enviada) · F024 (correção, descarte, restauração) ·
// F034 (mandar pro funil) · F046 (MCP do Orion)
//
// Antes estas regras viviam dentro das Server Actions, presas ao
// `requireTenant()` (cookie de sessão). A MCP autentica por token OAuth, não
// por cookie — então a regra desceu pra cá, recebendo o `userId` já resolvido,
// e as duas portas (UI e MCP) chamam a mesma função. Sem Next: nada de
// `revalidatePath` aqui, isso é da action.
//
// Escopo do tenant vai **na consulta**: todo `findFirst` leva `user_id`. Id de
// outro aluno simplesmente não casa e vira `TenantNotFoundError`.

import type { LeadStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { TenantNotFoundError } from "@/lib/db/erros-tenant";
import { podeRegistrarDesfecho } from "@/lib/funil";
import { mudarStatus, statusAoRestaurar } from "./status";

export const DESFECHOS = [
  "respondeu",
  "qualificado",
  "proposta",
  "ganho",
  "perdido",
] as const satisfies readonly LeadStatus[];
export type Desfecho = (typeof DESFECHOS)[number];

export const MOTIVO_DESCARTE_MAX = 140;

async function leadDoUsuario(userId: string, leadId: string) {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, user_id: userId },
  });
  if (!lead) throw new TenantNotFoundError("Lead");
  return lead;
}

export type ResultadoStatus = {
  lead_id: string;
  /** Status final do Lead — o que de fato ficou gravado. */
  status: LeadStatus;
  /** `false` quando a regra recusou a mudança e nada foi escrito. */
  mudou: boolean;
};

/**
 * F006 — registra o desfecho. Nunca regride (`podeRegistrarDesfecho`): pedido
 * que regrediria devolve o status atual com `mudou: false`.
 */
export async function registrarDesfechoDoLead(
  userId: string,
  leadId: string,
  desfecho: Desfecho,
): Promise<ResultadoStatus> {
  const lead = await leadDoUsuario(userId, leadId);
  if (!podeRegistrarDesfecho(lead.status, desfecho)) {
    return { lead_id: lead.id, status: lead.status, mudou: false };
  }
  await prisma.lead.update({
    where: { id: lead.id },
    data: mudarStatus(desfecho),
  });
  return { lead_id: lead.id, status: desfecho, mudou: true };
}

/** F024 — corrige o status, inclusive regredindo. Não apaga nada. */
export async function corrigirStatusDoLead(
  userId: string,
  leadId: string,
  status: LeadStatus,
): Promise<ResultadoStatus> {
  const lead = await leadDoUsuario(userId, leadId);
  await prisma.lead.update({
    where: { id: lead.id },
    data: mudarStatus(status),
  });
  return { lead_id: lead.id, status, mudou: lead.status !== status };
}

/** F024 — descarta um Lead. */
export async function descartarLeadDoUsuario(
  userId: string,
  leadId: string,
  motivo?: string,
): Promise<ResultadoStatus> {
  const lead = await leadDoUsuario(userId, leadId);
  await prisma.lead.update({
    where: { id: lead.id },
    data: mudarStatus("descartado", { motivo }),
  });
  return {
    lead_id: lead.id,
    status: "descartado",
    mudou: lead.status !== "descartado",
  };
}

/**
 * F024 — restaura um Lead descartado. Idempotente: quem não está descartado
 * devolve o estado atual sem escrever.
 */
export async function restaurarLeadDoUsuario(
  userId: string,
  leadId: string,
): Promise<ResultadoStatus> {
  const lead = await leadDoUsuario(userId, leadId);
  if (lead.status !== "descartado") {
    return { lead_id: lead.id, status: lead.status, mudou: false };
  }

  // "Tem score confirmado" hoje = tem Diagnóstico. Quando a F025 entrar,
  // o critério passa a ser `score_estimado = false`.
  const diagnosticos = await prisma.diagnostico.count({
    where: { lead_id: lead.id, user_id: userId },
  });
  const destino = statusAoRestaurar(diagnosticos > 0);

  await prisma.lead.update({
    where: { id: lead.id },
    data: mudarStatus(destino),
  });
  return { lead_id: lead.id, status: destino, mudou: true };
}

/**
 * F034 — manda um Lead em `novo` pro funil (`enriquecido`). Em qualquer outro
 * status não mexe: mudar o estágio de quem já anda no funil apagaria trabalho.
 */
export async function mandarLeadProFunil(
  userId: string,
  leadId: string,
): Promise<ResultadoStatus> {
  const lead = await leadDoUsuario(userId, leadId);
  if (lead.status !== "novo") {
    return { lead_id: lead.id, status: lead.status, mudou: false };
  }
  await prisma.lead.update({
    where: { id: lead.id },
    data: mudarStatus("enriquecido"),
  });
  return { lead_id: lead.id, status: "enriquecido", mudou: true };
}

export type ResultadoEnvio = {
  abordagem_id: string;
  lead_id: string;
  /** Status final do Lead. */
  status: LeadStatus;
  /** O Lead andou pra `contatado` nesta chamada. */
  promoveu: boolean;
};

/**
 * F006 — marca a Abordagem como enviada e, se o Lead ainda estava antes do
 * contato (`priorizado`/`enriquecido`), move pra `contatado`.
 */
export async function marcarAbordagemEnviada(
  userId: string,
  abordagemId: string,
): Promise<ResultadoEnvio> {
  const abordagem = await prisma.abordagem.findFirst({
    where: { id: abordagemId, user_id: userId },
    include: { lead: true },
  });
  if (!abordagem) throw new TenantNotFoundError("Abordagem");

  const promove =
    abordagem.lead.status === "priorizado" ||
    abordagem.lead.status === "enriquecido";

  await prisma.$transaction([
    prisma.abordagem.update({
      where: { id: abordagem.id },
      data: { enviado: true, enviado_em: new Date() },
    }),
    ...(promove
      ? [
          prisma.lead.update({
            where: { id: abordagem.lead_id },
            data: mudarStatus("contatado"),
          }),
        ]
      : []),
  ]);

  return {
    abordagem_id: abordagem.id,
    lead_id: abordagem.lead_id,
    status: promove ? "contatado" : abordagem.lead.status,
    promoveu: promove,
  };
}
