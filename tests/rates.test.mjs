import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSgs, authHeaders } from '../scripts/fetch-rates.mjs';

test('converte a resposta do Banco Central', () => {
  assert.deepEqual(parseSgs(195, [{ data: '28/12/2026', dataFim: '28/01/2027', valor: '0.6714' }]),
    { series: 195, ref_date: '2026-12-28', value: 0.6714 });
});

test('recusa resposta vazia ou fora do formato', () => {
  for (const bad of [[], {}, null, [{ data: '2026-12-28', valor: '1' }], [{ data: '28/12/2026', valor: '' }],
    [{ data: '28/12/2026', valor: 'abc' }]])
    assert.throws(() => parseSgs(432, bad), /432/);
});

test('recusa valor absurdo para a unidade da série', () => {
  assert.throws(() => parseSgs(195, [{ data: '28/12/2026', valor: '13.75' }]), /fora da faixa/);
});

test('chave nova vai só em apikey; chave antiga (JWT) também em Authorization', () => {
  assert.deepEqual(authHeaders('sb_secret_x'), { apikey: 'sb_secret_x' });
  assert.deepEqual(authHeaders('eyJx'), { apikey: 'eyJx', Authorization: 'Bearer eyJx' });
});

test('com vários valores, usa o mais recente em qualquer ordem', () => {
  const novo = { data: '04/01/2027', valor: '13.65' };
  const velho = { data: '28/12/2026', valor: '13.90' };
  const esperado = { series: 4389, ref_date: '2027-01-04', value: 13.65 };
  assert.deepEqual(parseSgs(4389, [novo, velho]), esperado);
  assert.deepEqual(parseSgs(4389, [velho, novo]), esperado);
});
