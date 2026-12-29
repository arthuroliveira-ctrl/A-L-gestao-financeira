# A&L Gestão Financeira

[![Testar e publicar](https://github.com/arthuroliveira-ctrl/A-L-gestao-financeira/actions/workflows/deploy.yml/badge.svg)](https://github.com/arthuroliveira-ctrl/A-L-gestao-financeira/actions/workflows/deploy.yml)

Português | [English](README.en.md)

Gestão e planejamento financeiro para um casal: cada pessoa vê o que é seu, o que é do outro e a soma dos dois.

**[Abrir a demonstração](https://arthuroliveira-ctrl.github.io/A-L-gestao-financeira/?demo)**: não precisa de login. Os dados são fictícios e ficam só no navegador.

<p>
  <img src="docs/painel-nos.png" width="240" alt="Painel do casal, com a soma dos dois e a parte de cada um">
  <img src="docs/despesas.png" width="240" alt="Lista de despesas no tema escuro">
  <img src="docs/meta.png" width="240" alt="Plano da meta do casal, em cinco passos">
</p>

<img src="docs/computador.png" width="740" alt="Painel individual no computador, no tema escuro">

## O problema

Um casal que divide contas costuma ter duas dificuldades: saber quanto cada um gastou de verdade e planejar uma meta em conjunto. Somar duas planilhas conta duas vezes o que foi dividido, e quem pagou o aluguel parece gastar mais do que gasta.

Aqui, uma despesa dividida é um lançamento só. Na visão de cada pessoa entra apenas a parte dela; na visão "Nós", o total aparece uma vez.

## O que faz

- **Três visões:** Eu, parceiro (só leitura) e Nós.
- **Receitas e despesas** por categoria, com recorrência mensal que não duplica.
- **Divisão de contas**, meio a meio ou com outros valores, e acerto de quem deve a quem.
- **Investimentos**, com saldo atualizado à mão e resgates.
- **Metas com plano:** quanto guardar por mês, em que dia, onde aplicar e quando revisar. Compara poupança, Tesouro Selic, CDB e LCI/LCA pelo valor líquido, com taxas do Banco Central.
- **Exportação em CSV**, pronta para o Excel em português.
- Temas claro e escuro, navegação por teclado e instalação no celular.

As simulações são educativas e não são recomendação de investimento.

## Arquitetura

HTML, CSS e JavaScript puros (ES modules), sem framework e sem etapa de build. O navegador fala direto com o Supabase, e **quem decide o que cada um pode ver ou alterar é o banco**.

```mermaid
flowchart LR
  N["Navegador"] -->|"login Google"| A["Supabase Auth"]
  N -->|"consultas"| P["Postgres + RLS"]
  G["GitHub Actions"] -->|"testa e publica"| H["GitHub Pages"]
  H --> N
  B["Banco Central (SGS)"] -->|"taxas, 1x por dia"| G
  G -->|"grava as taxas"| P
```

| Pasta | Conteúdo |
|---|---|
| `site/js/` | Regras puras (`money`, `dates`, `summary`, `plan`), acesso a dados (`data`) e navegação |
| `site/js/views/` | Telas e formulários |
| `supabase/` | Tabelas, funções e permissões (`schema.sql` e `migrations/`) |
| `scripts/` | Servidor local, coleta de taxas e imagens do README |
| `tests/` | Regras, permissões e telas |

## Modelo de dados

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

- Dinheiro é sempre um inteiro em centavos.
- A despesa guarda o total e a parte do parceiro. A parte de quem pagou é a diferença, então a soma sempre fecha.
- O acerto é um registro à parte: não vira receita nem despesa.

## Segurança

- **Tudo negado por padrão.** Toda tabela tem Row Level Security, e cada permissão é explícita.
- **Só dois e-mails entram.** A lista é conferida em `auth.users` a cada consulta, não no token, então retirar alguém vale na hora. Quem está fora consegue se autenticar no Google, mas não lê nem grava nada.
- **Permissão por coluna.** O app não consegue trocar o dono de um lançamento nem marcar uma despesa como acertada por fora da função do banco.
- **Chave secreta só no GitHub Actions Secrets.** O `config.js` tem apenas a URL e a chave pública.
- **Navegador:** Content Security Policy restritiva, bibliotecas com versão fixa e hash de integridade, e nenhum texto de usuário vira HTML.
- **Demonstração isolada:** usa dados em memória e não faz nenhuma requisição ao banco.

Os testes simulam os dois usuários e um terceiro, e comprovam essas regras.

## Rodar no computador

Requer Node 24 e, para os testes de tela, o Google Chrome.

```bash
npm install
npm test
npm start    # http://localhost:5173/al-gestao-financeira/?demo
```

O Node só é usado para testar e servir localmente. Os testes de tela rodam no Chrome contra um Postgres em WebAssembly com o schema real, então valem as mesmas permissões da produção.

## Configurar do zero

1. **Supabase:** crie um projeto e rode `supabase/schema.sql` no SQL Editor e, em seguida, os arquivos de `supabase/migrations/` em ordem. Depois rode `supabase/seed.example.sql`, trocando os e-mails fictícios pelos dois reais direto no editor.
2. **Google Cloud:** crie um cliente OAuth do tipo aplicativo da Web. A URI de redirecionamento é `https://SEU-PROJETO.supabase.co/auth/v1/callback`.
3. **Supabase Auth:** ative o provedor Google e desative o provedor Email. Em URL Configuration, cadastre a URL do GitHub Pages e `http://localhost:5173/al-gestao-financeira/`.
4. **Front:** preencha `site/js/config.js` com a URL e a chave pública (modelo em `config.example.js`).
5. **GitHub:** em Settings > Pages, escolha GitHub Actions como fonte. Em Settings > Secrets and variables > Actions, crie `SUPABASE_SECRET_KEY`.

## Outras decisões

- **Divisão de despesas.** O banco guarda o total e a parte do parceiro. A parte de quem pagou é a diferença, então a soma sempre fecha. Despesa já acertada não muda de valor até o acerto ser desfeito por quem recebeu.
- **Metade com centavo ímpar.** O centavo que sobra fica com quem pagou.
- **Acerto.** O saldo soma as despesas divididas de todos os meses. Se ele mudar entre abrir a tela e confirmar, o banco recusa o acerto.
- **Categorias dos dois.** Cada pessoa tem as suas. Nas somas, as de mesmo nome viram uma só; renomear só de um lado separa as duas.
- **Recorrência.** Cada mês gera um lançamento próprio, até o mês atual. Editar um mês não altera os outros, e um mês apagado não volta.
- **Sobra do mês.** Receitas menos despesas e menos o que foi investido no mês. Lançamentos com data futura dentro do mês já contam.
- **Investimentos.** O painel conta o aporte, não o saldo. O saldo é atualizado à mão. O resgate desconta do investido no mês e volta para a sobra, sem virar receita; ele e o novo saldo são gravados juntos por uma função do banco.
- **Parar de repetir.** Encerra a regra no mês atual. O que já foi lançado continua.
- **Categorias.** São arquivadas, nunca apagadas, para não perder o histórico. A cor segue a posição da categoria, então não muda de um mês para o outro.
- **Testes de tela.** Rodam no Chrome contra um Postgres com o schema real, então valem as mesmas permissões da produção.
- **Plano da meta.** As contas ficam em `site/js/plan.js` e as regras (faixas do IR, produtos, prazos) em `site/js/finance-config.js`. O alvo é líquido: o imposto é calculado aporte por aporte. Mês de 30 dias para a idade do aporte, o que nunca favorece o resultado.
- **Escolha do investimento.** Regra fixa, sem IA: LCI/LCA só entra a partir de 12 meses, por causa da carência. Entre as opções restantes, vence a de menor aporte (ou menor prazo).
- **Aporte em meta não muda a sobra.** Ele registra progresso. Só o que é lançado em Investir desconta da sobra, para nada ser contado duas vezes.
- **Metas do casal.** Os dois editam. Só quem criou apaga, e apenas se não houver aportes.
- **Taxas.** A série 432 (Selic) traz uma data de referência futura. Por isso, a idade da taxa é medida por `fetched_at`, a data da coleta.
- **Dependências do navegador.** O supabase-js e o Chart.js vêm do CDN com versão fixa e hash de integridade. A fonte Inter é servida pelo próprio site.
- **Demonstração.** Imita em memória só o que o app usa do Supabase. As taxas são de um dia fixo e aparecem marcadas como exemplo.

## Se as taxas pararem de atualizar

O GitHub desativa agendamentos após 60 dias sem atividade no repositório. Abra a aba **Actions**, escolha **Atualizar taxas**, clique em **Enable workflow** e depois em **Run workflow**.
