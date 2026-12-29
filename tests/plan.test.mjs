import { test } from 'node:test';
import assert from 'node:assert/strict';
import { annualToMonthly, buildPlan, capacity, cdiPortion, productsFrom, recommend, requiredMonths, requiredPayment, simulate, splitPayment, taxRate } from '../site/js/plan.js';

const FREE = { i: 0, taxed: false };

test('obrigatório: R$ 10.000 em 12 meses com taxa zero = R$ 833,33 por mês', () => {
  assert.equal(requiredPayment({ target: 1000000, pv: 0, n: 12, ...FREE }), 83333);
});

test('obrigatório: 1% ao mês sem imposto = R$ 788,49 por mês', () => {
  assert.equal(requiredPayment({ target: 1000000, pv: 0, n: 12, i: 0.01, taxed: false }), 78849);
});

test('sem imposto, bate com a fórmula fechada, com valor já guardado', () => {
  const [FV, PV, i, n] = [1000000, 200000, 0.011, 18];
  const pow = (1 + i) ** n;
  assert.equal(requiredPayment({ target: FV, pv: PV, n, i, taxed: false }), Math.round(((FV - PV * pow) * i) / (pow - 1)));
});

test('meta já atingida, ou que chega sozinha com o rendimento, pede zero', () => {
  assert.equal(requiredPayment({ target: 1000, pv: 1000, n: 5, ...FREE }), 0);
  assert.equal(requiredPayment({ target: 101000, pv: 100000, n: 12, i: 0.01, taxed: false }), 0);
});

test('faixas do imposto de renda, por idade em meses de 30 dias', () => {
  assert.deepEqual([0, 6, 7, 12, 13, 24, 25].map(taxRate), [0.225, 0.225, 0.2, 0.2, 0.175, 0.175, 0.15]);
});

test('imposto é calculado aporte por aporte', () => {
  // 2 aportes de 1.000,00: o do mês 1 rende 1 mês; o do mês 2, nenhum. Já guardado rende os 2 meses.
  const r = simulate({ pv: 100000, pmt: 100000, n: 2, i: 0.1, taxed: true });
  const gross = 21000 + 10000;
  assert.deepEqual(r, { deposited: 300000, gross, tax: Math.round(gross * 0.225), net: 300000 + gross - Math.round(gross * 0.225) });
});

test('o alvo é o valor líquido: o aporte calculado chega lá depois do imposto', () => {
  for (const n of [1, 5, 12, 13, 25, 60]) {
    const base = { pv: 50000, n, i: 0.0108, taxed: true };
    const pmt = requiredPayment({ target: 5000000, ...base });
    const { net } = simulate({ ...base, pmt });
    assert.ok(Math.abs(net - 5000000) <= n + 2, `${n} meses: ${net}`);
  }
});

test('prazo para um aporte fixo', () => {
  assert.equal(requiredMonths({ target: 1000000, pv: 0, pmt: 83333, ...FREE }), 12); // centavos de arredondamento não viram 13
  assert.equal(requiredMonths({ target: 1000000, pv: 0, pmt: 80000, ...FREE }), 13);
  assert.equal(requiredMonths({ target: 1000, pv: 1000, pmt: 1, ...FREE }), 0);
  assert.equal(requiredMonths({ target: 100000000, pv: 0, pmt: 1, ...FREE }), null);
});

test('taxas: anual para mensal e percentual do CDI', () => {
  assert.ok(Math.abs((1 + annualToMonthly(13.65)) ** 12 - 1.1365) < 1e-12);
  assert.ok(Math.abs(cdiPortion(13.65, 100) - 13.65) < 1e-9);
  assert.ok(cdiPortion(13.65, 90) < 13.65 * 0.9 && cdiPortion(13.65, 90) > 12);
});

const rates = { 432: { value: 13.75 }, 4389: { value: 13.65 }, 195: { value: 0.6714 } };
test('produtos saem das taxas salvas; sem a taxa, o produto não aparece', () => {
  assert.deepEqual(productsFrom(rates, 90).map((p) => [p.id, p.taxed]), [['poupanca', false], ['tesouro_selic', true], ['cdb', true], ['lci_lca', false]]);
  assert.ok(Math.abs(productsFrom(rates, 90)[0].i - 0.006714) < 1e-12); // já vem ao mês
  assert.deepEqual(productsFrom({ 195: { value: 0.5 } }, 90).map((p) => p.id), ['poupanca']);
});

test('recomendação: prazo curto exige liquidez; no longo vale o líquido', () => {
  const goal = { target_cents: 1000000, term_months: 6 };
  const plan = (term, monthly = null) => buildPlan({ ...goal, term_months: term, monthly_cents: monthly }, { before: 0, thisMonth: 0, remaining: term }, productsFrom(rates, 90));
  assert.equal(plan(6).best.id, 'tesouro_selic');
  assert.equal(plan(24).best.id, 'lci_lca');
  assert.equal(recommend([], 12), null);
  const monthly = plan(null, 50000);
  assert.ok(monthly.best.n < 20 && monthly.best.pmt === 50000);
});

test('aporte do mês já feito: o plano passa a contar do mês seguinte', () => {
  const goal = { target_cents: 1200000, term_months: 12, monthly_cents: null };
  const open = buildPlan(goal, { before: 0, thisMonth: 40000, remaining: 12 }, []);
  assert.equal(open.best.pmt, 100000); // sem taxas, simula sem rendimento
  assert.equal(open.dueNow, 60000);
  const paid = buildPlan(goal, { before: 0, thisMonth: 100000, remaining: 12 }, []);
  assert.deepEqual([paid.dueNow, paid.best.n, paid.best.pmt], [0, 11, 100000]);
});

test('divisão do casal fecha o total', () => {
  assert.deepEqual(splitPayment(10001, 'equal', [1, 9]), [5001, 5000]);
  assert.deepEqual(splitPayment(10000, 'income', [300000, 100000]), [7500, 2500]);
  assert.deepEqual(splitPayment(10000, 'income', [0, 0]), [5000, 5000]); // sem renda lançada, meio a meio
});

test('capacidade respeita quem tem menos folga', () => {
  assert.equal(capacity([30000, 100000], 'equal', [1, 1]), 60000);
  assert.equal(capacity([75000, 10000], 'income', [300000, 100000]), 40000);
  assert.equal(capacity([-5, 100], 'equal', [1, 1]), 0);
  assert.equal(capacity([5000], 'equal', [1]), 5000);
});
