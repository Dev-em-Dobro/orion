// F024 — ponto único de mudança de status do Lead.
// Spec: /specs/02-features/F024-estado-do-lead-reversivel.md
//
// Toda transição passa por aqui pra que `status_em` nunca seja esquecido — é
// dele que a Central de Tarefas (F031) tira "parado há quanto tempo". Devolve
// o payload do update em vez de escrever, pra quem chama seguir dono da sua
// transação. Puro: sem Prisma, sem Next.

import type { LeadStatus, Prisma } from "@prisma/client";

export type OpcoesMudancaStatus = {
  /** Só usado quando o destino é `descartado`. */
  motivo?: string | null;
  /**
   * Só usado quando o destino é `descartado`: o status de onde o Lead está
   * saindo, pra restaurar devolver ao mesmo estágio (emenda 2026-12-04).
   */
  anterior?: LeadStatus | null;
  /** Injeção de relógio pros testes. */
  agora?: Date;
};

/**
 * Campos de update para assumir um status novo.
 *
 * `motivo_descarte` e `status_anterior` só sobrevivem em `descartado`:
 * qualquer outro destino os limpa, então restaurar um Lead não deixa para
 * trás o rastro de um descarte que não vale mais.
 */
export function mudarStatus(
  status: LeadStatus,
  { motivo, anterior, agora = new Date() }: OpcoesMudancaStatus = {},
): Prisma.LeadUncheckedUpdateInput {
  const descartando = status === "descartado";
  return {
    status,
    status_em: agora,
    motivo_descarte: descartando ? (motivo?.trim() || null) : null,
    // `descartado` como anterior não serve pra nada (restaurar voltaria pro
    // descarte) — vira null e o restaurar cai na regra de fallback.
    status_anterior:
      descartando && anterior && anterior !== "descartado" ? anterior : null,
  };
}

/**
 * Para onde volta um Lead restaurado.
 *
 * Emenda 2026-12-04: volta pro estágio de onde saiu (`status_anterior`). Sem
 * ele (descartado antes da emenda), quem já tinha score confirmado volta
 * pronto pra abordagem e quem não tinha volta pro começo da esteira.
 */
export function statusAoRestaurar(
  temScoreConfirmado: boolean,
  anterior?: LeadStatus | null,
): LeadStatus {
  if (anterior && anterior !== "descartado") return anterior;
  return temScoreConfirmado ? "priorizado" : "novo";
}
