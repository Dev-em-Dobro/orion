import { describe, expect, it } from "vitest";
import { resumoEnvios } from "@/lib/abordagem/envios";

// F045 — Spec: /specs/02-features/F045-abordagem-ja-enviada.md
const d = (iso: string) => new Date(iso);

describe("resumoEnvios", () => {
  it("sem envio marcado não mostra aviso", () => {
    expect(resumoEnvios([])).toBeNull();
    expect(resumoEnvios([{ enviado: false, enviado_em: null }])).toBeNull();
  });

  it("um envio: primeiro e último iguais", () => {
    const r = resumoEnvios([
      { enviado: true, enviado_em: d("2026-12-02T13:00:00Z") },
      { enviado: false, enviado_em: null },
    ]);
    expect(r).toEqual({ total: 1, primeiro: d("2026-12-02T13:00:00Z"), ultimo: d("2026-12-02T13:00:00Z") });
  });

  it("vários envios fora de ordem", () => {
    const r = resumoEnvios([
      { enviado: true, enviado_em: d("2026-12-05T10:00:00Z") },
      { enviado: true, enviado_em: d("2026-12-01T10:00:00Z") },
      { enviado: true, enviado_em: d("2026-12-03T10:00:00Z") },
    ]);
    expect(r?.total).toBe(3);
    expect(r?.primeiro).toEqual(d("2026-12-01T10:00:00Z"));
    expect(r?.ultimo).toEqual(d("2026-12-05T10:00:00Z"));
  });
});
