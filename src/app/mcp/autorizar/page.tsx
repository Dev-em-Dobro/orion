// F046 — tela de autorização do MCP do Orion (consentimento obrigatório).
// Spec: /specs/02-features/F046-mcp-do-orion.md (Conexão, passo 4)

import { redirect } from "next/navigation";
import { responderConsentimento } from "@/actions/mcp/consentimento";
import { AuthError } from "@/lib/auth/errors";
import { requireUser } from "@/lib/auth/require-user";
import { usuarioTemCompraVerificada } from "@/lib/compra/servico";
import { prisma } from "@/lib/db";
import { NOME_PRODUTO, NOME_PRODUTO_PARTES } from "@/lib/produto";

export const dynamic = "force-dynamic";

const ERROS: Record<string, string> = {
  expirado:
    "Esse pedido de conexão expirou ou já foi usado. Volte ao seu assistente e conecte de novo.",
  pedido: "Pedido de conexão inválido. Volte ao seu assistente e conecte de novo.",
};

const PODE = [
  "Ler seus Leads, Diagnósticos, Dores, score, fila do dia e tarefas",
  "Marcar Abordagem como enviada e registrar desfecho",
  "Corrigir status, mandar pro funil, descartar e restaurar Lead",
  "Adiar uma tarefa por 1 dia",
];

const NAO_PODE = [
  "Coletar Leads, diagnosticar ou gerar Abordagem (gastos ficam no app)",
  "Ver ou usar suas chaves de API",
  "Apagar Diagnóstico, Dor ou Abordagem",
];

type Props = {
  searchParams: Promise<{ consent_code?: string; client_id?: string; erro?: string }>;
};

export default async function AutorizarMcpPage({ searchParams }: Props) {
  let user;
  try {
    user = await requireUser();
  } catch (e) {
    if (e instanceof AuthError) redirect("/login");
    throw e;
  }

  const { consent_code, client_id, erro } = await searchParams;
  const mensagemErro = erro ? (ERROS[erro] ?? ERROS.pedido) : null;

  const cliente =
    consent_code && client_id
      ? await prisma.oauthApplication.findUnique({
          where: { clientId: client_id },
          select: { name: true },
        })
      : null;
  const temAcesso = await usuarioTemCompraVerificada(user.id);

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="relative w-full max-w-md space-y-8">
        <div className="space-y-3 text-center">
          <p className="text-3xl font-bold tracking-tight sm:text-4xl">
            {NOME_PRODUTO_PARTES.primaria}{" "}
            <span className="text-primary">{NOME_PRODUTO_PARTES.secundaria}</span>
          </p>
          <h1 className="text-lg font-medium text-zinc-200">
            {cliente && !mensagemErro
              ? `${cliente.name || "Um assistente"} quer acessar seu ${NOME_PRODUTO}`
              : "Conectar assistente"}
          </h1>
          <p className="text-sm text-muted">Conta: {user.email}</p>
        </div>

        <div className="card space-y-5 border-zinc-800/80">
          {mensagemErro || !cliente || !consent_code ? (
            <p className="text-sm text-zinc-300">{mensagemErro ?? ERROS.pedido}</p>
          ) : (
            <>
              <div className="space-y-2">
                <p className="text-sm font-medium text-zinc-200">Ele vai poder:</p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-300">
                  {PODE.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium text-zinc-200">Não vai poder:</p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
                  {NAO_PODE.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
              {!temAcesso && (
                <p className="text-xs text-amber-400">
                  Seu acesso ainda não está ativo: o assistente vai conectar, mas
                  só funciona depois de ativar em /ativar-acesso.
                </p>
              )}
              <p className="text-xs text-muted">
                Só permita se foi você quem pediu essa conexão agora.
              </p>
              <form action={responderConsentimento} className="flex gap-3">
                <input type="hidden" name="consent_code" value={consent_code} />
                <button
                  type="submit"
                  name="decisao"
                  value="negar"
                  className="btn-ghost flex-1"
                >
                  Negar
                </button>
                <button
                  type="submit"
                  name="decisao"
                  value="permitir"
                  className="btn-primary flex-1"
                >
                  Permitir
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
