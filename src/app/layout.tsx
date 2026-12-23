import type { Metadata } from "next";
import { Geist_Mono, Schibsted_Grotesk } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

/**
 * Schibsted Grotesk är ritat för nordiska nyhetshus — ett typsnitt som
 * bokstavligen kommer från den värld tjänsten bevakar. Geist Mono behålls för
 * metadata och siffror: källrader, datum och räknare sätts i mono som ett
 * pressklipps notisrad.
 */
const schibsted = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Utan `metadataBase` måste varje URL-fält skrivas absolut, och en relativ
  // sökväg blir ett byggfel. Med den kan `opengraph-image` och canonical anges
  // som `/` och ändå bli fullständiga adresser i markupen.
  metadataBase: new URL(SITE_URL),
  // Mallen gör att undersidor slipper upprepa varumärket, och att en flik i
  // webbläsaren går att skilja från en annan.
  title: {
    default: "Kundnytt — bevaka dina kundbolag i svensk nyhetsmedia",
    template: "%s — Kundnytt",
  },
  description:
    "Få ett mejl varje morgon när bolagen du följer dyker upp i svensk lokal- och branschpress. Förvärv, konkurser, expansioner och nyrekryteringar.",
  // Canonical per sida ärver den här som bas. Utan canonical räknas
  // `/priser`, `/priser?utm_source=linkedin` och apex-varianten som tre sidor
  // med var sin tredjedel av länkvärdet — och kampanjlänkar bär alltid
  // parametrar.
  alternates: {
    canonical: "/",
  },
  // Öppen graf för när någon delar länken i Slack eller LinkedIn. Utan den
  // visas bara en naken URL.
  openGraph: {
    title: "Kundnytt — bevaka dina kundbolag i svensk nyhetsmedia",
    // Minst 100 tecken: LinkedIns Post Inspector varnar under den gränsen,
    // och kortare text får kortet att renderas med luft där brödtexten
    // skulle stått. Den förra formuleringen låg på 78.
    description:
      "Lägg in bolagen du jobbar mot och få ett mejl varje morgon när de dyker upp i svensk lokal- och branschpress — förvärv, konkurser, expansioner och ägarbyten, innan kunden hinner berätta själv.",
    url: SITE_URL,
    siteName: "Kundnytt",
    locale: "sv_SE",
    type: "website",
  },
  // `summary_large_image` i stället för Twitters standard `summary`: den
  // senare visar en liten kvadrat bredvid texten, och OG-bilden är ritad i
  // 1200×630. Fel kort beskär bort allt utom mitten.
  twitter: {
    card: "summary_large_image",
    title: "Kundnytt — bevaka dina kundbolag i svensk nyhetsmedia",
    description:
      "Lägg in bolagen du jobbar mot och få ett mejl varje morgon när de dyker upp i svensk lokal- och branschpress — förvärv, konkurser, expansioner och ägarbyten.",
  },
  robots: {
    index: true,
    follow: true,
  },
  /**
   * Ägarbeviset för Search Console.
   *
   * Ligger i koden och inte som en lös fil i `public/` eller en DNS-post av
   * två skäl. Google återtar verifieringen om beviset försvinner, och en rad
   * i rotlayouten är svårare att råka ta bort än en fil vars namn ser ut som
   * skräp. Och DNS-alternativet hade betytt att pilla i samma zon som SPF och
   * DKIM för utskicken — en felskrivning där tystar morgonmejlet, vilket är
   * hela produkten.
   *
   * Konsekvensen av att välja adressprefix framför domänproperty är att
   * egendomen bara täcker `https://www.kundnytt.se/`. Det räcker: apex
   * 301:ar hit och canonical pekar hit, så det finns ingen trafik på den
   * andra formen att förlora statistik om.
   */
  verification: {
    google: "umOjC4R3Jc7pEmSozmNaG4OiRziMl6Ov48FvKB8IxhM",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="sv"
      className={`${schibsted.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
