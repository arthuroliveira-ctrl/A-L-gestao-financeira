import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash } from '../site/js/router.js';

test('hash vazio ou desconhecido abre o painel', () => {
  for (const h of ['', '#', '#/', '#/nao-existe', '#access_token=x'])
    assert.equal(parseHash(h).route, 'painel', h);
});

test('lê a rota e os parâmetros', () => {
  const { route, params } = parseHash('#/conta?mes=2026-12');
  assert.equal(route, 'conta');
  assert.equal(params.get('mes'), '2026-12');
});
