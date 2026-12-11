import { describe, expect, it, vi, afterEach } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    hublaWebhookDelivery: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    hublaEntitlement: {
      upsert: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

import { interpretarEventoHubla } from "@/lib/hubla/interpretar";
import { idsOfertaBlackInfinitaHubla, idsOfertaEliteHubla, idsOfertaProHubla } from "@/lib/hubla/produtos";
import { normalizarEmailHubla } from "@/lib/hubla/normalizar";
import { processarWebhookHubla } from "@/lib/hubla/repositorio";
import { concederCortesiaPro } from "@/lib/planos/cortesia-pro";

describe("hubla interpretar", () => {
  it("member_added concede acesso", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: "prod-1" },
          user: { email: "Aluno@Email.com", id: "u1" },
          subscription: { id: "sub-1", status: "active" },
        },
      },
      "prod-1",
    );
    expect(acao).toEqual({
      acao: "conceder",
      email: "aluno@email.com",
      productId: "prod-1",
      chaveEntitlement: "prod-1",
      cortesiaPro: false,
      hublaUserId: "u1",
      subscriptionId: "sub-1",
    });
  });

  it("member_removed revoga", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_removed",
        event: {
          product: { id: "prod-1" },
          user: { email: "a@b.com" },
        },
      },
      null,
    );
    expect(acao).toEqual({
      acao: "revogar",
      email: "a@b.com",
      productId: "prod-1",
      chavesEntitlement: ["prod-1"],
    });
  });

  it("ignora produto fora do filtro", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: "outro" },
          user: { email: "a@b.com" },
          subscription: { status: "active" },
        },
      },
      "prod-esperado",
    );
    expect(acao.acao).toBe("ignorar");
  });

  it("concede Elite quando a allowlist tem legado e Elite", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: "elite-novo" },
          user: { email: "a@b.com" },
          subscription: { status: "active" },
        },
      },
      ["VL3e0iDO3A32SyjJWr9S", "elite-novo"],
    );
    expect(acao.acao).toBe("conceder");
    expect(acao.acao === "conceder" && acao.productId).toBe("elite-novo");
  });

  it("ignora produto fora da allowlist", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: "pro-club-297" },
          user: { email: "a@b.com" },
          subscription: { status: "active" },
        },
      },
      ["VL3e0iDO3A32SyjJWr9S", "elite-novo"],
    );
    expect(acao.acao).toBe("ignorar");
  });

  it("concede PRO Club quando HUBLA_PRODUCT_ID_CLUB_PRO está na allowlist", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: "pro-club-297" },
          user: { email: "a@b.com" },
          subscription: { status: "active" },
        },
      },
      ["VL3e0iDO3A32SyjJWr9S", "elite-novo", "pro-club-297"],
    );
    expect(acao.acao).toBe("conceder");
    expect(acao.acao === "conceder" && acao.productId).toBe("pro-club-297");
  });

  it("sandbox Builders Club (payload real Hubla)", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        version: "2.0.0",
        event: {
          product: {
            id: "VL3e0iDO3A32SyjJWr9S",
            name: "Builders Club",
          },
          products: [
            {
              id: "VL3e0iDO3A32SyjJWr9S",
              name: "Builders Club",
            },
          ],
          subscription: {
            id: "01cc18cb-5297-41a4-8410-9058c7113aab-tester",
            type: "one_time",
            status: "active",
            payer: {
              email: "test-payer-email@example.com",
            },
          },
          user: {
            id: "RE4gy1p6uehKiXh4Ul4Jk-tester",
            email: "test-payer-email@example.com",
          },
        },
      },
      "VL3e0iDO3A32SyjJWr9S",
    );
    expect(acao).toEqual({
      acao: "conceder",
      email: "test-payer-email@example.com",
      productId: "VL3e0iDO3A32SyjJWr9S",
      chaveEntitlement: "VL3e0iDO3A32SyjJWr9S",
      cortesiaPro: false,
      hublaUserId: "RE4gy1p6uehKiXh4Ul4Jk-tester",
      subscriptionId: "01cc18cb-5297-41a4-8410-9058c7113aab-tester",
    });
  });

  const produtoClub = "VL3e0iDO3A32SyjJWr9S";
  const ofertaProCopia = "6p9QTyJDVj2oAIzHx74E";
  const ofertaProOficial = "XaY8QNfZlOO1XBgjzMfY";
  const ofertaElite = "v1SsMcVXNip7Mn5A2pNH";
  const filtroClub = {
    productIds: [produtoClub],
    offerIdsPro: [ofertaProCopia, ofertaProOficial],
    offerIdsElite: [ofertaElite],
    eliteProductIds: [produtoClub],
  };

  it("F046 — mesmo produto Club: oferta PRO concede acesso + cortesia Pro", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        version: "2.0.0",
        event: {
          product: { id: produtoClub, name: "Builders Club" },
          products: [
            {
              id: produtoClub,
              name: "Builders Club",
              offers: [
                {
                  id: ofertaProCopia,
                  name: "Comunidade Builders Club - Pro (Cópia)",
                },
              ],
            },
          ],
          subscription: {
            id: "09159973-5636-41c3-9b0a-8e2942652006",
            status: "active",
            payer: { email: "ferramentasdevemdobro@gmail.com" },
          },
          user: {
            id: "fJJmO8Anf2YtAjyawehB2xzNsDv2",
            email: "ferramentasdevemdobro@gmail.com",
          },
        },
      },
      filtroClub,
    );
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.chaveEntitlement).toBe(ofertaProCopia);
    expect(acao.cortesiaPro).toBe(true);
    expect(acao.cortesiaProAnual).toBeUndefined();
    expect(acao.email).toBe("ferramentasdevemdobro@gmail.com");
  });

  it("mesmo produto Club: oferta Elite concede cortesia", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: produtoClub },
          products: [
            {
              id: produtoClub,
              offers: [{ id: ofertaElite }],
            },
          ],
          user: { email: "a@b.com" },
          subscription: { status: "active" },
        },
      },
      filtroClub,
    );
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.chaveEntitlement).toBe(produtoClub);
    expect(acao.cortesiaPro).toBe(true);
  });

  it("F046 — oferta PRO oficial (id = checkout slug) concede cortesia Pro 90d", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: produtoClub },
          products: [
            {
              id: produtoClub,
              offers: [{ id: ofertaProOficial, name: "Comunidade Builders Club - Pro" }],
            },
          ],
          user: { email: "jaquevaz@outlook.com.br" },
          subscription: { status: "active" },
        },
      },
      filtroClub,
    );
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.chaveEntitlement).toBe(ofertaProOficial);
    expect(acao.cortesiaPro).toBe(true);
    expect(acao.cortesiaProAnual).toBeUndefined();
  });

  it("F046 — produto PRO separado (HUBLA_PRODUCT_ID_CLUB_PRO) ganha cortesia", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: "pro-club-297" },
          user: { email: "a@b.com" },
          subscription: { status: "active" },
        },
      },
      { ...filtroClub, productIds: [produtoClub, "pro-club-297"], clubProProductIds: ["pro-club-297"] },
    );
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.chaveEntitlement).toBe("pro-club-297");
    expect(acao.cortesiaPro).toBe(true);
  });

  it("oferta PRO ausente na env mas presente no payload não vira Elite", () => {
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: produtoClub },
          products: [
            {
              id: produtoClub,
              offers: [{ id: ofertaProOficial }],
            },
          ],
          user: { email: "a@b.com" },
          subscription: { status: "active" },
        },
      },
      {
        productIds: [produtoClub],
        offerIdsPro: [ofertaProCopia],
        offerIdsElite: [ofertaElite],
        eliteProductIds: [produtoClub],
      },
    );
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.chaveEntitlement).toBe(ofertaProOficial);
    expect(acao.cortesiaPro).toBe(false);
  });

  it("F042 — Black Infinita concede cortesia Pro (como Elite)", () => {
    const ofertaBlack = "YKPMuMwSBhPBb7UUuDlX";
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: produtoClub },
          products: [
            {
              id: produtoClub,
              offers: [{ id: ofertaBlack }],
            },
          ],
          user: { email: "black@example.com" },
          subscription: { status: "active" },
        },
      },
      {
        productIds: [produtoClub],
        offerIdsPro: [ofertaProCopia, ofertaProOficial],
        offerIdsElite: [ofertaElite, ofertaBlack],
        eliteProductIds: [produtoClub],
      },
    );
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.chaveEntitlement).toBe(produtoClub);
    expect(acao.cortesiaPro).toBe(true);
  });

  const catalogBf = "hXQcK8O5fZGvRK4RVMxJ";
  const filtroBlack = {
    productIds: [produtoClub, catalogBf],
    offerIdsPro: [ofertaProCopia, ofertaProOficial],
    offerIdsElite: idsOfertaEliteHubla(),
    offerIdsBlack: idsOfertaBlackInfinitaHubla(),
    eliteProductIds: [produtoClub, catalogBf],
  };

  it("F042 — produto Black sem offers também recebe 1 ano", () => {
    const acao = interpretarEventoHubla({
      type: "customer.member_added",
      event: {
        product: { id: catalogBf },
        user: { email: "black@example.com" },
        subscription: { status: "active" },
      },
    }, filtroBlack);
    expect(acao.acao === "conceder" && acao.cortesiaProAnual).toBe(true);
  });

  it.each([
    ["WzHaleRp5TWfaCiCyR2u", "não alunos parcelamento interno"],
    ["aOdZtdHjFnnoeWaVPNHy", "alunos parcelamento interno"],
    ["aKMxLQaZtYwZO8NCHf74", "alunos 2025 parcelamento interno"],
  ])("F042 — oferta nova %s (%s) concede acesso e trial anual", (oferta) => {
    const acao = interpretarEventoHubla({
      type: "customer.member_added",
      event: {
        product: { id: oferta, name: "DevQuest 2.0 - Black Friday" },
        products: [{
          id: catalogBf,
          offers: [{ id: oferta }],
        }],
        user: { email: "comprador@example.com" },
        subscription: { status: "active" },
      },
    }, filtroBlack);
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.productId).toBe(catalogBf);
    expect(acao.chaveEntitlement).toBe(catalogBf);
    expect(acao.cortesiaProAnual).toBe(true);
  });

  it("F042 — payload BF: product.id = offer não alunos → cortesia", () => {
    const oferta = "6njIGlJgossHQysj6WA7";
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: oferta, name: "DevQuest 2.0 - Black Friday" },
          products: [
            {
              id: catalogBf,
              offers: [{ id: oferta }],
            },
          ],
          user: { email: "naoaluno@example.com" },
          subscription: { status: "active" },
        },
      },
      filtroBlack,
    );
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.productId).toBe(catalogBf);
    expect(acao.cortesiaPro).toBe(true);
    expect(acao.cortesiaProAnual).toBe(true);
  });

  it("F042 — payload BF: product.id = offer Black alunos → cortesia", () => {
    const oferta = "NZKc6aZXwbD4ihw9vvPN";
    const acao = interpretarEventoHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: oferta, name: "DevQuest 2.0 - Black Friday" },
          products: [
            {
              id: catalogBf,
              offers: [{ id: oferta }],
            },
          ],
          user: { email: "aluno@example.com" },
          subscription: { status: "active" },
        },
      },
      filtroBlack,
    );
    expect(acao.acao).toBe("conceder");
    if (acao.acao !== "conceder") return;
    expect(acao.productId).toBe(catalogBf);
    expect(acao.cortesiaPro).toBe(true);
    expect(acao.cortesiaProAnual).toBe(true);
  });
});

