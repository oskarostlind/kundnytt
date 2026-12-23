-- Utfallet i en upphandling: vann, förlorade eller okänt.
--
-- **Enbart tillägg.** En ny enumtyp och en nullbar kolumn utan default:
-- varje befintlig rad får NULL ("inte klassad än"), ingen data skrivs om,
-- inget index byggs om. Kod som inte känner till kolumnen läser och skriver
-- tabellen precis som förut — Prisma-klienten väljer sina kolumner uttryckligen
-- och en INSERT utan "outcome" ger NULL. Den kan alltså köras av
-- `migrate deploy` medan den gamla koden fortfarande är i drift.
--
-- Backas genom att fälla kolumnen och typen.
CREATE TYPE "ProcurementOutcome" AS ENUM ('WON', 'LOST', 'UNKNOWN');

ALTER TABLE "ProcurementNotice" ADD COLUMN "outcome" "ProcurementOutcome";
