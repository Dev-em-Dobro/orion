// F046 — MCP do Orion. Testa o servidor pelo protocolo de verdade (cliente MCP
// em memória), não chamando handler solto.
// Spec: /specs/02-features/F046-mcp-do-orion.md

import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    lead: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      groupBy: vi.fn(),
      update: vi.fn(),
    },
    abordagem: { findFirst: vi.fn(), update: vi.fn() },
    diagnostico: { count: vi.fn() },
    tarefaAdiamento: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => ({ prisma: prismaMock }));

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { criarServidorMcp, MENSAGEM_SEM_ACESSO } from "@/lib/mcp/servidor";
import { forcarConsentimento } from "@/lib/mcp/consentimento";
import { buscarAjuda, melhoresTrechos, secoesDoMarkdown, termos } from "@/lib/mcp/ajuda";

const LEAD_A = "ckleadaaaaaaaaaaaaaaaaaaa";
const LEAD_B = "ckleadbbbbbbbbbbbbbbbbbbb";

async function conectar(userId = "user-a", temAcesso = true) {
  const server = criarServidorMcp({ userId, temAcesso });
  const [lado1, lado2] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "teste", version: "0" });
  await Promise.all([server.connect(lado1), client.connect(lado2)]);
  return client;
}

function texto(r: Awaited<ReturnType<Client["callTool"]>>): string {
  return (r.content as { type: string; text: string }[])[0]!.text;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("catálogo de ferramentas", () => {
  it("expõe as 7 de leitura da F029, buscar_ajuda e as 7 ações reversíveis", async () => {
    const { tools } = await (await conectar()).listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        "adiar_tarefa",
        "buscar_ajuda",
        "corrigir_status",
        "descartar_lead",
        "detalhar_lead",
        "explicar_score",
        "fila_do_dia",
        "follow_up_pendente",
        "listar_leads",
        "mandar_pro_funil",
        "marcar_abordagem_enviada",
        "registrar_desfecho",
        "restaurar_lead",
        "resumo_do_funil",
        "tarefas_pendentes",
      ].sort(),
    );
  });

  it("nenhuma ferramenta aceita user_id (isolamento por construção)", async () => {
    const { tools } = await (await conectar()).listTools();
    for (const t of tools) {
      const schema = JSON.stringify(t.inputSchema);
      expect(schema, t.name).not.toMatch(/user_?id/i);
    }
  });

  it("leitura é readOnlyHint; escrita não é destrutiva", async () => {
    const { tools } = await (await conectar()).listTools();
    const escrita = new Set([
      "adiar_tarefa",
      "corrigir_status",
      "descartar_lead",
      "mandar_pro_funil",
      "marcar_abordagem_enviada",
      "registrar_desfecho",
      "restaurar_lead",
    ]);
    for (const t of tools) {
      if (escrita.has(t.name)) {
        expect(t.annotations?.readOnlyHint, t.name).toBe(false);
        expect(t.annotations?.destructiveHint, t.name).toBe(false);
      } else {
        expect(t.annotations?.readOnlyHint, t.name).toBe(true);
      }
    }
  });
});

describe("AC5 — sem compra verificada", () => {
  it("toda ferramenta só avisa, sem tocar no banco", async () => {
    const client = await conectar("user-a", false);
    for (const [name, args] of [
      ["listar_leads", {}],
      ["descartar_lead", { lead_id: LEAD_A }],
    ] as const) {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError).toBe(true);
      expect(texto(r)).toBe(MENSAGEM_SEM_ACESSO);
    }
    expect(prismaMock.lead.findMany).not.toHaveBeenCalled();
    expect(prismaMock.lead.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.lead.update).not.toHaveBeenCalled();
  });
});

