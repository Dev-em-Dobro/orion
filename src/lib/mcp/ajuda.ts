// F046 — `buscar_ajuda`: busca por palavra-chave nos materiais do Builders Club.
// Spec: /specs/02-features/F046-mcp-do-orion.md
//
// Sem embeddings nem RAG (fora do escopo, como na F029): os `.md` de
// `content/entregaveis/` somam ~90 KB, cabem em memória e uma pontuação por
// termo resolve "como precifico", "script de follow-up", "erro na chave do
// Google". Cada arquivo é quebrado em seções pelos títulos `#`/`##`/`###` e a
// busca devolve as seções, não o arquivo inteiro.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { ENTREGAVEIS_MENU } from "@/lib/entregaveis/catalogo";
import { sanitizarTextoEntregavel } from "@/lib/entregaveis/servir";

const ROOT = path.join(process.cwd(), "content", "entregaveis");

/** Teto de trechos devolvidos e de caracteres por trecho. */
export const MAX_TRECHOS = 3;
export const MAX_CHARS_TRECHO = 1800;

export type Secao = {
  material: string;
  slug: string;
  arquivo: string;
  titulo: string;
  texto: string;
};

export type Trecho = {
  material: string;
  secao: string;
  arquivo: string;
  /** Tela do app onde o material completo está. */
  link: string;
  texto: string;
};

const STOPWORDS = new Set(
  (
    "a o as os um uma uns umas de do da dos das em no na nos nas por pra pro para " +
    "com sem que como qual quais quando onde porque e ou se eu me meu minha voce " +
    "ele ela isso esse essa este esta ser ter tem fazer faco faz sobre mais muito " +
    "orion"
  ).split(" "),
);

export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/**
 * Radical grosseiro: palavra longa perde as 3 últimas letras (mínimo 6), pra
 * "precificar", "precifico" e "precificação" casarem. Sem lib de stemming —
 * pros materiais que temos, isso basta.
 */
export function radical(t: string): string {
  return t.length > 6 ? t.slice(0, Math.max(6, t.length - 3)) : t;
}

export function termos(pergunta: string): string[] {
  const vistos = new Set<string>();
  for (const t of normalizar(pergunta).split(/[^a-z0-9]+/)) {
    if (t.length >= 3 && !STOPWORDS.has(t)) vistos.add(radical(t));
  }
  return [...vistos];
}

/** Quebra um markdown em seções pelos títulos. Puro. */
export function secoesDoMarkdown(
  md: string,
  base: Omit<Secao, "titulo" | "texto">,
): Secao[] {
  const secoes: Secao[] = [];
  let titulo = base.material;
  let linhas: string[] = [];

  const fechar = () => {
    const texto = linhas.join("\n").trim();
    if (texto) secoes.push({ ...base, titulo, texto });
  };

  for (const linha of md.split("\n")) {
    const m = /^#{1,3}\s+(.+)$/.exec(linha);
    if (m) {
      fechar();
      titulo = m[1]!.trim();
      linhas = [];
    } else {
      linhas.push(linha);
    }
  }
  fechar();
  return secoes;
}

/**
 * Peso de cada termo pela raridade (IDF): "site" aparece em quase todo
 * material e quase não discrimina; "precif" aparece em poucos e decide.
 */
export function pesosDosTermos(secoes: Secao[], ts: string[]): Map<string, number> {
  const n = secoes.length || 1;
  const pesos = new Map<string, number>();
  for (const t of ts) {
    const df = secoes.filter((s) =>
      normalizar(`${s.material} ${s.titulo} ${s.texto}`).includes(t),
    ).length;
    pesos.set(t, Math.log(1 + n / (1 + df)));
  }
  return pesos;
}

/**
 * Pontua uma seção: ocorrências no título (da seção ou do material) valem 3,
 * no texto valem 1 (até 5), tudo multiplicado pela raridade do termo; cada
 * termo distinto encontrado soma um bônus — pergunta com 3 termos prefere a
 * seção que tem os 3 à que repete um só dez vezes.
 */
export function pontuar(
  secao: Secao,
  ts: string[],
  pesos: Map<string, number> = new Map(),
): number {
  const titulo = normalizar(`${secao.material} ${secao.titulo}`);
  const texto = normalizar(secao.texto);
  let pontos = 0;
  for (const t of ts) {
    const peso = pesos.get(t) ?? 1;
    const noTitulo = titulo.split(t).length - 1;
    const noTexto = Math.min(texto.split(t).length - 1, 5);
    if (noTitulo + noTexto > 0) pontos += peso * (noTitulo * 3 + noTexto + 5);
  }
  return pontos;
}

export function melhoresTrechos(secoes: Secao[], pergunta: string): Trecho[] {
  const ts = termos(pergunta);
  if (ts.length === 0) return [];
  const pesos = pesosDosTermos(secoes, ts);
  return secoes
    .map((s) => ({ s, p: pontuar(s, ts, pesos) }))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p)
    .slice(0, MAX_TRECHOS)
    .map(({ s }) => ({
      material: s.material,
      secao: s.titulo,
      arquivo: s.arquivo,
      link: `/entregaveis/${s.slug}`,
      texto:
        s.texto.length > MAX_CHARS_TRECHO
          ? `${s.texto.slice(0, MAX_CHARS_TRECHO)}…`
          : s.texto,
    }));
}

let cache: Promise<Secao[]> | null = null;

/** Carrega (uma vez por instância) as seções de todos os `.md` do menu. */
export function carregarSecoes(): Promise<Secao[]> {
  cache ??= (async () => {
    const todas: Secao[] = [];
    for (const e of ENTREGAVEIS_MENU) {
      if (!e.pasta) continue;
      const dir = path.join(ROOT, e.pasta);
      let arquivos: string[];
      try {
        arquivos = (await readdir(dir)).filter((a) => a.endsWith(".md"));
      } catch {
        continue;
      }
      for (const arquivo of arquivos) {
        const md = sanitizarTextoEntregavel(
          await readFile(path.join(dir, arquivo), "utf8"),
        );
        todas.push(
          ...secoesDoMarkdown(md, { material: e.titulo, slug: e.slug, arquivo }),
        );
      }
    }
    return todas;
  })().catch((err) => {
    cache = null;
    throw err;
  });
  return cache;
}

export async function buscarAjuda(pergunta: string): Promise<Trecho[]> {
  return melhoresTrechos(await carregarSecoes(), pergunta);
}
