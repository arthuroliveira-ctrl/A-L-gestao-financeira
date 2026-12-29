import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, formatMoney } from '../site/js/money.js';
import { addMonths, defaultDate, monthLabel, monthOf, monthRange, monthsBetween, todayIn } from '../site/js/dates.js';
import { balance, byCategory, byCategoryAndPerson, evolution, forPerson, half, mergeCategories, monthSummary, sum } from '../site/js/summary.js';

test('lê valores digitados em centavos exatos', () => {
  const cases = { '50': 5000, '12,5': 1250, '12,50': 1250, '1.234,56': 123456, '1.234': 123400, '1234.56': 123456,
    'R$ 1.200,00': 120000, '0,01': 1, '0,29': 29, '1.000.000,00': 100000000, ' 19,99 ': 1999 };
  for (const [text, cents] of Object.entries(cases)) assert.equal(parseMoney(text), cents, text);
});

test('recusa valor vazio, zero, negativo, ambíguo ou acima do limite do banco', () => {
  for (const bad of ['', 'abc', '0', '0,00', '-5', '1,234', '1.23,4', '12,345', '1,2,3', '1.2345', '1.000.000.000,01'])
    assert.equal(parseMoney(bad), null, bad);
});

test('formata em reais', () => {
  assert.equal(formatMoney(123456).replace(/\s/g, ' '), 'R$ 1.234,56');
  assert.equal(formatMoney(-5).replace(/\s/g, ' '), '-R$ 0,05');
  assert.equal(formatMoney(-0).replace(/\s/g, ' '), 'R$ 0,00');
});

test('hoje segue o fuso de São Paulo', () => {
  assert.equal(todayIn(new Date('2027-01-01T01:30:00Z')), '2026-12-31');
  assert.equal(todayIn(new Date('2027-01-01T03:00:00Z')), '2027-01-01');
});

test('meses viram o ano', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2026-01', -1), '2025-12');
  assert.equal(addMonths('2026-03', -15), '2024-12');
  assert.deepEqual(monthRange('2026-12'), ['2026-12-01', '2027-01-01']);
  assert.equal(monthsBetween('2026-11', '2027-02'), 3);
  assert.equal(monthOf('2026-12-31'), '2026-12');
  assert.equal(monthLabel('2026-12'), 'dezembro de 2026');
});

test('data padrão: hoje no mês atual, dia 1 nos outros', () => {
  assert.equal(defaultDate('2026-12', '2026-12-29'), '2026-12-29');
  assert.equal(defaultDate('2026-10', '2026-12-29'), '2026-10-01');
});

const incomes = [{ amount_cents: 500000, occurred_on: '2026-12-05' }, { amount_cents: 400000, occurred_on: '2026-11-05' }];
const expenses = [
  { amount_cents: 140000, occurred_on: '2026-12-01', category_id: 'casa' },
  { amount_cents: 60000, occurred_on: '2026-12-31', category_id: 'lazer' },
  { amount_cents: 10000, occurred_on: '2026-11-30', category_id: 'lazer' },
];
const investments = [{ amount_cents: 100000, invested_on: '2026-12-10' }];

test('sobra do mês é receitas menos despesas e investido', () => {
  assert.deepEqual(monthSummary('2026-12', { incomes, expenses, investments }),
    { income: 500000, expense: 200000, invested: 100000, withdrawn: 0, left: 200000 });
  assert.deepEqual(monthSummary('2026-08', { incomes, expenses, investments }),
    { income: 0, expense: 0, invested: 0, withdrawn: 0, left: 0 });
});