describe("AC4 — isolamento entre alunos", () => {
  it("leitura sai escopada pelo userId do token", async () => {
    prismaMock.lead.findMany.mockResolvedValue([]);
    const client = await conectar("user-a");
    await client.callTool({ name: "listar_leads", arguments: { limite: 3 } });
    expect(prismaMock.lead.findMany.mock.calls[0]![0].where.user_id).toBe("user-a");
  });

  it("escrever no Lead de outro aluno vira 'não encontrado' e não escreve", async () => {
    // O Lead B existe, mas é de outro aluno: a busca escopada não acha.
    prismaMock.lead.findFirst.mockResolvedValue(null);
    const client = await conectar("user-a");

    for (const [name, args] of [
      ["descartar_lead", { lead_id: LEAD_B }],
      ["restaurar_lead", { lead_id: LEAD_B }],
      ["registrar_desfecho", { lead_id: LEAD_B, desfecho: "ganho" }],
      ["corrigir_status", { lead_id: LEAD_B, status: "novo" }],
      ["mandar_pro_funil", { lead_id: LEAD_B }],
    ] as const) {
      const r = await client.callTool({ name, arguments: args });
      expect(r.isError, name).toBe(true);
      expect(texto(r)).toBe("Lead não encontrado");
    }

    for (const call of prismaMock.lead.findFirst.mock.calls) {
      expect(call[0].where).toEqual({ id: LEAD_B, user_id: "user-a" });
    }
    expect(prismaMock.lead.update).not.toHaveBeenCalled();
  });

  it("Abordagem de outro aluno não é marcada", async () => {
    prismaMock.abordagem.findFirst.mockResolvedValue(null);
    const client = await conectar("user-a");
    const r = await client.callTool({
      name: "marcar_abordagem_enviada",
      arguments: { abordagem_id: LEAD_B },
    });
    expect(r.isError).toBe(true);
    expect(prismaMock.abordagem.findFirst.mock.calls[0]![0].where.user_id).toBe("user-a");
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("adiar tarefa de Lead de outro aluno é recusado", async () => {
    prismaMock.lead.findFirst.mockResolvedValue(null);
    const client = await conectar("user-a");
    const r = await client.callTool({
      name: "adiar_tarefa",
      arguments: {
        tipo: "MANDAR_FOLLOWUP",
        lead_id: LEAD_B,
        marco: "2026-12-01T10:00:00.000Z",
      },
    });
    expect(r.isError).toBe(true);
    expect(prismaMock.tarefaAdiamento.create).not.toHaveBeenCalled();
  });
});

describe("AC6 — ações reversíveis devolvem o status final", () => {
  it("descartar → restaurar volta pra priorizado quando há Diagnóstico", async () => {
    const client = await conectar("user-a");

    prismaMock.lead.findFirst.mockResolvedValueOnce({ id: LEAD_A, status: "priorizado" });
    const d = await client.callTool({
      name: "descartar_lead",
      arguments: { lead_id: LEAD_A, motivo: "fechou" },
    });
    expect(JSON.parse(texto(d))).toMatchObject({ status: "descartado", mudou: true });
    expect(prismaMock.lead.update.mock.calls[0]![0].data).toMatchObject({
      status: "descartado",
      motivo_descarte: "fechou",
    });

    prismaMock.lead.findFirst.mockResolvedValueOnce({ id: LEAD_A, status: "descartado" });
    prismaMock.diagnostico.count.mockResolvedValue(1);
    const r = await client.callTool({ name: "restaurar_lead", arguments: { lead_id: LEAD_A } });
    expect(JSON.parse(texto(r))).toMatchObject({ status: "priorizado", mudou: true });
  });

  it("registrar_desfecho não regride; corrigir_status regride", async () => {
    const client = await conectar("user-a");

    prismaMock.lead.findFirst.mockResolvedValueOnce({ id: LEAD_A, status: "proposta" });
    const r1 = await client.callTool({
      name: "registrar_desfecho",
      arguments: { lead_id: LEAD_A, desfecho: "respondeu" },
    });
    expect(JSON.parse(texto(r1))).toMatchObject({ status: "proposta", mudou: false });
    expect(prismaMock.lead.update).not.toHaveBeenCalled();

    prismaMock.lead.findFirst.mockResolvedValueOnce({ id: LEAD_A, status: "proposta" });
    const r2 = await client.callTool({
      name: "corrigir_status",
      arguments: { lead_id: LEAD_A, status: "respondeu" },
    });
    expect(JSON.parse(texto(r2))).toMatchObject({ status: "respondeu", mudou: true });
  });

  it("mandar_pro_funil só promove quem está em novo", async () => {
    const client = await conectar("user-a");
    prismaMock.lead.findFirst.mockResolvedValueOnce({ id: LEAD_A, status: "contatado" });
    const r = await client.callTool({ name: "mandar_pro_funil", arguments: { lead_id: LEAD_A } });
    expect(JSON.parse(texto(r))).toMatchObject({ status: "contatado", mudou: false });
    expect(prismaMock.lead.update).not.toHaveBeenCalled();
  });

  it("marcar enviada promove priorizado pra contatado", async () => {
    const client = await conectar("user-a");
    prismaMock.abordagem.findFirst.mockResolvedValue({
      id: LEAD_B,
      lead_id: LEAD_A,
      lead: { status: "priorizado" },
    });
    const r = await client.callTool({
      name: "marcar_abordagem_enviada",
      arguments: { abordagem_id: LEAD_B },
    });
    expect(JSON.parse(texto(r))).toMatchObject({ status: "contatado", promoveu: true });
    expect(prismaMock.$transaction).toHaveBeenCalledOnce();
  });
});

describe("AC7 — nada pago no servidor MCP", () => {
  it("o servidor não importa coleta, Diagnóstico, LLM nem cota", () => {
    const fontes = ["servidor.ts", "ajuda.ts", "consentimento.ts"].map((f) =>
      readFileSync(path.join(process.cwd(), "src/lib/mcp", f), "utf8"),
    );
    const proibidos = [
      "@/lib/places",
      "@/lib/pagespeed",
      "@/lib/diagnostico",
      "@/lib/llm",
      "@/lib/abordagem",
      "@/lib/limites",
      "@/lib/chaves",
      "@/actions",
    ];
    for (const fonte of fontes) {
      for (const p of proibidos) expect(fonte).not.toContain(p);
    }
  });
});

describe("consentimento forçado (AC3)", () => {
  const base = "https://orion.test/api/auth/mcp/authorize?client_id=x&response_type=code";

  it("injeta prompt=consent quando o cliente não pede", () => {
    const r = forcarConsentimento(new Request(base));
    expect(new URL(r.url).searchParams.get("prompt")).toBe("consent");
  });

  it("troca prompt=login pelo consent (o plugin compara exato)", () => {
    const r = forcarConsentimento(new Request(`${base}&prompt=login`));
    expect(new URL(r.url).searchParams.get("prompt")).toBe("consent");
  });

  it("não mexe em outras rotas do auth", () => {
    const req = new Request("https://orion.test/api/auth/get-session");
    expect(forcarConsentimento(req)).toBe(req);
  });
});

describe("buscar_ajuda", () => {
  it("quebra o markdown em seções pelos títulos", () => {
    const s = secoesDoMarkdown("# Guia\nintro\n## Preço\ncobre bem\n## Vazio\n", {
      material: "M",
      slug: "m",
      arquivo: "a.md",
    });
    expect(s.map((x) => x.titulo)).toEqual(["Guia", "Preço"]);
  });

  it("ignora acento e palavras vazias, e reduz ao radical", () => {
    expect(termos("Como eu PRECIFICO um site?")).toEqual(["precif", "site"]);
    expect(termos("precificação")).toEqual(termos("precificacao"));
  });

  it("prefere a seção com mais termos distintos", () => {
    const base = { material: "M", slug: "m", arquivo: "a.md" };
    const t = melhoresTrechos(
      [
        { ...base, titulo: "A", texto: "site site site site" },
        { ...base, titulo: "B", texto: "preço do site" },
      ],
      "preço site",
    );
    expect(t[0]!.secao).toBe("B");
  });

  it("AC9 — 'como precificar site' acha o material de Precificação", async () => {
    const trechos = await buscarAjuda("como precificar site");
    expect(trechos.length).toBeGreaterThan(0);
    expect(trechos.some((t) => t.material === "Precificação")).toBe(true);
    expect(trechos[0]!.link).toMatch(/^\/entregaveis\//);
  });
});
