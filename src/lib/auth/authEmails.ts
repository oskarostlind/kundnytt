import { resolveAuthFromAddress } from "@/lib/email/sender";
import { sendEmail } from "@/lib/email/transport";

/**
 * Mejlen som hör till kontot: verifiering och lösenordsåterställning.
 */

interface AuthEmailContent {
  rubrik: string;
  ingress: string;
  knapp: string;
  giltighet: string;
  avslutning: string;
}

function buildText(
  content: AuthEmailContent,
  email: string,
  url: string,
): string {
  return [
    content.rubrik,
    "",
    content.ingress,
    `Kontot gäller ${email}.`,
    content.giltighet,
    "",
    url,
    "",
    content.avslutning,
    "",
    "Kundnytt — bevakning av kundbolag i svensk nyhetsmedia",
    "https://www.kundnytt.se",
  ].join("\n");
}

function buildHtml(
  content: AuthEmailContent,
  email: string,
  url: string,
): string {
  return `<!DOCTYPE html>
<html lang="sv">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${content.rubrik}</title>
  </head>
  <body style="margin: 0; padding: 32px 16px; background-color: #f4f4f5; font-family: Arial, Helvetica, sans-serif; color: #18181b;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 480px; background-color: #ffffff; border: 1px solid #e4e4e7; border-radius: 12px;">
            <tr>
              <td style="padding: 32px 28px;">
                <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #71717a;">
                  Kundnytt
                </p>
                <h1 style="margin: 0 0 12px 0; font-size: 22px; line-height: 1.3; color: #18181b;">
                  ${content.rubrik}
                </h1>
                <p style="margin: 0 0 8px 0; font-size: 15px; line-height: 1.6; color: #52525b;">
                  ${content.ingress}
                </p>
                <p style="margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #52525b;">
                  Kontot gäller <strong style="color: #18181b;">${email}</strong>.
                  ${content.giltighet}
                </p>
                <a href="${url}" style="display: inline-block; border-radius: 8px; background-color: #18181b; color: #ffffff; font-size: 14px; font-weight: 600; text-decoration: none; padding: 12px 20px;">
                  ${content.knapp}
                </a>
                <p style="margin: 24px 0 0 0; font-size: 13px; line-height: 1.6; color: #71717a;">
                  ${content.avslutning}
                </p>
                <hr style="margin: 24px 0 16px 0; border: none; border-top: 1px solid #e4e4e7;" />
                <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #a1a1aa;">
                  Kundnytt bevakar kundbolag i svensk lokal- och branschpress.
                  <a href="https://www.kundnytt.se" style="color: #71717a;">www.kundnytt.se</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function send(
  to: string,
  subject: string,
  content: AuthEmailContent,
  url: string,
): Promise<void> {
  await sendEmail({
    from: resolveAuthFromAddress(),
    to,
    subject,
    html: buildHtml(content, to, url),
    text: buildText(content, to, url),
  });
}

/**
 * Textdelen av kodmejlet. Ingen URL någonstans — se modulkommentaren för
 * varför det är hela poängen med den här mejltypen.
 */
function buildCodeText(email: string, code: string): string {
  return [
    "Bekräfta din adress",
    "",
    `Du har precis skapat ett konto hos Kundnytt med adressen ${email}, och behöver bekräfta den innan kontot kan användas.`,
    "",
    `Din kod: ${code}`,
    "",
    "Skriv in koden på sidan där du skapade kontot. Den gäller i 15 minuter och kan bara användas en gång.",
    "",
    "Har du inte skapat något konto själv behöver du inte göra något. Koden går ut av sig själv, kontot blir aldrig aktivt, och vi hör inte av oss igen.",
    "",
    "Med vänlig hälsning,",
    "Kundnytt — bevakning av kundbolag i svensk nyhetsmedia",
  ].join("\n");
}

/**
 * HTML-delen av kodmejlet. Koden är det enda att agera på — stor, i
 * monospace så att siffrorna inte går att förväxla, och utan en enda `<a>`
 * eller bar domänsträng i hela dokumentet.
 */
function buildCodeHtml(email: string, code: string): string {
  return `<!DOCTYPE html>
<html lang="sv">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Bekräfta din adress</title>
  </head>
  <body style="margin: 0; padding: 32px 16px; background-color: #f4f4f5; font-family: Arial, Helvetica, sans-serif; color: #18181b;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width: 480px; background-color: #ffffff; border: 1px solid #e4e4e7; border-radius: 12px;">
            <tr>
              <td style="padding: 32px 28px;">
                <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #71717a;">
                  Kundnytt
                </p>
                <h1 style="margin: 0 0 12px 0; font-size: 22px; line-height: 1.3; color: #18181b;">
                  Bekräfta din adress
                </h1>
                <p style="margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #52525b;">
                  Du har precis skapat ett konto hos Kundnytt med adressen
                  <strong style="color: #18181b;">${email}</strong>, och behöver
                  bekräfta den innan kontot kan användas.
                </p>
                <p style="margin: 0 0 4px 0; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: #71717a;">
                  Din kod
                </p>
                <p style="margin: 0 0 20px 0; font-size: 36px; font-weight: 700; letter-spacing: 0.14em; color: #18181b; font-family: 'Courier New', Courier, monospace;">
                  ${code}
                </p>
                <p style="margin: 0 0 20px 0; font-size: 13px; line-height: 1.6; color: #71717a;">
                  Skriv in koden på sidan där du skapade kontot. Den gäller i 15
                  minuter och kan bara användas en gång.
                </p>
                <hr style="margin: 24px 0 16px 0; border: none; border-top: 1px solid #e4e4e7;" />
                <p style="margin: 0; font-size: 12px; line-height: 1.6; color: #a1a1aa;">
                  Har du inte skapat något konto själv behöver du inte göra
                  något. Koden går ut av sig själv, kontot blir aldrig aktivt,
                  och vi hör inte av oss igen.
                </p>
                <p style="margin: 16px 0 0 0; font-size: 12px; line-height: 1.5; color: #a1a1aa;">
                  Med vänlig hälsning,<br />
                  Kundnytt — bevakning av kundbolag i svensk nyhetsmedia
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/**
 * Skickar verifieringskoden. Tar en kod, inte en URL — se modulkommentaren
 * för varför mejlet inte längre bär någon länk alls.
 */
export async function sendVerificationEmail(
  email: string,
  code: string,
): Promise<void> {
  await sendEmail({
    from: resolveAuthFromAddress(),
    to: email,
    subject: "Din verifieringskod för Kundnytt",
    html: buildCodeHtml(email, code),
    text: buildCodeText(email, code),
  });
}

export async function sendPasswordResetEmail(
  email: string,
  url: string,
): Promise<void> {
  await send(email, "Återställ ditt lösenord i Kundnytt", {
    rubrik: "Återställ ditt lösenord",
    ingress: "Någon har begärt ett nytt lösenord till ditt Kundnytt-konto.",
    knapp: "Välj nytt lösenord",
    giltighet: "Länken gäller i en timme och kan bara användas en gång.",
    avslutning:
      "Har du inte begärt det här kan du bortse från mejlet. Ditt nuvarande lösenord fortsätter gälla och ingenting har ändrats.",
  }, url);
}
