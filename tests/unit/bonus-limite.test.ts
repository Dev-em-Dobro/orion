// F052 — bônus de limite por aluno. Só a parte pura.
// Spec: /specs/02-features/F052-bonus-de-limite.md

import { describe, expect, it } from "vitest";
import { bonusVigente, tetoComBonus } from "@/lib/planos/bonus";
import { limiteDaOperacao } from "@/lib/planos/catalogo";

const desafio = {
  operacao: "lead_novo",
  teto: 500,
  inicio: new Date("2026-12-01T00:00:00.000-03:00"),
  fim: new Date("2027-01-31T23:59:59.999-03:00"),
};

const meioDeDezembro = new Date("2026-12-15T12:00:00-03:00");

describe("F052 — bônus de limite", () => {
  it("AC1: Pro sem bônus continua 300", () => {
    expect(tetoComBonus(limiteDaOperacao("pro", "lead_novo"), [], "lead_novo", meioDeDezembro)).toBe(300);
  });

  it("AC2: Pro com bônus vigente vai a 500", () => {
    expect(tetoComBonus(300, [desafio], "lead_novo", meioDeDezembro)).toBe(500);
  });

  it("AC3: fora da janela o bônus é ignorado", () => {
    expect(tetoComBonus(300, [desafio], "lead_novo", new Date("2026-11-30T23:59:00-03:00"))).toBe(300);
    expect(tetoComBonus(300, [desafio], "lead_novo", new Date("2027-01-31T23:59:00-03:00"))).toBe(500);
    expect(tetoComBonus(300, [desafio], "lead_novo", new Date("2027-02-01T00:00:00-03:00"))).toBe(300);
  });

  it("AC4: bônus menor que o plano não reduz", () => {
    expect(tetoComBonus(limiteDaOperacao("agencia", "lead_novo"), [desafio], "lead_novo", meioDeDezembro)).toBe(800);
  });

  it("só vale para a operação do bônus", () => {
    expect(tetoComBonus(100, [desafio], "agente_msg", meioDeDezembro)).toBe(100);
  });

  it("dois bônus vigentes: vale o maior, não a soma", () => {
    const outro = { ...desafio, teto: 450 };
    expect(tetoComBonus(300, [desafio, outro], "lead_novo", meioDeDezembro)).toBe(500);
  });

  it("vigência inclui as pontas", () => {
    expect(bonusVigente(desafio, desafio.inicio)).toBe(true);
    expect(bonusVigente(desafio, desafio.fim)).toBe(true);
  });
});
