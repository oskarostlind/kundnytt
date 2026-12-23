-- Prenumeration via Stripe. Enbart tillägg — går att backa genom att nolla
-- kolumnerna. Alla fält är nullbara: befintliga konton har ingen prenumeration
-- och ska fortsätta fungera oförändrat tills de väljer en plan.

-- CreateEnum
CREATE TYPE "Plan" AS ENUM ('START', 'PROFFS');

-- AlterTable
ALTER TABLE "User"
  ADD COLUMN "plan" "Plan",
  ADD COLUMN "stripeCustomerId" TEXT,
  ADD COLUMN "stripeSubscriptionId" TEXT,
  ADD COLUMN "subscriptionStatus" TEXT,
  ADD COLUMN "currentPeriodEnd" TIMESTAMP(3),
  ADD COLUMN "campaign" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_stripeCustomerId_key" ON "User"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "User_stripeSubscriptionId_key" ON "User"("stripeSubscriptionId");
