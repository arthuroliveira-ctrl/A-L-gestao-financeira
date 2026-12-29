// Plano da meta. Contas puras: entram centavos e taxas, saem centavos e meses.
// Aportes no fim de cada mês; o que já está guardado conta como aplicado hoje.
import { DAYS_PER_MONTH, INCOME_TAX, MAX_MONTHS, MIN_MONTHS_WITHOUT_LIQUIDITY, PRODUCTS, SERIES } from './finance-config.js';

const WORKDAYS = 252;
export const annualToMonthly = (percent) => (1 + percent / 100) ** (1 / 12) - 1;
// "90% do CDI" incide sobre a taxa de cada dia útil, por isso rende um pouco menos que 0,9 x CDI ao ano.
export function cdiPortion(cdiPercent, portion) {
  const daily = (1 + cdiPercent / 100) ** (1 / WORKDAYS) - 1;
  return ((1 + (daily * portion) / 100) ** WORKDAYS - 1) * 100;
}
export const taxRate = (months) => INCOME_TAX.find((b) => months * DAYS_PER_MONTH <= b.upToDays).rate;

const growth = (i, months) => (1 + i) ** months - 1;
// Quanto vale, líquido, cada R$ 1 aplicado por tantos meses.
const netFactor = (i, taxed, months) => 1 + growth(i, months) * (taxed ? 1 - taxRate(months) : 1);
function netFactors(i, taxed, n) {
  let total = 0;
  for (let age = 0; age < n; age++) total += netFactor(i, taxed, age);
  return total;
}

// Sem imposto, equivale a PMT = (FV - PV*(1+i)^n) * i / ((1+i)^n - 1). Com imposto, cada aporte
// tem a própria alíquota, mas o líquido continua proporcional ao aporte: basta dividir.
export function requiredPayment({ target, pv, n, i, taxed }) {
  const missing = target - pv * netFactor(i, taxed, n);
  return missing <= 0 || pv >= target ? 0 : Math.round(missing / netFactors(i, taxed, n));
}

export function requiredMonths({ target, pv, pmt, i, taxed }) {
  if (pv >= target) return 0;
  let factors = 0;
  for (let n = 1; n <= MAX_MONTHS; n++) {
    factors += netFactor(i, taxed, n - 1);
    // Tolerância de meio centavo por aporte: o arredondamento não pode custar um mês.
    if (pv * netFactor(i, taxed, n) + pmt * factors >= target - n / 2) return n;
  }
  return null;
}

export function simulate({ pv, pmt, n, i, taxed }) {
  let gross = 0;
  let tax = 0;
  const add = (amount, age) => {
    const earned = amount * growth(i, age);
    gross += earned;
    if (taxed) tax += earned * taxRate(age);
  };
  add(pv, n);
  for (let age = 0; age < n; age++) add(pmt, age);
  const deposited = pv + pmt * n;
  gross = Math.round(gross);
  tax = Math.round(tax);
  return { deposited, gross, tax, net: deposited + gross - tax };
}

// `rates`: { 432: { value }, ... }. Produto sem taxa salva fica de fora.
export function productsFrom(rates, lciPercent) {
  return PRODUCTS.flatMap((product) => {
    const rate = rates[SERIES[product.source]];
    if (!rate) return [];
    const value = Number(rate.value);
    const portion = product.cdi === 'custom' ? lciPercent : product.cdi;
    const i = product.source === 'savings' ? value / 100 : annualToMonthly(portion ? cdiPortion(value, portion) : value);
    return [{ ...product, i }];
  });
}
const NO_YIELD = { id: 'sem_rendimento', name: 'Sem rendimento', i: 0, taxed: false, liquid: true };

// Regra: sem liquidez só entra em prazo longo; entre os que sobram, menos meses,
// depois menor aporte, depois maior valor líquido.
export function recommend(rows) {
  const able = rows.filter((r) => r.n !== null && (r.liquid || r.n >= MIN_MONTHS_WITHOUT_LIQUIDITY));
  return [...able].sort((a, b) => a.n - b.n || a.pmt - b.pmt || b.net - a.net)[0] ?? null;
}

export function buildPlan(goal, { before, thisMonth, remaining }, products) {
  const list = products.length ? products : [NO_YIELD];
  const target = goal.target_cents;
  const compute = (pv, months) => {
    const rows = list.map((product) => {
      const base = { target, pv, i: product.i, taxed: product.taxed };
      const n = goal.monthly_cents ? requiredMonths({ ...base, pmt: goal.monthly_cents }) : months;
      const pmt = goal.monthly_cents ?? requiredPayment({ ...base, n });
      return { ...product, n, pmt, ...(n !== null && simulate({ ...base, pmt, n })) };
    });
    return { pv, rows, best: recommend(rows) };
  };
  const now = compute(before, remaining);
  const due = now.best?.pmt ?? goal.monthly_cents ?? 0;
  // Aporte do mês completo: ele vira saldo e a conta recomeça no mês que vem.
  const paid = thisMonth > 0 && thisMonth >= due;
  if (paid && (goal.monthly_cents || remaining > 1)) return { ...compute(before + thisMonth, remaining - 1), paid, dueNow: 0 };
  return { ...now, paid, dueNow: Math.max(0, due - thisMonth) };
}

const weights = (division, incomes) => {
  const total = incomes.reduce((a, b) => a + b, 0);
  return incomes.map((income) => (division === 'income' && total > 0 ? income / total : 1 / incomes.length));
};
export function splitPayment(total, division, incomes) {
  if (incomes.length === 1) return [total];
  const first = Math.round(total * weights(division, incomes)[0]);
  return [first, total - first];
}
// Maior aporte total em que a parte de cada um cabe na própria sobra.
export function capacity(lefts, division, incomes) {
  const share = weights(division, incomes);
  return Math.max(0, Math.floor(Math.min(...lefts.map((left, i) => (share[i] > 0 ? left / share[i] : Infinity)))));
}
