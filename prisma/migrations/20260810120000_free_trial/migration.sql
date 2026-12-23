-- 14 dagars kortfri provperiod (se lib/billing/plans.ts).
--
-- Nya konton får trialEndsAt satt av appen vid registreringen. Befintliga
-- konton som aldrig hunnit prenumerera får sina 14 dagar från och med nu —
-- de ska inte behandlas sämre än ett konto skapat imorgon. Konton med en
-- prenumerationshistorik lämnas orörda: deras rättigheter styrs av
-- subscriptionStatus, och en avslutad prenumeration ska inte väcka en trial.
ALTER TABLE "User" ADD COLUMN "trialEndsAt" TIMESTAMP(3);

UPDATE "User"
SET "trialEndsAt" = NOW() + INTERVAL '14 days'
WHERE "subscriptionStatus" IS NULL;
