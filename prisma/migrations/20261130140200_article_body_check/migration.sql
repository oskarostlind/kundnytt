-- Artikelverifiering med ortsreserv (2026-11-30).
--
-- **Enbart tillägg.** Två nullbara kolumner och ett index på en befintlig
-- tabell; inga standardvärden att fylla i, ingen befintlig rad skrivs om.
-- Null betyder "aldrig prövad", vilket är sant för varje rad som redan finns.
-- Går att backa genom att fälla kolumnerna och indexet.

ALTER TABLE "Article" ADD COLUMN "bodyCheckedAt" TIMESTAMP(3);
ALTER TABLE "Article" ADD COLUMN "bodyVerdict" TEXT;

-- "Finns samma adress under något annat bolag" (ortsreserven) och "vilka av
-- de här adresserna är verifierade" (leveransen). Unikhetsnyckeln
-- (subjectId, url) börjar på subjectId och hjälper inte en fråga på url ensam.
CREATE INDEX "Article_url_idx" ON "Article" ("url");
