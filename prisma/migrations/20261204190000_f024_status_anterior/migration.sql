-- F024 (emenda 2026-12-04) — guarda o status de onde o Lead saiu ao ser
-- descartado, pra restaurar devolver ao mesmo estágio do funil.
-- Nullable e sem backfill: descartados antigos restauram pela regra antiga.

ALTER TABLE "Lead" ADD COLUMN "status_anterior" "LeadStatus";