describe("hubla processarWebhookHubla", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("persiste entitlement em member_added", async () => {
    prismaMock.hublaWebhookDelivery.findUnique.mockResolvedValue(null);
    prismaMock.hublaEntitlement.upsert.mockResolvedValue({});
    prismaMock.hublaEntitlement.findFirst.mockResolvedValue({ id: "elite-1" });
    prismaMock.hublaEntitlement.findUnique.mockResolvedValue(null);

    const res = await processarWebhookHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: "p1" },
          user: { email: "x@y.com" },
          subscription: { status: "active" },
        },
      },
      { eventType: "customer.member_added", idempotencyKey: "idem-1" },
    );

    expect(res.ignorado).toBe(false);
    expect(prismaMock.hublaEntitlement.upsert).toHaveBeenCalled();
    expect(prismaMock.hublaWebhookDelivery.create).toHaveBeenCalledWith({
      data: {
        idempotency_key: "idem-1",
        event_type: "customer.member_added",
      },
    });
  });

  it("pula idempotency duplicada", async () => {
    prismaMock.hublaWebhookDelivery.findUnique.mockResolvedValue({
      idempotency_key: "idem-1",
    });

    const res = await processarWebhookHubla(
      { type: "customer.member_added" },
      { eventType: "customer.member_added", idempotencyKey: "idem-1" },
    );

    expect(res.ignorado).toBe(true);
    expect(prismaMock.hublaEntitlement.upsert).not.toHaveBeenCalled();
  });

  it("AC28 — Elite no modo trial-pro grava cortesia sem renovar se já vigente", async () => {
    const prev = process.env.HUBLA_PRODUCT_ID_PRO;
    process.env.HUBLA_PRODUCT_ID_PRO = "trial-pro-2026-11";
    prismaMock.hublaWebhookDelivery.findUnique.mockResolvedValue(null);
    prismaMock.hublaEntitlement.upsert.mockResolvedValue({});
    prismaMock.hublaEntitlement.findFirst.mockResolvedValue({ id: "elite-1" });
    prismaMock.hublaEntitlement.findUnique.mockResolvedValue({
      product_id: "trial-pro-2026-11",
      status: "ativo",
      expires_at: new Date("2026-12-01T23:59:59.999-03:00"),
    });

    await processarWebhookHubla(
      {
        type: "customer.member_added",
        event: {
          product: { id: "p1" },
          user: { email: "x@y.com" },
          subscription: { status: "active" },
        },
      },
      { eventType: "customer.member_added", idempotencyKey: "idem-cortesia" },
    );

    const productIds = prismaMock.hublaEntitlement.upsert.mock.calls.map(
      (c) => c[0].where.email_product_id.product_id,
    );
    expect(productIds).toContain("p1");
    expect(productIds).not.toContain("trial-pro-2026-11");
    if (prev === undefined) delete process.env.HUBLA_PRODUCT_ID_PRO;
    else process.env.HUBLA_PRODUCT_ID_PRO = prev;
  });
});

