-- Bolagets egen verksamhetsbeskrivning från Bolagsverkets värdefulla
-- datamängder (`verksamhetsbeskrivning.beskrivning` i API-svaret).
--
-- **Enbart tillägg.** En nullbar kolumn utan default: varje befintlig rad får
-- NULL, alltså "inte hämtad ännu", vilket är samma språk som resten av
-- profilen talar. Migrationen är ofarlig att köra före utrullningen av koden
-- som skriver fältet, och går att backa genom att fälla kolumnen.
--
-- Fälten seat, vatRegistered och fTaxRegistered fälls INTE, trots att de nu är
-- döda: API:et har dem inte, men en kolumnfällning är oåterkallelig och de tre
-- nullbara kolumnerna kostar ingenting där de står.
ALTER TABLE "CompanyProfile"
  ADD COLUMN "businessDescription" TEXT;
