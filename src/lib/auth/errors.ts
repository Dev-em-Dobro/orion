// F014 — erros de autenticação tratados de forma amigável nas Server Actions.

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

/**
 * F051 / ADR-018 — escrita tentada numa sessão de modo suporte.
 *
 * **Não** estende `AuthError` de propósito: o layout `(orion)` trata
 * `AuthError` mandando pra `/api/auth/sessao-invalida`, o que deslogaria o
 * admin no meio da personificação.
 */
export class ImpersonacaoSomenteLeituraError extends Error {
  constructor() {
    super("Modo suporte: somente leitura. Volte pra sua conta pra agir.");
    this.name = "ImpersonacaoSomenteLeituraError";
  }
}
