-- Rapportera en felaktig träff.
--
-- Två tabeller och ett enum. Ingen befintlig tabell rörs, och ingenting läser
-- de nya raderna förrän gränssnittet skriver dem — migrationen är därför
-- ofarlig att köra före utrullningen och går att backa genom att fälla båda
-- tabellerna.

CREATE TYPE "ReportReason" AS ENUM (
  'WRONG_COMPANY',
  'NOT_RELEVANT',
  'OLD_NEWS',
  'BROKEN_LINK',
  'SPAM_SOURCE',
  'OTHER'
);

-- `newsItemId` och `articleId` är avsiktligt vanliga kolumner utan främmande
-- nyckel. NewsItem raderas kaskadvis med bevakningen, och rapporten ska
-- överleva det den handlar om — se modellkommentaren i schema.prisma.
CREATE TABLE "ArticleReport" (
  "id"           TEXT NOT NULL,
  "userId"       TEXT NOT NULL,
  "reason"       "ReportReason" NOT NULL,
  "note"         TEXT,
  "articleUrl"   TEXT NOT NULL,
  "articleTitle" TEXT NOT NULL,
  "sourceDomain" TEXT,
  "companyName"  TEXT NOT NULL,
  "subjectKey"   TEXT,
  "newsItemId"   TEXT,
  "articleId"    TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt"   TIMESTAMP(3),

  CONSTRAINT "ArticleReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ArticleReport_sourceDomain_reason_idx"
  ON "ArticleReport" ("sourceDomain", "reason");
CREATE INDEX "ArticleReport_userId_createdAt_idx"
  ON "ArticleReport" ("userId", "createdAt");
CREATE INDEX "ArticleReport_reviewedAt_idx"
  ON "ArticleReport" ("reviewedAt");

ALTER TABLE "ArticleReport"
  ADD CONSTRAINT "ArticleReport_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Sammansatt primärnyckel: en användare kan tysta en domän en gång, och
-- försöket att tysta den igen ska vara en no-op och inte en dubblett.
CREATE TABLE "MutedSource" (
  "userId"    TEXT NOT NULL,
  "domain"    TEXT NOT NULL,
  "reportId"  TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MutedSource_pkey" PRIMARY KEY ("userId", "domain")
);

ALTER TABLE "MutedSource"
  ADD CONSTRAINT "MutedSource_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
