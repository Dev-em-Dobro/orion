// F051 / ADR-018 — modo suporte é somente leitura.
// Spec: /specs/02-features/F051-personificacao-suporte.md (AC3)

import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  sessao: null as null | {
    user: { id: string; email: string };
    session: { impersonatedBy: string | null };
  },
  headers: new Headers(),
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  // Sem memoização entre testes: cada caso monta a própria sessão.
  cache: <T>(fn: T) => fn,
}));
vi.mock("next/headers", () => ({ headers: async () => estado.headers }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => estado.sessao } },
}));
vi.mock("@/lib/observabilidade", () => ({ setSentryUser: () => undefined }));

const { requireUser, bloquearEscritaSeImpersonando } = await import(
  "@/lib/auth/require-user"
);
const { AuthError, ImpersonacaoSomenteLeituraError } = await import(
  "@/lib/auth/errors"
);

function sessao(impersonatedBy: string | null) {
  estado.sessao = {
    user: { id: "aluno", email: "aluno@x.com" },
    session: { impersonatedBy },
  };
}

describe("F051 — guard de somente leitura", () => {
  beforeEach(() => {
    estado.sessao = null;
    estado.headers = new Headers();
  });

  it("render de página (sem next-action) em modo suporte passa: ver é o objetivo", async () => {
    sessao("admin");
    await expect(requireUser()).resolves.toMatchObject({ id: "aluno" });
  });

  it("Server Action em modo suporte é barrada", async () => {
    sessao("admin");
    estado.headers = new Headers({ "next-action": "abc123" });
    await expect(requireUser()).rejects.toBeInstanceOf(
      ImpersonacaoSomenteLeituraError,
    );
  });

  it("Server Action na sessão normal do aluno passa", async () => {
    sessao(null);
    estado.headers = new Headers({ "next-action": "abc123" });
    await expect(requireUser()).resolves.toMatchObject({ id: "aluno" });
  });

  it("o erro não é AuthError — o layout não pode deslogar o admin", async () => {
    expect(new ImpersonacaoSomenteLeituraError()).not.toBeInstanceOf(AuthError);
  });

  it("rota POST (Agente) chama o guard explícito", async () => {
    sessao("admin");
    await expect(bloquearEscritaSeImpersonando()).rejects.toBeInstanceOf(
      ImpersonacaoSomenteLeituraError,
    );
    sessao(null);
    await expect(bloquearEscritaSeImpersonando()).resolves.toBeUndefined();
  });

  it("sem sessão continua sendo AuthError", async () => {
    await expect(requireUser()).rejects.toBeInstanceOf(AuthError);
  });
});
