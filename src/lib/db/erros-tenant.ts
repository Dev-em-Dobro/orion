// F015 — erro de recurso fora do tenant. Módulo próprio (sem Next) pra que
// regras de `src/lib/` escopadas por `userId` possam lançá-lo sem puxar
// `requireUser` → `next/headers` (F046).

export class TenantNotFoundError extends Error {
  constructor(recurso = "Recurso") {
    super(`${recurso} não encontrado`);
    this.name = "TenantNotFoundError";
  }
}
