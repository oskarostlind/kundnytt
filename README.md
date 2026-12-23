![Kundnytt](docs/readme/banner.webp)

# Kundnytt

A morning email for account managers. Add the companies you work with, and get an email when something happens to them: acquisitions, bankruptcies, expansions, hiring or public contracts.

[kundnytt.se](https://www.kundnytt.se)

> This is the public version of the code. The filter tests are built from real emails, so they are kept in a private repository.

The point is coverage of Swedish local and trade press, which the large news APIs mostly miss.

## How it works

```mermaid
flowchart LR
  A[Google News, Bing News<br>job ads, public procurement] --> B[Night: collect]
  B --> C[Filter and deduplicate]
  C --> D[(PostgreSQL)]
  D --> E[Morning: one email<br>per user]
```

- **Collecting is a queue, not one big job.** Small batches run every other minute through the night, which keeps the request rate low enough for the sources. [`src/lib/ingest`](src/lib/ingest)
- **Collecting and emailing are separate.** A source that hangs cannot delay the email, and a failed email cannot stop the collecting. [`src/lib/deliver`](src/lib/deliver)
- **Silence is treated as an error.** A source that answers "200 OK" with nothing in it looks like a day without news, so it triggers an alert. [`src/lib/search/sourceHealth.ts`](src/lib/search/sourceHealth.ts)
- **One event, one item.** Five newspapers writing about the same thing are grouped in the email, even in different languages. [`src/lib/search/clusterEvents.ts`](src/lib/search/clusterEvents.ts)
- **Company names are hard.** Many are also ordinary words, so each hit is checked before it is sent. [`src/lib/search`](src/lib/search)

## Stack

| | |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS |
| Data | PostgreSQL, Prisma 7 |
| Auth | NextAuth v5 |
| Email | React Email, Resend |
| Payments | Stripe |
| Scheduling | Vercel Cron |
| Tests | Node's built-in test runner, 49 test files in this repo |

## Run it locally

```bash
npm install
npm run db:push
npm run dev
npm test
```

You need a PostgreSQL database and `DATABASE_URL` in `.env`. Email, payments and the scheduled jobs need `RESEND_API_KEY`, `STRIPE_SECRET_KEY` and `CRON_SECRET`.