test('gasto por categoria: só o mês, na ordem das categorias e com cor fixa', () => {
  const categories = [{ id: 'casa', name: 'Moradia' }, { id: 'saude', name: 'Saúde' }, { id: 'lazer', name: 'Lazer', archived: true }];
  assert.deepEqual(byCategory('2026-12', expenses, categories), [
    { id: 'casa', name: 'Moradia', slot: 1, total: 140000, share: 0.7 },
    { id: 'lazer', name: 'Lazer', slot: 3, total: 60000, share: 0.3 },
  ]);
  const many = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, name: `C${i}` }));
  const spent = many.map((c) => ({ amount_cents: 1, occurred_on: '2026-12-01', category_id: c.id }));
  assert.deepEqual(byCategory('2026-12', spent, many).map((c) => c.slot), [1, 2, 3, 4, 5, 6, 7, 8, 0, 0]);
});

test('evolução traz 6 meses, com zero onde não há nada', () => {
  const rows = evolution('2026-12', { incomes, expenses });
  assert.deepEqual(rows.map((r) => r.month), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(rows[0], { month: '2026-07', income: 0, expense: 0 });
  assert.deepEqual(rows[4], { month: '2026-11', income: 400000, expense: 10000 });
});

// Ana pagou 100,01 e dividiu; Leo pagou 60,00 e a parte da Ana é 45,00; Leo gastou 10,00 sozinho.
const shared = [
  { id: 1, user_id: 'ana', partner_id: 'leo', split: true, amount_cents: 10001, partner_share_cents: 5000, category_id: 'a-lazer', occurred_on: '2026-12-01' },
  { id: 2, user_id: 'leo', partner_id: 'ana', split: true, amount_cents: 6000, partner_share_cents: 4500, category_id: 'l-lazer', occurred_on: '2026-12-02' },
  { id: 3, user_id: 'leo', partner_id: null, split: false, amount_cents: 1000, partner_share_cents: 0, category_id: 'l-pets', occurred_on: '2026-12-03' },
];

test('cada pessoa conta só a sua parte, e as partes somam o total', () => {
  assert.deepEqual(forPerson(shared, 'ana').map((r) => [r.id, r.amount_cents]), [[1, 5001], [2, 4500]]);
  assert.deepEqual(forPerson(shared, 'leo').map((r) => [r.id, r.amount_cents]), [[1, 5000], [2, 1500], [3, 1000]]);
  assert.equal(sum(forPerson(shared, 'ana')) + sum(forPerson(shared, 'leo')), sum(shared));
  assert.equal(forPerson(shared, 'ana')[0].original, shared[0]);
});

test('quem pagou tudo para o outro ainda vê o lançamento, com parte zero', () => {
  const gift = [{ user_id: 'ana', partner_id: 'leo', split: true, amount_cents: 500, partner_share_cents: 500 }];
  assert.equal(forPerson(gift, 'ana')[0].amount_cents, 0);
});

test('metade: o centavo que sobra fica com quem pagou', () => {
  assert.equal(half(10001), 5000);
  assert.equal(half(1), 0);
  assert.equal(half(200), 100);
});

test('saldo do acerto é o líquido, visto pelos dois lados', () => {
  assert.equal(balance(shared, 'ana'), 500); // Leo deve 50,00 e Ana deve 45,00
  assert.equal(balance(shared, 'leo'), -500);
  assert.equal(balance([], 'ana'), 0);
});

test('categorias de mesmo nome dos dois viram uma só', () => {
  const merged = mergeCategories([{ id: 'a-lazer', name: 'Lazer' }], [{ id: 'l-lazer', name: ' lazer' }, { id: 'l-pets', name: 'Pets' }]);
  assert.deepEqual(merged.map((c) => [c.id, c.name, c.ids]), [['a-lazer', 'Lazer', ['a-lazer', 'l-lazer']], ['l-pets', 'Pets', ['l-pets']]]);
  assert.deepEqual(byCategory('2026-12', forPerson(shared, 'ana'), merged).map((c) => [c.name, c.total]), [['Lazer', 9501]]);
  assert.deepEqual(byCategoryAndPerson('2026-12', shared, merged, ['ana', 'leo']), [
    { id: 'a-lazer', name: 'Lazer', total: 16001, parts: [9501, 6500] },
    { id: 'l-pets', name: 'Pets', total: 1000, parts: [0, 1000] },
  ]);
});
