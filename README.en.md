# A&L Gestão Financeira

[![Testar e publicar](https://github.com/arthuroliveira-ctrl/A-L-gestao-financeira/actions/workflows/deploy.yml/badge.svg)](https://github.com/arthuroliveira-ctrl/A-L-gestao-financeira/actions/workflows/deploy.yml)

[Português](README.md) | English

Personal finance for a couple: each person sees their own money, their partner's, and the two combined. The app itself is in Brazilian Portuguese.

**[Open the demo](https://arthuroliveira-ctrl.github.io/A-L-gestao-financeira/?demo)**: no login needed. The data is fictional and stays in your browser.

<p>
  <img src="docs/painel-nos.png" width="240" alt="Couple dashboard with the combined total and each share">
  <img src="docs/despesas.png" width="240" alt="Expense list in dark theme">
  <img src="docs/meta.png" width="240" alt="Five-step plan for a shared goal">
</p>

<img src="docs/computador.png" width="740" alt="Individual dashboard on desktop, dark theme">

## The problem

Couples who split bills tend to struggle with two things: knowing what each person really spent, and planning a goal together. Adding up two spreadsheets counts shared bills twice, and whoever pays the rent looks like the bigger spender.

Here, a shared expense is a single record. Each person's view includes only their share; the "Nós" (Us) view shows the full amount once.

## What it does

- **Three views:** me, partner (read-only) and us.
- **Income and expenses** by category, with monthly recurrences that never duplicate.
- **Bill splitting**, evenly or by custom amounts, and a running balance of who owes whom.
- **Investments**, with manually updated balances and withdrawals.
- **Goals with a plan:** how much to save each month, on which day, where to invest and when to review. It compares four common Brazilian fixed-income options by net return, using Central Bank rates.
- **CSV export**, formatted for Brazilian spreadsheets.
- Light and dark themes, keyboard navigation, and installable on phones.

Simulations are educational and are not investment advice.

## Architecture

Plain HTML, CSS and JavaScript (ES modules), with no framework and no build step. The browser talks directly to Supabase, and **the database decides what each person can see or change**.

```mermaid
flowchart LR
  N["Browser"] -->|"Google login"| A["Supabase Auth"]
  N -->|"queries"| P["Postgres + RLS"]
  G["GitHub Actions"] -->|"tests and deploys"| H["GitHub Pages"]
  H --> N
  B["Central Bank of Brazil"] -->|"rates, once a day"| G
  G -->|"stores the rates"| P
```

| Folder | Contents |
|---|---|
| `site/js/` | Pure logic (`money`, `dates`, `summary`, `plan`), data access (`data`) and routing |
| `site/js/views/` | Screens and forms |
| `supabase/` | Tables, functions and permissions (`schema.sql` and `migrations/`) |
| `scripts/` | Local server, rate collector and README screenshots |
| `tests/` | Logic, permissions and screens |

## Data model

```mermaid
erDiagram
  profiles ||--o| couple_members : ""
  couples ||--|{ couple_members : ""
  profiles ||--o{ categories : ""
  profiles ||--o{ recurrences : ""
  profiles ||--o{ incomes : ""
  profiles ||--o{ expenses : ""
  categories ||--o{ expenses : ""
  recurrences ||--o{ incomes : ""
  recurrences ||--o{ expenses : ""
  settlements |o--o{ expenses : ""
  profiles ||--o{ investments : ""
  profiles ||--o{ goals : ""
  couples |o--o{ goals : ""
  investments ||--o{ investment_withdrawals : ""
  goals ||--o{ goal_contributions : ""
  rates
```

- Money is always an integer number of cents.
- An expense stores the total and the partner's share. The payer's share is the difference, so the parts always add up.
- Settling up is a separate record: it is neither income nor expense.

## Security

- **Denied by default.** Every table has Row Level Security, and every permission is explicit.
- **Only two emails get in.** The list is checked against `auth.users` on every query, not read from the token, so removing someone takes effect immediately. Anyone else can authenticate with Google but cannot read or write anything.
- **Column-level grants.** The app cannot change who owns a record, or mark an expense as settled outside the database function.
- **The secret key lives only in GitHub Actions Secrets.** `config.js` holds just the URL and the public key.
- **Browser:** strict Content Security Policy, libraries pinned with integrity hashes, and user text never becomes HTML.
- **Isolated demo:** it runs on in-memory data and never calls the database.

The test suite simulates both users and an outsider to prove these rules.

## The goal plan

- The target is the **net** amount. Income tax is computed deposit by deposit, according to the age of each one.
- The suggestion follows fixed, visible rules (term, liquidity, net return), with no generative AI.
- If the deposit does not fit the month's surplus, the app shows a realistic term instead.

The math lives in [`site/js/plan.js`](site/js/plan.js) and the rules in [`site/js/finance-config.js`](site/js/finance-config.js).

## Run it locally

Requires Node 24 and, for the screen tests, Google Chrome.

```bash
npm install
npm test
npm start    # http://localhost:5173/al-gestao-financeira/?demo
```

Node is only used for testing and local serving. Screen tests run in Chrome against a WebAssembly Postgres loaded with the real schema, so production permissions apply.

To set up your own instance, follow the [Portuguese setup guide](README.md#configurar-do-zero).
