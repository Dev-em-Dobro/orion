// F014 — ponto único de checagem de sessão (consumido pela F015).
// Spec: /specs/02-features/F014-autenticacao.md (AC4)

import { cache } from "react";
import { headers } from "next/headers";
import { auth, type AuthUser } from "./index";
import { AuthError, ImpersonacaoSomenteLeituraError } from "./errors";
import { setSentryUser } from "@/lib/observabilidade";

/**
 * Devolve o usuário da sessão atual ou lança `AuthError`.
 * Use em toda Server Action que precise de identidade (F015 escopa por user_id).
 *
 * F028 (H5) — memoizado por request com `cache()` do React: numa página o
 * layout, a sidebar, os banners e o próprio componente chamam isto várias
 * vezes, e cada chamada era uma consulta de sessão. Agora é uma só. Junto com
 * o cookie cache do Better Auth (`src/lib/auth/index.ts`), o caso comum não
 * toca o banco.
 */
/**
 * Sessão completa do request, memoizada. `null` sem sessão.
 *
 * F051 — separada do `requireUser` porque a faixa do modo suporte precisa do
 * `session.impersonatedBy`, não só do usuário.
 */
export const sessaoAtual = cache(async function sessaoAtual() {
  return auth.api.getSession({ headers: await headers() });
});

/** F051 / ADR-018 — id do admin se a sessão é de modo suporte, senão `null`. */
export async function impersonadoPor(): Promise<string | null> {
  const s = await sessaoAtual();
  return s?.session.impersonatedBy ?? null;
}

/**
 * F051 — bloqueia escrita em sessão personificada. Chamado pelo
 * `requireUser` em toda Server Action, e explicitamente por rotas POST (que
 * não carregam o header `next-action`), como o `/api/agente`.
 */
export async function bloquearEscritaSeImpersonando(): Promise<void> {
  if (await impersonadoPor()) throw new ImpersonacaoSomenteLeituraError();
}

export const requireUser = cache(async function requireUser(): Promise<AuthUser> {
  const session = await sessaoAtual();

  if (!session?.user) {
    setSentryUser(null);
    throw new AuthError("Sessão necessária. Faça login para continuar.");
  }

  // F051 / ADR-018 — modo suporte é somente leitura. Toda Server Action passa
  // por aqui (direto ou via `requireTenant`/`require*Owned`), e o request de
  // uma action é o único que traz `next-action`. Render de página (GET) segue
  // livre: ver é o objetivo.
  if (
    session.session.impersonatedBy &&
    (await headers()).has("next-action")
  ) {
    throw new ImpersonacaoSomenteLeituraError();
  }

  setSentryUser(session.user.id);
  return session.user;
});
