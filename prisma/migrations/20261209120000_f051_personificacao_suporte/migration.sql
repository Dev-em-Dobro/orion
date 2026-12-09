-- F051 / ADR-018 — personificação de suporte (plugin `admin` do Better Auth).

-- Campos que o schema do plugin exige. Sem uso na Orion (ban desligado).
ALTER TABLE "user" ADD COLUMN "banned" BOOLEAN DEFAULT false;
ALTER TABLE "user" ADD COLUMN "banReason" TEXT;
ALTER TABLE "user" ADD COLUMN "banExpires" TIMESTAMP(3);

-- Sessão aberta por um admin em modo suporte (somente leitura) + auditoria.
ALTER TABLE "session" ADD COLUMN "impersonatedBy" TEXT;
