"use server";

// F006 — Marcar Abordagem como enviada e avançar o funil.
// Spec: /specs/02-features/F006-follow-up-e-funil.md

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mensagemEscopo, requireTenant } from "@/lib/db/scoped";
import { marcarAbordagemEnviada } from "@/lib/leads/acoes";

const schema = z.object({
  abordagem_id: z.string().cuid("abordagem_id inválido"),
});

export type MarcarEnviadoState =
  | { kind: "idle" }
  | { kind: "ok"; mensagem: string }
  | { kind: "erro"; mensagem: string };

export async function marcarEnviado(
  _prev: MarcarEnviadoState,
  formData: FormData,
): Promise<MarcarEnviadoState> {
  const parsed = schema.safeParse({ abordagem_id: formData.get("abordagem_id") });
  if (!parsed.success) {
    return { kind: "erro", mensagem: "abordagem_id inválido" };
  }

  try {
    const { userId } = await requireTenant();
    const r = await marcarAbordagemEnviada(userId, parsed.data.abordagem_id);

    revalidatePath("/leads");

    return {
      kind: "ok",
      mensagem: r.promoveu
        ? "Enviada ✓ — Lead movido para contatado."
        : "Enviada ✓.",
    };
  } catch (e) {
    const escopo = mensagemEscopo(e);
    if (escopo) return { kind: "erro", mensagem: escopo };
    throw e;
  }
}
