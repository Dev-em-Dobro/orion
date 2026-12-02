// F045 — aviso de Abordagem já enviada no Lead.
// Spec: /specs/02-features/F045-abordagem-ja-enviada.md

type Envio = { enviado: boolean; enviado_em: Date | null };

/** `null` quando nenhuma Abordagem do Lead foi marcada como enviada. */
export function resumoEnvios(abordagens: Envio[]) {
  const datas = abordagens
    .filter((a) => a.enviado && a.enviado_em)
    .map((a) => a.enviado_em as Date)
    .sort((a, b) => a.getTime() - b.getTime());
  if (!datas.length) return null;
  return { total: datas.length, primeiro: datas[0]!, ultimo: datas[datas.length - 1]! };
}
