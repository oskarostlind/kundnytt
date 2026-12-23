-- Leveransminnet: samma nyhet ska inte mejlas igen (2026-11-30).
--
-- **Enbart tillägg.** En ny tabell, ingen befintlig rörs. Ingenting läser
-- raderna förrän koden som skriver dem är utrullad, och en tom tabell betyder
-- bara "inget minne ännu" — leveransen beter sig då exakt som före
-- migrationen. Går att backa genom att fälla tabellen.

CREATE TABLE "DeliveredStory" (
  "id"          TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  "companyKey"  TEXT NOT NULL,
  "companyName" TEXT NOT NULL,
  "title"       TEXT NOT NULL,
  "url"         TEXT NOT NULL,
  "section"     TEXT NOT NULL,
  "deliveryId"  TEXT NOT NULL,
  "deliveredAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DeliveredStory_pkey" PRIMARY KEY ("id")
);

-- Omkörningsspärren: samma leverans skriver samma adress en gång.
CREATE UNIQUE INDEX "DeliveredStory_deliveryId_url_key"
  ON "DeliveredStory" ("deliveryId", "url");

-- Leveransens läsfråga ("vad har mottagaren fått de senaste 14 dagarna").
CREATE INDEX "DeliveredStory_userId_deliveredAt_idx"
  ON "DeliveredStory" ("userId", "deliveredAt");

-- Städningen, som raderar på ålder över alla mottagare.
CREATE INDEX "DeliveredStory_deliveredAt_idx"
  ON "DeliveredStory" ("deliveredAt");

-- `deliveryId` är avsiktligt en vanlig kolumn utan främmande nyckel, se
-- modellkommentaren. Kontot däremot tar sina rader med sig.
ALTER TABLE "DeliveredStory"
  ADD CONSTRAINT "DeliveredStory_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
