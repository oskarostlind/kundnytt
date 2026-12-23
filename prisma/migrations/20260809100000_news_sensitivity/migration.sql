-- CreateEnum
CREATE TYPE "NewsSensitivity" AS ENUM ('STRICT', 'BALANCED', 'OPEN');

-- AlterTable
-- Icke-nullbar med default på kontot: varje användare har alltid ett förval.
-- `BALANCED` är beteendet som gällde innan inställningen fanns, så ingen
-- användares morgonmejl förändras av själva migrationen.
ALTER TABLE "User" ADD COLUMN "newsSensitivity" "NewsSensitivity" NOT NULL DEFAULT 'BALANCED';

-- AlterTable
-- Nullbar utan default på bolaget, och det är avsiktligt: null betyder "följ
-- kontots förval". Hade kolumnen fått ett default hade varje befintlig
-- bevakning låsts vid dagens nivå, och en senare ändring av förvalet hade
-- tyst inte fått genomslag någonstans.
ALTER TABLE "Company" ADD COLUMN "newsSensitivity" "NewsSensitivity";
