// F029 — endpoint do Agente Orion.
// Spec: /specs/02-features/F029-agente-orion.md
//
// Node runtime (precisa do Prisma nas ferramentas). Streaming: a resposta
// começa a aparecer enquanto o loop de ferramentas ainda roda.

import { z } from "zod";
import { NextResponse } from "next/server";
import { requireTenant } from "@/lib/db/scoped";
import { AuthError, ImpersonacaoSomenteLeituraError } from "@/lib/auth/errors";
import { bloquearEscritaSeImpersonando } from "@/lib/auth/require-user";
import { estornarCota, reservarCota } from "@/lib/limites";
import { QuotaExcedidaError } from "@/lib/limites/erros";
import { LlmError } from "@/lib/llm";
import { ChaveAusenteError, ChaveOperacaoError } from "@/lib/chaves/erros";
import { ChaveOrionIndisponivelError } from "@/lib/chaves/orion";
import { RecursoDoPlanoError,
  consumirMensal,
  verificarLimiteMensal,
} from "@/lib/planos";
import { responderAgente } from "@/lib/agente/executar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Teto de histórico: conversa longa vira custo, e o agente relê tudo. */
const MAX_MENSAGENS = 20;
const MAX_CHARS = 4000;

const schema = z.object({
  mensagens: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(MAX_CHARS),
      }),
    )
    .min(1)
    .max(MAX_MENSAGENS),
});

export async function POST(req: Request) {
  let userId: string;
  try {
    ({ userId } = await requireTenant());
    // F051 — POST de rota não traz `next-action`; o guard é explícito aqui.
    // Perguntar ao Agente gasta a chave e a cota do aluno.
    await bloquearEscritaSeImpersonando();
  } catch (e) {
    if (e instanceof AuthError) {
      return NextResponse.json({ erro: "Sessão necessária" }, { status: 401 });
    }
    if (e instanceof ImpersonacaoSomenteLeituraError) {
      return NextResponse.json({ erro: e.message }, { status: 403 });
    }
    throw e;
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ erro: "Mensagem inválida" }, { status: 400 });
  }

  let reservou = false;
  try {
    // F035 (2026-08-13) — o Agente deixou de ser recurso de plano pago: o Free
    // tem 5 perguntas/mês. O que barra agora é o teto, não o cadeado.
    //
    // Cota antes de qualquer chamada ao provider (F018), e já reservada: só
    // contar no fim deixava duas perguntas simultâneas passarem pelo teto.
    await verificarLimiteMensal(userId, "agente_msg");
    await reservarCota(userId, "agente_msg");
    reservou = true;

    const resultado = await responderAgente({
      userId,
      mensagens: parsed.data.mensagens,
    });

    // A resposta é streaming: a essa altura já devolvemos o Response e o
    // `catch` abaixo não alcança mais nada. Quem estorna um stream que morreu
    // no meio é este handler de rejeição — pergunta que falhou não gasta cota.
    void resultado.text.then(
      // Pergunta respondida até o fim é o que consome o teto do mês.
      () => consumirMensal(userId, "agente_msg").catch(() => undefined),
      () => estornarCota(userId, "agente_msg").catch(() => undefined),
    );

    return resultado.toTextStreamResponse();
  } catch (e) {
    if (reservou) {
      await estornarCota(userId, "agente_msg").catch(() => undefined);
    }
    if (e instanceof RecursoDoPlanoError) {
      return NextResponse.json({ erro: e.message }, { status: 402 });
    }
    if (
      e instanceof QuotaExcedidaError ||
      e instanceof ChaveAusenteError ||
      e instanceof ChaveOrionIndisponivelError ||
      e instanceof ChaveOperacaoError ||
      e instanceof LlmError
    ) {
      return NextResponse.json({ erro: e.message }, { status: 429 });
    }
    throw e;
  }
}
