// F052 — bônus de limite por aluno, por tempo limitado.
// Spec: /specs/02-features/F052-bonus-de-limite.md
//
// O teto efetivo de uma operação é `max(teto do plano, bônus vigentes)`. O
// bônus nunca reduz o limite e não mexe no plano: `planoDoUsuario` continua
// respondendo o mesmo, e nada aqui libera acesso ao app.

import { cache } from "react";
import { prisma } from "@/lib/db";
import { normalizarEmailHubla } from "@/lib/hubla";
import { limiteDaOperacao, type OperacaoMensal, type Plano } from "./catalogo";

export type BonusVigencia = {
  operacao: OperacaoMensal | string;
  teto: number;
  inicio: Date;
  fim: Date;
};

/** Puro: bônus vale de `inicio` a `fim`, inclusive. */
export function bonusVigente(b: BonusVigencia, agora: Date): boolean {
  const t = agora.getTime();
  return b.inicio.getTime() <= t && t <= b.fim.getTime();
}

/** Puro: teto do plano elevado pelo maior bônus vigente daquela operação. */
export function tetoComBonus(
  tetoPlano: number,
  bonus: readonly BonusVigencia[],
  operacao: OperacaoMensal,
  agora: Date,
): number {
  return bonus
    .filter((b) => b.operacao === operacao && bonusVigente(b, agora))
    .reduce((maior, b) => Math.max(maior, b.teto), tetoPlano);
}

/**
 * Bônus do aluno (todas as operações, vigentes ou não — o filtro de data é
 * feito com o `agora` de quem pergunta). Memoizado por request, como o plano.
 */
export const bonusDoUsuario = cache(
  async (userId: string): Promise<BonusVigencia[]> => {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, purchaseEmail: true },
    });
    if (!user) return [];
    const emails = [user.purchaseEmail, user.email]
      .map((e) => (e ? normalizarEmailHubla(e) : null))
      .filter((e): e is string => Boolean(e));
    if (emails.length === 0) return [];
    return prisma.bonusLimite.findMany({
      where: { email: { in: [...new Set(emails)] } },
      select: { operacao: true, teto: true, inicio: true, fim: true },
    });
  },
);

/** Teto efetivo da operação para o aluno: plano + bônus vigente. */
export async function limiteEfetivo(
  userId: string,
  plano: Plano,
  operacao: OperacaoMensal,
  agora: Date = new Date(),
): Promise<number> {
  const bonus = await bonusDoUsuario(userId);
  return tetoComBonus(limiteDaOperacao(plano, operacao), bonus, operacao, agora);
}
