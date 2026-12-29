import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MARK } from '../site/js/ui.js';

test('o ícone da aba é o mesmo desenho da marca do app', () => {
  const icon = readFileSync(new URL('../site/icon.svg', import.meta.url), 'utf8');
  const drawn = [...icon.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(drawn, MARK.map(([, d]) => d));
});
