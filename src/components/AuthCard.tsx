import Link from "next/link";
import {
  ALERT_ERROR,
  ALERT_NOTICE,
  BTN_PRIMARY,
  INPUT,
  TEXT_LINK,
} from "@/components/ui";

/**
 * Ramen kring inloggning, registrering, verifiering och återställning.
 *
 * Fyra sidor med samma kort betyder annars fyra kopior av samma klasslista, och
 * den sortens kopia glider isär vid första ändringen. Att de ser *identiska* ut
 * spelar dessutom roll här mer än vanligt: sidorna nås från mejl, och en sida
 * som ser lite annorlunda ut än den man väntade sig är precis vad man ska
 * misstänka i ett nätfiskeförsök.
 */

interface AuthCardProps {
  rubrik: string;
  /** ReactNode och inte string: kvitton behöver kunna feta t.ex. adressen. */
  ingress?: React.ReactNode;
  children: React.ReactNode;
}

export function AuthCard({ rubrik, ingress, children }: AuthCardProps) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center bg-papper px-6 py-16">
      {/* Ordmärket står utanför kortet, som tidningens flagga ovanför sidan,
          och är samtidigt vägen tillbaka till startsidan. */}
      <Link
        href="/"
        className="mb-8 rounded-sm text-lg font-semibold tracking-tight text-ink"
      >
        Kundnytt<span className="text-hav">.</span>
      </Link>
      <main className="w-full max-w-md rounded-2xl bg-ark p-8 shadow-lyft sm:p-10">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {rubrik}
        </h1>
        {ingress ? (
          <p className="mt-2 text-sm leading-relaxed text-ink-mild">
            {ingress}
          </p>
        ) : null}
        {children}
      </main>
    </div>
  );
}

export function AuthError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className={`mt-6 ${ALERT_ERROR}`}>
      {children}
    </p>
  );
}

export function AuthNotice({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className={`mt-6 ${ALERT_NOTICE}`}>
      {children}
    </p>
  );
}

export const AUTH_INPUT = `mt-2 ${INPUT}`;

export const AUTH_BUTTON = `${BTN_PRIMARY} w-full`;

export function AuthField({
  namn,
  etikett,
  typ,
  autoComplete,
  placeholder,
  hjalptext,
  id,
  defaultValue,
  inputMode,
  maxLength,
  pattern,
}: {
  namn: string;
  etikett: string;
  typ: string;
  autoComplete: string;
  placeholder?: string;
  hjalptext?: string;
  /**
   * Sätts när samma `name` förekommer i flera formulär på sidan — id:t måste
   * vara unikt även om fältnamnet inte är det. Utan värde används `namn`.
   */
  id?: string;
  /** Förifyller fältet, t.ex. adressen som skickades in på föregående steg. */
  defaultValue?: string;
  /** T.ex. "numeric" för verifieringskoden — mobilens tangentbord byter läge. */
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  maxLength?: number;
  pattern?: string;
}) {
  const faltId = id ?? namn;
  // Hjälptexten kopplas till fältet med aria-describedby, annars läses den
  // aldrig upp av en skärmläsare som står i inputen.
  const hjalptextId = hjalptext ? `${faltId}-hjalptext` : undefined;

  return (
    <div>
      <label htmlFor={faltId} className="block text-sm font-medium text-ink">
        {etikett}
      </label>
      <input
        id={faltId}
        name={namn}
        type={typ}
        required
        autoComplete={autoComplete}
        placeholder={placeholder}
        defaultValue={defaultValue}
        inputMode={inputMode}
        maxLength={maxLength}
        pattern={pattern}
        aria-describedby={hjalptextId}
        className={AUTH_INPUT}
      />
      {hjalptext ? (
        <p id={hjalptextId} className="mt-1.5 text-xs leading-relaxed text-ink-svag">
          {hjalptext}
        </p>
      ) : null}
    </div>
  );
}

export function AuthFooterLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={TEXT_LINK}>
      {children}
    </Link>
  );
}
