import { companyMatchKey } from "@/lib/import/normalizeCompanyName";
import { sourceDomainOf } from "@/lib/news/reportPolicy";

/**
 * Kopian av vad användaren såg när hen rapporterade.
 *
 * **Egen fil och inte en funktion i `reportPolicy`**, av ett skäl som bara
 * syns i bygget: `reportPolicy` importeras av `ReportButton`, som är en
 * klientkomponent, och allt den filen importerar följer med ut i webbläsaren.
 * `companyMatchKey` drar med sig `normalizeCompanyName` och `companyQuery` —
 * nio kilobyte ordlistor och regexar som ingen webbläsare har någon nytta av,
 * eftersom nyckeln bara ska beräknas på servern strax innan raden sparas.
 */
export interface ReportSnapshot {
  articleUrl: string;
  articleTitle: string;
  sourceDomain: string | null;
  companyName: string;
  subjectKey: string | null;
}

export function buildSnapshot(item: {
  url: string;
  title: string;
  companyName: string;
}): ReportSnapshot {
  const key = companyMatchKey(item.companyName);

  return {
    articleUrl: item.url,
    articleTitle: item.title,
    sourceDomain: sourceDomainOf(item.url),
    companyName: item.companyName,
    // Tom nyckel lagras som null: `companyMatchKey` kan returnera "" för ett
    // namn som bara består av bolagsform, och en tom sträng i en
    // grupperingskolumn slår ihop allt som inte gick att tolka till en enda
    // stor, meningslös hög.
    subjectKey: key.length > 0 ? key : null,
  };
}
