// F019 — IDs Hubla que concedem acesso Orion.
// Elite (produto Club sem oferta PRO, ou oferta Elite) abre a porta e,
// no trial-pro-*, ganha cortesia Pro.
// Oferta PRO (`HUBLA_OFFER_ID_PRO`) abre a porta no plano Free e, desde a
// F046 (2026-12-08), também ganha a cortesia Pro de 90 dias.
// `HUBLA_PRODUCT_ID_PRO` no Orion é o plano Pro da F035 — não entra aqui.

/** Slugs oficiais = `offers[].id` no webhook (pay.hub.la/…). */
export const HUBLA_OFFER_IDS_PRO_OFICIAIS = [
  "XaY8QNfZlOO1XBgjzMfY",
  "drj7n2oUUYP5CBvzu7b7",
  // PRO do funil /v-class: cópia do à vista, só muda o pós-compra (página de upsell do funil).
  "iuuGi4K9xp2DMDMs7aZZ",
] as const;
export const HUBLA_OFFER_IDS_ELITE_OFICIAIS = [
  "v1SsMcVXNip7Mn5A2pNH",
  // Elite público de /planos da comunidade (R$ 1.497); v1Ss ficou só no upsell do funil.
  "KzZcctWwE1XeNKfb2rWe",
  "SFykfBk80jkM1sAVJKxV",
  "1mGgy9MVD11CJdnsLEov",
  "cXqc4mz6YZFE4GKjGFUz",
] as const;
/** F042 — Black Infinita 2026: cortesia Pro de 1 ano (Club = vitalício). */
export const HUBLA_OFFER_IDS_BLACK_INFINITA_OFICIAIS = [
  "YKPMuMwSBhPBb7UUuDlX",
  "NZKc6aZXwbD4ihw9vvPN",
  "6njIGlJgossHQysj6WA7",
  "WzHaleRp5TWfaCiCyR2u",
  "aOdZtdHjFnnoeWaVPNHy",
  "aKMxLQaZtYwZO8NCHf74",
] as const;
/** Produto Hubla "DevQuest 2.0 - Black Friday" que hospeda as ofertas Black. */
export const HUBLA_PRODUCT_ID_BLACK_FRIDAY = "hXQcK8O5fZGvRK4RVMxJ";

function collectIds(raws: Array<string | undefined | readonly string[]>): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const raw of raws) {
    const parts: readonly string[] =
      raw == null ? [] : typeof raw === "string" ? raw.split(",") : raw;
    for (const part of parts) {
      const id = part.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

/** Product.ids aceitos no webhook (não inclui offer ids). */
export function idsProdutoAcessoHubla(): string[] {
  return collectIds([
    process.env.HUBLA_PRODUCT_ID,
    process.env.HUBLA_PRODUCT_ID_ELITE,
    process.env.HUBLA_PRODUCT_ID_CLUB_PRO,
    HUBLA_PRODUCT_ID_BLACK_FRIDAY,
    process.env.HUBLA_PRODUCT_ID_BLACK_FRIDAY,
    // Hubla BF: event.product.id às vezes é o offer slug.
    ...HUBLA_OFFER_IDS_BLACK_INFINITA_OFICIAIS,
    process.env.HUBLA_OFFER_ID_BLACK_INFINITA,
  ]);
}

/** Ofertas PRO no produto Club — acesso Free + cortesia Pro 90 dias (F046). */
export function idsOfertaProHubla(): string[] {
  return collectIds([...HUBLA_OFFER_IDS_PRO_OFICIAIS, process.env.HUBLA_OFFER_ID_PRO]);
}

/** Ofertas Elite no produto Club (público + alunos + Europa + Black Infinita). */
export function idsOfertaEliteHubla(): string[] {
  return collectIds([
    ...HUBLA_OFFER_IDS_ELITE_OFICIAIS,
    ...HUBLA_OFFER_IDS_BLACK_INFINITA_OFICIAIS,
    process.env.HUBLA_OFFER_ID_ELITE,
    process.env.HUBLA_OFFER_ID_BLACK_INFINITA,
  ]);
}

/** Ofertas que recebem a duração especial de 1 ano no Orion. */
export function idsOfertaBlackInfinitaHubla(): string[] {
  return collectIds([
    ...HUBLA_OFFER_IDS_BLACK_INFINITA_OFICIAIS,
    process.env.HUBLA_OFFER_ID_BLACK_INFINITA,
  ]);
}

/** Produto PRO separado — só se a Hubla criar um. */
export function idsProdutoClubProAcessoHubla(): string[] {
  return collectIds([process.env.HUBLA_PRODUCT_ID_CLUB_PRO]);
}

/**
 * Chaves gravadas em HublaEntitlement que contam como Elite (cortesia).
 * Offer PRO fica de fora de propósito: PRO e Elite compartilham product.id.
 * F046: o PRO ganha cortesia só no webhook; esta lista segue Elite-only para
 * a verificação F019.1 não dar o bônus retroativo a PRO antigos.
 */
export function idsProdutoEliteAcessoHubla(): string[] {
  return collectIds([
    process.env.HUBLA_PRODUCT_ID,
    process.env.HUBLA_PRODUCT_ID_ELITE,
    HUBLA_PRODUCT_ID_BLACK_FRIDAY,
    process.env.HUBLA_PRODUCT_ID_BLACK_FRIDAY,
    ...HUBLA_OFFER_IDS_ELITE_OFICIAIS,
    ...HUBLA_OFFER_IDS_BLACK_INFINITA_OFICIAIS,
    process.env.HUBLA_OFFER_ID_ELITE,
    process.env.HUBLA_OFFER_ID_BLACK_INFINITA,
  ]);
}

/** Chaves de entitlement que abrem a porta (produto + ofertas). */
export function idsChaveAcessoHubla(): string[] {
  return collectIds([
    ...idsProdutoAcessoHubla(),
    ...idsOfertaProHubla(),
    ...idsOfertaEliteHubla(),
  ]);
}
