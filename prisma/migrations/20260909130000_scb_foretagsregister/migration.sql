-- SCB:s allmänna företagsregister: geografi.
--
-- **Enbart tillägg.** Två nullbara kolumner utan default, så varje befintlig
-- rad får NULL — alltså "inte hämtat ännu", samma språk som resten av
-- profilen talar. Ofarlig att köra före utrullningen av koden som skriver
-- dem, och går att backa genom att fälla kolumnerna.
--
-- Bara två kolumner, med flit. Juridisk form, adress, status och SNI kommer
-- redan från Bolagsverkets värdefulla datamängder; samma uppgift ur två
-- källor i två kolumner blir förr eller senare två olika sanningar. Det SCB
-- tillför är storleksklass och arbetsställen (kolumnerna finns sedan tidigare)
-- och geografin nedan: postorten säger var posten går, kommunen var bolaget
-- hör hemma.
ALTER TABLE "CompanyProfile"
  ADD COLUMN "municipality" TEXT,
  ADD COLUMN "county"       TEXT;
