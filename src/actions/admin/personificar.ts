"use server";

// F051 — entrar e sair do modo suporte ("Ver como aluno").
// Spec: /specs/02-features/F051-personificacao-suporte.md · ADR-018
//
// As rotas HTTP do plugin `admin` estão desligadas (`disabledPaths`): este é o
// único caminho. `auth.api.*` no servidor ignora o `disabledPaths`, e o
// `nextCookies()` grava a troca de cookie na resposta da action.

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin";

const schema = z.object({ userId: z.string().trim().min(1) });

export async function verComoAlunoAction(formData: FormData) {
  // Antes de tudo: o plugin também checa o papel, mas pelo cookie cache (até
  // 5 min defasado). `requireAdmin` lê o banco.
  await requireAdmin();
  const { userId } = schema.parse({ userId: formData.get("userId") });

  // O plugin recusa alvo admin (`allowImpersonatingAdmins: false`) e usuário
  // inexistente — os dois viram erro e a action para aqui.
  await auth.api.impersonateUser({
    body: { userId },
    headers: await headers(),
  });

  redirect("/");
}

export async function voltarPraMinhaContaAction() {
  // Sem `requireUser`: a sessão aqui é a do aluno, em modo somente leitura,
  // e o guard da F051 barraria a própria saída. Quem valida é o plugin — ele
  // só aceita sessão com `impersonatedBy` e um `admin_session` assinado que
  // pertença a esse mesmo admin.
  await auth.api.stopImpersonating({ headers: await headers() });
  redirect("/admin?tab=alunos");
}
