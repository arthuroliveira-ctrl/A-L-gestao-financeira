# A&L Gestão Financeira

[Português](README.md) | English

A money manager for couples: what is mine, what is yours and what is ours. The app itself is in Brazilian Portuguese.

### ▶ [Try the demo](https://arthuroliveira-ctrl.github.io/A-L-gestao-financeira/?demo)

It opens in your browser, with no sign-up. Add, edit and delete anything: the data is fictional and resets when you reload the page.

<a href="https://arthuroliveira-ctrl.github.io/A-L-gestao-financeira/?demo"><img src="docs/computador.png" width="740" alt="Individual dashboard on desktop, dark theme"></a>

<p>
  <img src="docs/painel-nos.png" width="240" alt="Couple dashboard with the combined total and each share">
  <img src="docs/despesas.png" width="240" alt="Expense list in dark theme">
  <img src="docs/meta.png" width="240" alt="Five-step plan for a shared goal">
</p>

## Why it exists

Larissa and I wanted to save money together, and doing it by hand was not working. I built this system to track our income, spending and investments, and to plan our goals together.

## What it does

- **Three views:** me, partner (read-only) and us.
- **Income and expenses** by category, with monthly recurring entries.
- **Shared bills**, with a running balance of who owes whom.
- **Investments**, with balances, returns and withdrawals.
- **Goals with a plan:** how much to save each month, where to invest and when to review.

Simulations are educational and are not investment advice.

## How it was built

| Part | Technology |
|---|---|
| Front end | Plain HTML, CSS and JavaScript |
| Back end and database | Supabase (PostgreSQL), with Google login |
| Hosting and tests | GitHub Pages and GitHub Actions |
| Interest rates | Central Bank of Brazil, updated daily |

Architecture, security, data model and setup: **[technical documentation](docs/technical.en.md)**.
