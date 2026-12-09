// F051 — faixa do modo suporte. Aparece em toda tela enquanto o admin está
// vendo a Orion como um aluno; some fora disso.
// Spec: /specs/02-features/F051-personificacao-suporte.md (AC2)

import { voltarPraMinhaContaAction } from "@/actions/admin/personificar";

export function FaixaPersonificacao({ email }: { email: string }) {
  return (
    <div
      role="status"
      className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-200"
    >
      <span>
        Você está vendo como <strong className="font-semibold">{email}</strong>{" "}
        · somente leitura
      </span>
      <form action={voltarPraMinhaContaAction}>
        <button
          type="submit"
          className="rounded-md border border-amber-500/50 px-2 py-0.5 font-medium text-amber-100 transition-colors hover:bg-amber-500/20"
        >
          Voltar pra minha conta
        </button>
      </form>
    </div>
  );
}
