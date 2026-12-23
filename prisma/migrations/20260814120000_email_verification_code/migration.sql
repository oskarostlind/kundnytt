-- Sexsiffrig engångskod som primär väg att bekräfta adressen: karantänfilter hos B2B-mottagare håller kvar länkmejl utan att någon
-- ser ett larm. En kod går att skriva av för hand, en fångad länk går inte.
--
-- Nullbar och på samma rad som tokenHash: koden och länken är samma
-- bekräftelse, bara två sätt att lösa in den. Befintliga rader (och
-- PASSWORD_RESET/EMAIL_CHANGE, som fortsätter vara länk-bara) har NULL här.
ALTER TABLE "AuthToken" ADD COLUMN "codeHash" TEXT;
