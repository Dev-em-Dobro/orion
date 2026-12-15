-- F052 — bônus de limite por aluno
CREATE TABLE "bonus_limite" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "operacao" "OperacaoMensal" NOT NULL,
    "teto" INTEGER NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "fim" TIMESTAMP(3) NOT NULL,
    "motivo" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bonus_limite_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "bonus_limite_email_idx" ON "bonus_limite"("email");

CREATE UNIQUE INDEX "bonus_limite_email_operacao_motivo_key" ON "bonus_limite"("email", "operacao", "motivo");
