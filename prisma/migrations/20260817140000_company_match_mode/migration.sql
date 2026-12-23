-- CreateEnum
CREATE TYPE "CompanyMatchMode" AS ENUM ('BRED', 'SKARPT');

-- AlterTable
-- Icke-nullbar med default på bolaget, till skillnad från newsSensitivity:
-- det finns inget kontoförval att ärva här, bara ett val per bolag. `BRED` är
-- beteendet som gällde innan inställningen fanns, så migrationen ändrar
-- ingens mejl.
ALTER TABLE "Company" ADD COLUMN "matchMode" "CompanyMatchMode" NOT NULL DEFAULT 'BRED';
