import { test } from 'node:test';
import assert from 'node:assert/strict';
import { href, parseHash } from '../site/js/router.js';

test('hash vazio ou desconhecido abre o painel no mês atual', () => {
  for (const h of ['', '#', '#/', '#/nao-existe', '#access_token=x', '#/painel?mes=2026-13', '#/painel?mes=abc'])
    assert.deepEqual(parseHash(h, '2026-12'), { route: 'painel', month: '2026-12', category: null, id: null, view: 'eu' }, h);
});

test('lê a rota, o mês e a categoria', () => {
  assert.deepEqual(parseHash('#/despesas?mes=2026-10&categoria=abc', '2026-12'), { route: 'despesas', month: '2026-10', category: 'abc', id: null, view: 'eu' });
  assert.equal(parseHash('#/painel?visao=nos', '2026-12').view, 'nos');
  assert.equal(parseHash('#/painel?visao=xyz', '2026-12').view, 'eu');
});

test('monta o link e omite o mês atual', () => {
  assert.equal(href('despesas', { month: '2026-12' }, '2026-12'), '#/despesas');
  assert.equal(href('despesas', { month: '2026-10', category: 'abc' }, '2026-12'), '#/despesas?mes=2026-10&categoria=abc');
  assert.equal(href('painel', { month: '2026-12', view: 'parceiro' }, '2026-12'), '#/painel?visao=parceiro');
  assert.equal(href('painel', { month: '2026-12', view: 'eu' }, '2026-12'), '#/painel');
});
