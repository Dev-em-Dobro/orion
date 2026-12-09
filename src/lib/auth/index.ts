// F014 — Better Auth + adapter Prisma (ADR-007) + magic link (ADR-010).
// Spec: /specs/02-features/F014-autenticacao.md

import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { admin, magicLink } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";
import { sendMagicLinkEmail } from "@/lib/email";
import { NOME_PRODUTO } from "@/lib/produto";
import { tentarAutoVerificar } from "@/lib/compra/servico";
import { emailEhAdminPermitido } from "@/lib/admin/env";
import { loadAuthEnv } from "./env";

const env = loadAuthEnv();

/** F051 — duração da sessão em modo suporte (segundos). */
export const DURACAO_PERSONIFICACAO_S = 30 * 60;

/**
 * F051 / ADR-018 — rotas HTTP do plugin `admin`, todas desligadas. Entrar e
 * sair do modo suporte passam por Server Action com `requireAdmin()`, que
 * chama `auth.api.*` no servidor (o `disabledPaths` só vale pro roteador).
 * Ban, set-role, create-user etc. não têm uso na Orion e não ficam expostos.
 */
const ROTAS_ADMIN_DESLIGADAS = [
  "/admin/set-role",
  "/admin/get-user",
  "/admin/create-user",
  "/admin/update-user",
  "/admin/list-users",
  "/admin/list-user-sessions",
  "/admin/unban-user",
  "/admin/ban-user",
  "/admin/impersonate-user",
  "/admin/stop-impersonating",
  "/admin/revoke-user-session",
  "/admin/revoke-user-sessions",
  "/admin/remove-user",
  "/admin/set-user-password",
  "/admin/has-permission",
];

export const auth = betterAuth({
  appName: NOME_PRODUTO,
  secret: env.secret,
  baseURL: env.baseURL,
  // Em produção é `[baseURL]`, que já era o default implícito. Em Preview da
  // Vercel entram também a URL da branch e a do deploy — sem isso o login lá
  // morria em "Invalid origin". Ver a emenda de 2026-08-16 na spec da F014.
  trustedOrigins: env.trustedOrigins,
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  disabledPaths: ROTAS_ADMIN_DESLIGADAS,
  rateLimit: {
    enabled: true,
    window: 60,
    max: 20,
  },
  socialProviders: env.google
    ? {
        google: {
          clientId: env.google.clientId,
          clientSecret: env.google.clientSecret,
          prompt: "select_account",
        },
      }
    : {},
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
    },
  },
  databaseHooks: {
    user: {
      create: {
        // F043 — grant admin prévio / webhook: auto-verifica compra no 1º login.
        after: async (user) => {
          if (emailEhAdminPermitido(user.email)) {
            await prisma.user.update({
              where: { id: user.id },
              data: { role: "admin" },
            });
          }
          try {
            await tentarAutoVerificar(user.id);
          } catch {
            // Não bloqueia o signup se o entitlement falhar.
          }
        },
      },
    },
  },
  // F028 (H5) / ADR-015 — sessão assinada no cookie por 5 minutos: corta uma
  // consulta ao banco em toda navegação. O middleware já checava o cookie
  // antes; agora a validação também para de ir ao banco no caminho comum.
  // Custo aceito: até 5 min de defasagem se a sessão for revogada em outro
  // dispositivo. Logout local limpa o cookie na hora.
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },
  plugins: [
    magicLink({
      expiresIn: 60 * 5,
      sendMagicLink: async ({ email, url }) => {
        await sendMagicLinkEmail({ to: email, url });
      },
    }),
    // F051 / ADR-018 — personificação de suporte (somente leitura).
    admin({
      adminRoles: ["admin"],
      defaultRole: "user",
      impersonationSessionDuration: DURACAO_PERSONIFICACAO_S,
      allowImpersonatingAdmins: false,
    }),
    // Por último: é quem grava os cookies das chamadas `auth.api.*` feitas em
    // Server Action (inclusive a troca de sessão do modo suporte).
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
export type AuthUser = Session["user"];

/** Preferir isto na UI — evita revalidar env no client. */
export const googleAuthEnabled = env.google !== null;