describe("F042 — prazo Black no Orion", () => {
  afterEach(() => {
    vi.clearAllMocks();
    delete process.env.HUBLA_PRODUCT_ID_PRO;
  });

  it("estende trial vigente de 90 dias até 1 ano, sem renovar em redelivery", async () => {
    process.env.HUBLA_PRODUCT_ID_PRO = "trial-pro-2026-11";
    const entrada = new Date("2026-10-29T12:00:00-03:00");
    const fimAnual = new Date("2027-10-29T23:59:59.999-03:00");
    prismaMock.hublaEntitlement.findUnique.mockResolvedValueOnce({
      status: "ativo", product_id: "trial-pro-2026-11",
      expires_at: new Date("2027-01-27T23:59:59.999-03:00"),
    });
    expect(await concederCortesiaPro("aluno@example.com", entrada, true)).toBe("criado");
    expect(prismaMock.hublaEntitlement.update).toHaveBeenCalledWith({
      where: { email_product_id: { email: "aluno@example.com", product_id: "trial-pro-2026-11" } },
      data: { expires_at: fimAnual },
    });
    prismaMock.hublaEntitlement.findUnique.mockResolvedValueOnce({
      status: "ativo", product_id: "trial-pro-2026-11", expires_at: fimAnual,
    });
    expect(await concederCortesiaPro("aluno@example.com", entrada, true)).toBe("ja_ativo");
    expect(prismaMock.hublaEntitlement.update).toHaveBeenCalledTimes(1);
  });
});

