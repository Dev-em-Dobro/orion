// F052 — concede (ou revoga) bônus de limite para uma lista de e-mails.
// Spec: /specs/02-features/F052-bonus-de-limite.md
//
// Uso:
//   npx tsx scripts/conceder-bonus-limite.mts --arquivo=lista.txt --dry-run
//   npx tsx scripts/conceder-bonus-limite.mts --arquivo=lista.txt
//   npx tsx scripts/conceder-bonus-limite.mts --arquivo=lista.txt --revogar
//
// A lista é texto livre: qualquer coisa com "@" separada por linha, vírgula,
// ponto e vírgula ou espaço vira e-mail (dá pra colar uma coluna de planilha).
//
// Padrões = Desafio de dez/jan: lead_novo, teto 500, 2026-12-01 → 2027-01-31
// (fim do dia em São Paulo), motivo "desafio-2026-12". Mude por flag:
//   --operacao=lead_novo --teto=500 --inicio=2026-12-01 --fim=2027-01-31
//   --motivo=desafio-2026-12
//
// Rodar de novo com a mesma lista é seguro: upsert por (e-mail, operação, motivo).

import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaClient, type OperacaoMensal } from "@prisma/client";

const OPERACOES = ["lead_novo", "objecoes", "agente_msg", "simulador_msg"];

function arg(nome: string, padrao: string): string {
  const achado = process.argv
    .slice(2)
    .find((a) => a.startsWith(`--${nome}=`))
    ?.slice(nome.length + 3)
    .trim();
  return achado || padrao;
}

function extrairEmails(texto: string): string[] {
  const emails = texto
    .split(/[\s,;]+/)
    .map((t) => t.trim().toLowerCase().replace(/^<|>$/g, ""))
    .filter((t) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t));
  return [...new Set(emails)];
}

const arquivo = arg("arquivo", "");
const revogar = process.argv.includes("--revogar");
const dryRun = process.argv.includes("--dry-run");
const operacao = arg("operacao", "lead_novo");
const teto = Number(arg("teto", "500"));
const inicioIso = arg("inicio", "2026-12-01");
const fimIso = arg("fim", "2027-01-31");
const motivo = arg("motivo", "desafio-2026-12");

if (!arquivo) {
  console.error("Uso: npx tsx scripts/conceder-bonus-limite.mts --arquivo=<lista.txt> [--dry-run] [--revogar]");
  process.exit(1);
}
if (!OPERACOES.includes(operacao)) {
  console.error(`Operação inválida: ${operacao}. Use uma de ${OPERACOES.join(", ")}.`);
  process.exit(1);
}
if (!Number.isInteger(teto) || teto <= 0) {
  console.error(`Teto inválido: ${teto}`);
  process.exit(1);
}

// Início no começo do dia e fim no último instante do dia, em São Paulo (-03:00).
const inicio = new Date(`${inicioIso}T00:00:00.000-03:00`);
const fim = new Date(`${fimIso}T23:59:59.999-03:00`);
if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime()) || fim <= inicio) {
  console.error(`Janela inválida: ${inicioIso} → ${fimIso}`);
  process.exit(1);
}

const emails = extrairEmails(readFileSync(arquivo, "utf8"));
const host = (process.env.DATABASE_URL ?? "").replace(/.*:\/\/[^@]*@([^/?]*).*/, "$1");

console.log(`\nBanco:     ${host || "(DATABASE_URL ausente)"}`);
console.log(`Ação:      ${revogar ? "REVOGAR" : "CONCEDER"}${dryRun ? "  (dry-run — nada será gravado)" : ""}`);
console.log(`Bônus:     ${operacao} até ${teto}, ${inicioIso} → ${fimIso}, motivo "${motivo}"`);
console.log(`E-mails:   ${emails.length}\n`);

if (!host) {
  console.error("DATABASE_URL ausente.");
  process.exit(1);
}
if (emails.length === 0) {
  console.error("Nenhum e-mail encontrado no arquivo.");
  process.exit(1);
}

const prisma = new PrismaClient();

// Só pra informar: quem ainda não tem conta recebe o bônus mesmo assim e ele
// vale quando a conta for criada.
const comConta = await prisma.user.findMany({
  where: {
    OR: [
      { email: { in: emails, mode: "insensitive" } },
      { purchaseEmail: { in: emails, mode: "insensitive" } },
    ],
  },
  select: { email: true, purchaseEmail: true },
});
const achados = new Set(
  comConta.flatMap((u) => [u.email, u.purchaseEmail].filter(Boolean).map((e) => e!.toLowerCase())),
);
const semConta = emails.filter((e) => !achados.has(e));
console.log(`Com conta no Orion: ${emails.length - semConta.length}`);
if (semConta.length > 0) {
  console.log(`Sem conta (bônus fica esperando): ${semConta.length}`);
  for (const e of semConta) console.log(`  - ${e}`);
}

if (dryRun) {
  await prisma.$disconnect();
  process.exit(0);
}

if (revogar) {
  const r = await prisma.bonusLimite.deleteMany({
    where: { email: { in: emails }, operacao: operacao as OperacaoMensal, motivo },
  });
  console.log(`\nRevogados: ${r.count}`);
} else {
  let n = 0;
  for (const email of emails) {
    await prisma.bonusLimite.upsert({
      where: {
        email_operacao_motivo: { email, operacao: operacao as OperacaoMensal, motivo },
      },
      create: { email, operacao: operacao as OperacaoMensal, teto, inicio, fim, motivo },
      update: { teto, inicio, fim },
    });
    n++;
  }
  console.log(`\nConcedidos/atualizados: ${n}`);
}

await prisma.$disconnect();
