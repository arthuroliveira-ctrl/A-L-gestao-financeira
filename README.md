# A&L Gestão Financeira

Gestão e planejamento financeiro para um casal: cada pessoa vê o que é seu, o que é do outro e a soma dos dois.
Projeto pessoal em construção. A versão bilíngue deste README chega na última fase.

**Stack:** HTML, CSS e JavaScript puros, Supabase (Postgres, Auth e RLS), GitHub Pages e GitHub Actions.

## Estado

- [x] Fase 1: estrutura, schema com RLS, login Google e publicação
- [x] Fase 2: receitas, despesas, categorias e painel individual
- [x] Fase 3: vínculo do casal, visões Parceiro e Nós
- [x] Fase 4: investimentos
- [x] Fase 5: metas, taxas e plano da meta
- [ ] Fase 6: acabamento, modo demonstração e README completo

## Rodar no computador

Requer Node 24 e, para os testes de tela, o Google Chrome.

```bash
npm install
npm test     # permissões (Postgres em WASM), taxas e telas
npm start    # http://localhost:5173/al-gestao-financeira/
```

O Node só é usado para testar e servir localmente. O site em `site/` não tem etapa de build.

## Configurar do zero

1. **Supabase:** crie um projeto e rode `supabase/schema.sql` no SQL Editor. Depois rode `supabase/seed.example.sql`, trocando os e-mails fictícios pelos dois reais direto no editor.
2. **Google Cloud:** crie um cliente OAuth do tipo aplicativo da Web. A URI de redirecionamento é `https://SEU-PROJETO.supabase.co/auth/v1/callback`.
3. **Supabase Auth:** ative o provedor Google e desative o provedor Email. Em URL Configuration, cadastre a URL do GitHub Pages e `http://localhost:5173/al-gestao-financeira/`.
4. **Front:** preencha `site/js/config.js` com a URL e a chave pública (modelo em `config.example.js`).
5. **GitHub:** em Settings > Pages, escolha GitHub Actions como fonte. Em Settings > Secrets and variables > Actions, crie `SUPABASE_SECRET_KEY`.

## Decisões

- **Acesso negado no banco.** Toda tabela tem RLS. A função `is_allowed()` confere o e-mail em `auth.users` a cada consulta, então retirar alguém da lista vale na hora. Quem está fora consegue se autenticar no Google, mas não lê nem grava nada.
- **No máximo duas pessoas.** Cada e-mail autorizado tem uma cor única (índigo ou coral), e só existem duas.
- **Permissão por coluna.** O app não consegue trocar o dono de um lançamento nem marcar uma despesa como acertada por fora da função `settle_up`.
- **Divisão de despesas.** O banco guarda o total e a parte do parceiro. A parte de quem pagou é a diferença, então a soma sempre fecha. Despesa já acertada não muda de valor até o acerto ser desfeito por quem recebeu.
- **Metade com centavo ímpar.** O centavo que sobra fica com quem pagou.
- **Acerto.** O saldo soma as despesas divididas de todos os meses. Se ele mudar entre abrir a tela e confirmar, o banco recusa o acerto.
- **Categorias dos dois.** Cada pessoa tem as suas. Nas somas, as de mesmo nome viram uma só; renomear só de um lado separa as duas.
- **Recorrência.** Cada mês gera um lançamento próprio, até o mês atual. Editar um mês não altera os outros, e um mês apagado não volta.
- **Sobra do mês.** Receitas menos despesas e menos o que foi investido no mês. Lançamentos com data futura dentro do mês já contam.
- **Investimentos.** O painel conta o aporte, não o saldo. O saldo é atualizado à mão, e resgates ainda não têm lançamento próprio.
- **Parar de repetir.** Encerra a regra no mês atual. O que já foi lançado continua.
- **Categorias.** São arquivadas, nunca apagadas, para não perder o histórico. A cor segue a posição da categoria, então não muda de um mês para o outro.
- **Testes de tela.** Rodam no Chrome contra um Postgres com o schema real, então valem as mesmas permissões da produção.
- **Plano da meta.** As contas ficam em `site/js/plan.js` e as regras (faixas do IR, produtos, prazos) em `site/js/finance-config.js`. O alvo é líquido: o imposto é calculado aporte por aporte. Mês de 30 dias para a idade do aporte, o que nunca favorece o resultado.
- **Escolha do investimento.** Regra fixa, sem IA: LCI/LCA só entra a partir de 12 meses, por causa da carência. Entre as opções restantes, vence a de menor aporte (ou menor prazo).
- **Aporte em meta não muda a sobra.** Ele registra progresso. Só o que é lançado em Investir desconta da sobra, para nada ser contado duas vezes.
- **Metas do casal.** Os dois editam. Só quem criou apaga, e apenas se não houver aportes.
- **Taxas.** A série 432 (Selic) traz uma data de referência futura. Por isso, a idade da taxa é medida por `fetched_at`, a data da coleta.
- **Dependências do navegador.** O supabase-js e o Chart.js vêm do CDN com versão fixa e hash de integridade. A fonte Inter é servida pelo próprio site.

## Se as taxas pararem de atualizar

O GitHub desativa agendamentos após 60 dias sem atividade no repositório. Abra a aba **Actions**, escolha **Atualizar taxas**, clique em **Enable workflow** e depois em **Run workflow**.