describe("idsOfertaProHubla", () => {
  it("inclui PRO à vista, PRO Mensal e o PRO do funil /v-class sem env", () => {
    const prev = process.env.HUBLA_OFFER_ID_PRO;
    delete process.env.HUBLA_OFFER_ID_PRO;
    expect(idsOfertaProHubla()).toEqual(
      expect.arrayContaining([
        "XaY8QNfZlOO1XBgjzMfY",
        "drj7n2oUUYP5CBvzu7b7",
        "iuuGi4K9xp2DMDMs7aZZ",
      ]),
    );
    expect(idsOfertaProHubla()).not.toContain("1mGgy9MVD11CJdnsLEov");
    if (prev === undefined) delete process.env.HUBLA_OFFER_ID_PRO;
    else process.env.HUBLA_OFFER_ID_PRO = prev;
  });
});

describe("idsOfertaEliteHubla", () => {
  it("inclui checkout público, Elite-alunos e ambas Elite Europa sem env", () => {
    const prev = process.env.HUBLA_OFFER_ID_ELITE;
    delete process.env.HUBLA_OFFER_ID_ELITE;
    expect(idsOfertaEliteHubla()).toEqual(
      expect.arrayContaining([
        "v1SsMcVXNip7Mn5A2pNH",
        "KzZcctWwE1XeNKfb2rWe",
        "SFykfBk80jkM1sAVJKxV",
        "1mGgy9MVD11CJdnsLEov",
        "cXqc4mz6YZFE4GKjGFUz",
      ]),
    );
    if (prev === undefined) delete process.env.HUBLA_OFFER_ID_ELITE;
    else process.env.HUBLA_OFFER_ID_ELITE = prev;
  });

  it("F042 — inclui ofertas Black Infinita (cortesia Pro 90d)", () => {
    const prevElite = process.env.HUBLA_OFFER_ID_ELITE;
    const prevBlack = process.env.HUBLA_OFFER_ID_BLACK_INFINITA;
    delete process.env.HUBLA_OFFER_ID_ELITE;
    delete process.env.HUBLA_OFFER_ID_BLACK_INFINITA;
    expect(idsOfertaEliteHubla()).toEqual(
      expect.arrayContaining([
        "YKPMuMwSBhPBb7UUuDlX",
        "NZKc6aZXwbD4ihw9vvPN",
        "6njIGlJgossHQysj6WA7",
      ]),
    );
    if (prevElite === undefined) delete process.env.HUBLA_OFFER_ID_ELITE;
    else process.env.HUBLA_OFFER_ID_ELITE = prevElite;
    if (prevBlack === undefined) delete process.env.HUBLA_OFFER_ID_BLACK_INFINITA;
    else process.env.HUBLA_OFFER_ID_BLACK_INFINITA = prevBlack;
  });
});

describe("normalizarEmailHubla", () => {
  it("lowercase e trim", () => {
    expect(normalizarEmailHubla("  Foo@Bar.COM ")).toBe("foo@bar.com");
  });
});
