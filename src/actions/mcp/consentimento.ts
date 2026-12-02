"use server";

// F046 — resposta do aluno na tela de autorização do MCP.
// Spec: /specs/02-features/F046-mcp-do-orion.md (Conexão, passo 4)

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { requireTenant } from "@/lib/db/scoped";

const schema = z.object({
  consent_code: z.string().min(1).max(200),
  decisao: z.enum(["permitir", "negar"]),
});

export async function responderConsentimento(formData: FormData): Promise<void> {
  const parsed = schema.safeParse({
    consent_code: formData.get("consent_code"),
    decisao: formData.get("decisao"),
  });
  if (!parsed.success) redirect("/mcp/autorizar?erro=pedido");

  await requireTenant();

  let destino: string;
  try {
    const r = await auth.api.oAuthConsent({
      body: {
        accept: parsed.data.decisao === "permitir",
        consent_code: parsed.data.consent_code,
      },
      headers: await headers(),
    });
    destino = r.redirectURI;
  } catch {
    // Código expirado (10 min) ou já usado: o aluno conecta de novo pelo cliente.
    redirect("/mcp/autorizar?erro=expirado");
  }

  // `redirect` fora do try: ele funciona lançando, e o catch acima engoliria.
  redirect(destino);
}
