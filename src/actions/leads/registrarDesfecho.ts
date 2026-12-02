"use server";

// F006 — Registrar o desfecho do Lead no funil.
// Spec: /specs/02-features/F006-follow-up-e-funil.md

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mensagemEscopo, requireTenant } from "@/lib/db/scoped";
import { DESFECHOS, registrarDesfechoDoLead } from "@/lib/leads/acoes";

const schema = z.object({
  lead_id: z.string().cuid("lead_id inválido"),
  desfecho: z.enum(DESFECHOS),
});

export type DesfechoState =
  | { kind: "idle" }
  | { kind: "ok"; status: string }
  | { kind: "erro"; mensagem: string };

export async function registrarDesfecho(
  _prev: DesfechoState,
  formData: FormData,
): Promise<DesfechoState> {
  const parsed = schema.safeParse({
    lead_id: formData.get("lead_id"),
    desfecho: formData.get("desfecho"),
  });
  if (!parsed.success) {
    return { kind: "erro", mensagem: "Input inválido" };
  }

  try {
    const { userId } = await requireTenant();
    const r = await registrarDesfechoDoLead(
      userId,
      parsed.data.lead_id,
      parsed.data.desfecho,
    );
    if (!r.mudou) return { kind: "ok", status: r.status };

    revalidatePath("/leads");
    revalidatePath("/");

    return { kind: "ok", status: r.status };
  } catch (e) {
    const escopo = mensagemEscopo(e);
    if (escopo) return { kind: "erro", mensagem: escopo };
    throw e;
  }
}
