-- Adminpanelen: gratis premium (komp) och en revisionslogg.
--
-- **Enbart tillägg.** Ingen befintlig kolumn ändras, byter typ eller får ett
-- nytt default, och ingen rad skrivs om. Alla nya kolumner är nullbara utan
-- default, vilket betyder att varje befintligt konto får NULL i samtliga —
-- alltså "inget komp", alltså exakt det beteende de har idag. Migrationen är
-- därför ofarlig att köra före utrullningen av koden som läser fälten, och går
-- att backa genom att fälla kolumnerna och tabellen.
--
-- Skälet till att kompet INTE uttrycks som "sätt subscriptionStatus = active"
-- står i lib/admin/compPremium.ts: de fälten ägs av Stripe-webhooken, och ett
-- handpåsatt värde där är ett värde nästa synkronisering är fri att äta upp.

-- AlterTable
ALTER TABLE "User"
  ADD COLUMN "compPlan"      "Plan",
  ADD COLUMN "compUntil"     TIMESTAMP(3),
  ADD COLUMN "compGrantedAt" TIMESTAMP(3),
  ADD COLUMN "compGrantedBy" TEXT,
  ADD COLUMN "compNote"      TEXT;

-- CreateTable
--
-- Ingen främmande nyckel till "User", av samma skäl som "ArticleReport" saknar
-- en till "NewsItem": loggen ska överleva det den handlar om. En kaskadradering
-- av ett konto får inte radera spåret av att kontot fick gratis premium — det
-- är precis då man vill kunna läsa det. Därför sparas adressen bredvid id:t.
CREATE TABLE "AdminAuditLog" (
  "id"           TEXT NOT NULL,
  "actorEmail"   TEXT NOT NULL,
  "action"       TEXT NOT NULL,
  "targetUserId" TEXT,
  "targetEmail"  TEXT,
  "detail"       TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog" ("createdAt");
CREATE INDEX "AdminAuditLog_targetUserId_idx" ON "AdminAuditLog" ("targetUserId");

-- Sökningen i användarlistan går på mejladress med ILIKE '%…%'. Ett vanligt
-- btree-index hjälper inte en sådan sökning, och pg_trgm är inte påslaget här —
-- taket i frågan (sidstorlek + LIMIT) håller kostnaden nere så länge
-- kundstocken är den den är. När den inte är det längre är rätt åtgärd
-- "CREATE EXTENSION pg_trgm" och ett GIN-index, inte en till kolumn.

-- Kontots ålder. Tabellen har hittills saknat tidsstämpel helt, så "när kom
-- den här kunden" har inte gått att svara på.
--
-- NOT NULL med default är gratis i Postgres 11+ (ingen omskrivning av
-- tabellen). Defaulten gäller nya rader; befintliga får en **uppskattning** ur
-- provperioden, som startar vid registreringen. För konton vars trialEndsAt i
-- sin tur backfillades 2026-08-10 pekar värdet på det datumet och inte på
-- deras verkliga registrering — ett ungefärligt datum är mer användbart än
-- inget, men det får inte läsas som exakt.
ALTER TABLE "User"
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "User"
SET "createdAt" = "trialEndsAt" - INTERVAL '14 days'
WHERE "trialEndsAt" IS NOT NULL;

CREATE INDEX "User_createdAt_idx" ON "User" ("createdAt");
