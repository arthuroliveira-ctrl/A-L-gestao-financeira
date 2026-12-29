import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ANA, LEO, as, createDb, link } from './helpers/db.mjs';
import { noOverflow, open } from './helpers/browser.mjs';
import { toCsv, csvMoney } from '../site/js/csv.js';
import { monthOf, todayIn } from '../site/js/dates.js';

test('dinheiro sai com vírgula e sem separador de milhar', () => {
  assert.deepEqual([123456, 5, -1050, 0].map(csvMoney), ['1234,56', '0,05', '-10,50', '0,00']);
  assert.equal(csvMoney(null), '');
});

test('CSV abre certo no Excel brasileiro e protege o conteúdo', () => {
  const csv = toCsv(['Nome', 'Valor'], [['Pão; "doce"', '1,00'], ['linha\nnova', ''], [null, '2,00']]);
  assert.equal(csv, '\uFEFFNome;Valor\r\n"Pão; ""doce""";1,00\r\n"linha\nnova";\r\n;2,00\r\n');
});

test('texto que o Excel executaria como fórmula sai como texto; número negativo não muda', () => {
  const csv = toCsv(['a'], [['=1+1'], ['@x'], ['+55 11'], ['-HYPERLINK()'], ['-10,50']]);
  assert.deepEqual(csv.slice(1).trim().split('\r\n').slice(1), ["'=1+1", "'@x", "'+55 11", "'-HYPERLINK()", '-10,50']);
});

const download = async (page, name) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()]);
  return { name: file.suggestedFilename(), lines: (await readFile(await file.path(), 'utf8')).slice(1).trim().split('\r\n') };
};

test('baixa as despesas dos dois, uma linha por lançamento, com a parte de cada um', async () => {
  const db = await createDb();
  await link(db);
  const month = monthOf(todayIn());
  const day = `01/${month.slice(5)}/${month.slice(0, 4)}`;
  const spend = async (who, cents, description, share) => as(db, who, `insert into public.expenses (user_id, category_id, amount_cents, description, occurred_on, split, partner_share_cents)
    select $1, id, $2, $3, $4, $5, $6 from public.categories where owner_id = $1 and name = 'Lazer'`, [who, cents, description, `${month}-01`, share !== null, share ?? 0]);
  await spend(ANA, 10001, 'Show', 5000);
  await spend(LEO, 2000, 'Livro', null);
  const page = await open({ session: true, db, query: '#/conta' });
  const { name, lines } = await download(page, 'Despesas');
  assert.equal(name, `despesas-${todayIn()}.csv`);
  assert.equal(lines[0], 'Data;Descrição;Categoria;Pago por;Valor total;Dividida;Parte de Ana;Parte de Leo;Acertada;Repete');
  assert.deepEqual(lines.slice(1).sort(), [
    `${day};Livro;Lazer;Leo;20,00;Não;0,00;20,00;;Não`,
    `${day};Show;Lazer;Ana;100,01;Sim;50,01;50,00;Não;Não`,
  ].sort());
  assert.ok(await noOverflow(page));
  assert.deepEqual(page.errors, []);
});

test('na demonstração, todos os arquivos saem com cabeçalho e linhas', async () => {
  const page = await open({ query: '?demo#/conta' });
  for (const name of ['Receitas', 'Despesas', 'Investimentos', 'Metas', 'Aportes em metas']) {
    const { lines } = await download(page, name);
    assert.ok(lines.length > 1, name);
    const width = lines[0].split(';').length;
    assert.ok(lines.every((l) => l.split(';').length === width && !/undefined|NaN|null/.test(l)), name);
  }
});
