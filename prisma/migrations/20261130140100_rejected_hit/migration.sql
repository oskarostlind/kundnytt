-- Avvisade träffar, sparade i 30 dagar för granskning (2026-11-30).
--
-- **Enbart tillägg.** En ny tabell utan främmande nycklar, ingen befintlig
-- rörs. Insamlingen skriver hit inom try/catch, så även en kod som rullats ut
-- före migrationen klarar sig — skrivningen misslyckas tyst i loggen och
-- artiklarna sparas som förut. Går att backa genom att fälla tabellen.

CREATE TABLE "RejectedHit" (
  "id"           TEXT NOT NULL,
  "subjectKey"   TEXT NOT NULL,
  "companyName"  TEXT NOT NULL,
  "url"          TEXT NOT NULL,
  "title"        TEXT NOT NULL,
  "reason"       TEXT NOT NULL,
  "sourceDomain" TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RejectedHit_pkey" PRIMARY KEY ("id")
);

-- Samma avvisning varje natt blir en tyst nolla (`skipDuplicates`).
CREATE UNIQUE INDEX "RejectedHit_subjectKey_url_key"
  ON "RejectedHit" ("subjectKey", "url");

-- Städningen.
CREATE INDEX "RejectedHit_createdAt_idx"
  ON "RejectedHit" ("createdAt");

-- Adminvyns gruppering.
CREATE INDEX "RejectedHit_reason_idx"
  ON "RejectedHit" ("reason");
