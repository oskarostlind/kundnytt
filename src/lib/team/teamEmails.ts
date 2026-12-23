import { resolveFromAddress } from "@/lib/email/sender";
import { sendEmail } from "@/lib/email/transport";

/**
 * Inbjudningsmejlet. Samma lugna form som kontomejlen i `authEmails.ts` och
 * av samma skäl: en länk-i-mejl är nätfiskets egen form, så brevet ska
 * berätta vad som hänt, för vem, och hur länge det gäller — inte bara visa
 * en knapp.
 */

function buildText(
  teamName: string,
  inviterEmail: string,
  email: string,
  url: string,
): string {
  return [
    `Du är inbjuden till teamet ${teamName} i Kundnytt`,
    "",
    `${inviterEmail} har bjudit in dig till sitt team. Som medlem bevakar du`,
    "dina kundbolag med teamets gemensamma prenumeration — ett mejl varje",
    "morgon när något hänt.",
    `Inbjudan gäller adressen ${email} och går ut om 7 dagar.`,
    "",
    url,
    "",
    "Känner du inte igen avsändaren kan du bortse från det här mejlet —",
    "utan att länken används händer ingenting.",
    "",
    "Kundnytt — bevakning av kundbolag i svensk nyhetsmedia",
    "https://www.kundnytt.se",
  ].join("\n");
}

function buildHtml(
  teamName: string,
  inviterEmail: string,
  email: string,
  url: string,
): string {
  return `<!DOCTYPE html>
<html lang="sv">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Inbjudan till ${teamName}</title>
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
                  Du är inbjuden till teamet ${teamName}
                </h1>
                <p style="margin: 0 0 8px 0; font-size: 15px; line-height: 1.6; color: #52525b;">
                  ${inviterEmail} har bjudit in dig till sitt team. Som medlem
                  bevakar du dina kundbolag med teamets gemensamma
                  prenumeration — ett mejl varje morgon när något hänt.
                </p>
                <p style="margin: 0 0 20px 0; font-size: 15px; line-height: 1.6; color: #52525b;">
                  Inbjudan gäller adressen ${email} och går ut om 7 dagar.
                </p>
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="border-radius: 8px; background-color: #18181b;">
                      <a href="${url}" style="display: inline-block; padding: 12px 24px; font-size: 15px; font-weight: 600; color: #ffffff; text-decoration: none;">
                        Gå med i teamet
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin: 20px 0 0 0; font-size: 13px; line-height: 1.6; color: #71717a;">
                  Känner du inte igen avsändaren kan du bortse från det här
                  mejlet — utan att länken används händer ingenting.
                </p>
              </td>
            </tr>
          </table>
          <p style="margin: 16px 0 0 0; font-size: 12px; color: #a1a1aa;">
            Kundnytt — bevakning av kundbolag i svensk nyhetsmedia
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendTeamInviteEmail(
  to: string,
  teamName: string,
  inviterEmail: string,
  url: string,
): Promise<void> {
  await sendEmail({
    from: resolveFromAddress(),
    to,
    subject: `Inbjudan till teamet ${teamName} i Kundnytt`,
    html: buildHtml(teamName, inviterEmail, to, url),
    text: buildText(teamName, inviterEmail, to, url),
  });
}
