import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, as, link, ANA, LEO, INTRUSO } from './helpers/db.mjs';

const TABLES = ['allowed_emails', 'profiles', 'couples', 'couple_members', 'couple_invites', 'categories',
  'recurrences', 'incomes', 'expenses', 'settlements', 'investments', 'investment_withdrawals', 'goals', 'goal_contributions', 'rates'];
const DENIED = /permission denied|row-level security/;

let db, anaCat, leoCat;
const catOf = async (user) =>
  (await as(db, user, `select id from categories where owner_id = $1 and name = 'Lazer'`, [user]))[0].id;
const addExpense = async (user, cat, amount, share = null) =>
  (await as(db, user, `insert into expenses (user_id, category_id, amount_cents, description, occurred_on, split, partner_share_cents)
    values ($1,$2,$3,'Cinema','2026-12-10',$4,$5) returning *`, [user, cat, amount, share !== null, share ?? 0]))[0];

before(async () => {
  db = await createDb();
});

test('todas as tabelas públicas têm RLS ligada', async () => {
  const { rows } = await db.query(`select relname, relrowsecurity from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r'`);
  assert.deepEqual(rows.map((r) => r.relname).sort(), [...TABLES].sort());
  assert.ok(rows.every((r) => r.relrowsecurity));
});

test('antes do vínculo cada um vê só o que é seu', async () => {
  const [{ b }] = await as(db, ANA, 'select public.bootstrap() as b');
  assert.equal(b.allowed, true);
  assert.equal(b.profile.display_name, 'Ana');
  assert.equal(b.profile.color, 'indigo');
  assert.equal(b.partner, null);
  await as(db, LEO, 'select public.bootstrap()');
  assert.equal((await as(db, ANA, 'select * from profiles')).length, 1);
  const cats = await as(db, ANA, 'select * from categories');
  assert.equal(cats.length, 9);
  assert.ok(cats.every((c) => c.owner_id === ANA));
});

test('bootstrap repetido não duplica categorias', async () => {
  await as(db, ANA, 'select public.bootstrap()');
  assert.equal((await as(db, ANA, 'select * from categories')).length, 9);
});

test('sem vínculo não dá para dividir despesa', async () => {
  await assert.rejects(addExpense(ANA, await catOf(ANA), 1000, 500), /vínculo/);
});

test('ninguém aceita o próprio convite, código errado ou convite vencido', async () => {
  const [{ code }] = await as(db, ANA, 'select public.create_invite() as code');
  await assert.rejects(as(db, ANA, 'select public.accept_invite($1)', [code]), /próprio convite/);
  await assert.rejects(as(db, LEO, `select public.accept_invite('ERRADO')`), /inválido/);
  await db.query(`update couple_invites set expires_at = now() - interval '1 day'`);
  await assert.rejects(as(db, LEO, 'select public.accept_invite($1)', [code]), /inválido/);
});

test('com o vínculo, os dois se enxergam', async () => {
  await link(db);
  anaCat = await catOf(ANA);
  leoCat = await catOf(LEO);
  const [{ b }] = await as(db, LEO, 'select public.bootstrap() as b');
  assert.equal(b.partner.display_name, 'Ana');
  await assert.rejects(as(db, ANA, 'select public.create_invite()'), /já tem/);
});

test('parceiro lê, mas não cria, edita nem apaga lançamentos do outro', async () => {
  const exp = await addExpense(ANA, anaCat, 1000);
  const [inc] = await as(db, ANA, `insert into incomes (user_id, kind, amount_cents, description, occurred_on)
    values ($1,'salary',500000,'Salário','2026-12-05') returning *`, [ANA]);
  const [inv] = await as(db, ANA, `insert into investments (user_id, type, institution, amount_cents, invested_on)
    values ($1,'cdb','Banco X',10000,'2026-12-06') returning *`, [ANA]);
  for (const [table, id] of [['expenses', exp.id], ['incomes', inc.id], ['investments', inv.id]]) {
    assert.equal((await as(db, LEO, `select * from ${table} where id = $1`, [id])).length, 1, table);
    assert.equal((await as(db, LEO, `update ${table} set amount_cents = 1 where id = $1 returning id`, [id])).length, 0, table);
    assert.equal((await as(db, LEO, `delete from ${table} where id = $1 returning id`, [id])).length, 0, table);
    assert.equal((await as(db, ANA, `update ${table} set amount_cents = 2000 where id = $1 returning id`, [id])).length, 1, table);
  }
  await assert.rejects(as(db, LEO, `insert into incomes (user_id, kind, amount_cents, description, occurred_on)
    values ($1,'salary',1,'x','2026-12-05')`, [ANA]), DENIED);
  await assert.rejects(addExpense(LEO, anaCat, 100), /foreign key/, 'categoria alheia');
});

test('ninguém troca o dono de um lançamento nem se marca como acertado', async () => {
  const exp = await addExpense(ANA, anaCat, 1000);
  await assert.rejects(as(db, ANA, 'update expenses set user_id = $1 where id = $2', [LEO, exp.id]), DENIED);
  await assert.rejects(as(db, ANA, 'update expenses set settlement_id = gen_random_uuid() where id = $1', [exp.id]), DENIED);
});

test('a parte do parceiro nunca passa do total', async () => {
  await assert.rejects(addExpense(ANA, anaCat, 1000, 1001), /check constraint/);
});

test('acerto: só quem tem a receber marca, e o valor precisa bater', async () => {
  const a = await addExpense(ANA, anaCat, 10000, 5000);
  assert.equal(a.partner_id, LEO);
  await addExpense(LEO, leoCat, 2001, 1000);
  await assert.rejects(as(db, LEO, 'select public.settle_up(4000)'), /receber/);
  await assert.rejects(as(db, ANA, 'select public.settle_up(3999)'), /mudou/);
  const [{ id }] = await as(db, ANA, 'select public.settle_up(4000) as id');
  const [s] = await as(db, LEO, 'select * from settlements where id = $1', [id]);
  assert.equal(s.from_user, LEO);
  assert.equal(s.to_user, ANA);
  assert.equal(Number(s.amount_cents), 4000);

  await assert.rejects(as(db, ANA, 'update expenses set amount_cents = 1 where id = $1', [a.id]), /acertada/);
  await assert.rejects(as(db, ANA, 'delete from expenses where id = $1', [a.id]), /acertada/);
  await as(db, ANA, `update expenses set description = 'Show' where id = $1`, [a.id]);
  await assert.rejects(as(db, ANA, 'select public.settle_up(0)'), /nada/i);

  await assert.rejects(as(db, LEO, 'select public.undo_settlement($1)', [id]), /recebeu/);
  await as(db, ANA, 'select public.undo_settlement($1)', [id]);
  await as(db, ANA, 'update expenses set amount_cents = 10002 where id = $1', [a.id]);
});

test('meta do casal: os dois editam; cada aporte só por quem fez', async () => {
  const [{ couple_id }] = await as(db, ANA, 'select couple_id from couple_members limit 1');
  const [g] = await as(db, ANA, `insert into goals (owner_id, couple_id, name, target_cents, term_months)
    values ($1,$2,'Viagem',1000000,12) returning *`, [ANA, couple_id]);
  assert.equal((await as(db, LEO, `update goals set name = 'Viagem 2027' where id = $1 returning id`, [g.id])).length, 1);
  await assert.rejects(as(db, LEO, 'update goals set couple_id = null where id = $1', [g.id]), DENIED);
  const [c] = await as(db, LEO, `insert into goal_contributions (goal_id, user_id, amount_cents, contributed_on)
    values ($1,$2,5000,'2026-12-10') returning *`, [g.id, LEO]);
  assert.equal((await as(db, ANA, 'select * from goal_contributions where id = $1', [c.id])).length, 1);
  assert.equal((await as(db, ANA, 'update goal_contributions set amount_cents = 1 where id = $1 returning id', [c.id])).length, 0);
  assert.equal((await as(db, ANA, 'delete from goal_contributions where id = $1 returning id', [c.id])).length, 0);
  await assert.rejects(as(db, ANA, 'delete from goals where id = $1', [g.id]), /foreign key/, 'meta com aporte do outro');
});

test('meta individual: o parceiro lê, mas não edita nem aporta', async () => {
  const [g] = await as(db, ANA, `insert into goals (owner_id, name, target_cents, monthly_cents)
    values ($1,'Curso',100000,10000) returning *`, [ANA]);
  assert.equal((await as(db, LEO, 'select * from goals where id = $1', [g.id])).length, 1);
  assert.equal((await as(db, LEO, `update goals set name = 'x' where id = $1 returning id`, [g.id])).length, 0);
  await assert.rejects(as(db, LEO, `insert into goal_contributions (goal_id, user_id, amount_cents, contributed_on)
    values ($1,$2,1,'2026-12-10')`, [g.id, LEO]), DENIED);
});

test('recorrência não duplica, não ressuscita mês apagado e preserva o histórico', async () => {
  const [r] = await as(db, ANA, `insert into recurrences (user_id, kind, income_kind, amount_cents, description, day, start_month)
    values ($1,'income','salary',300000,'Salário fixo',31,(date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '2 months')::date)
    returning *`, [ANA]);
  const list = () => as(db, ANA, 'select * from incomes where recurrence_id = $1 order by occurred_on', [r.id]);
  await as(db, ANA, 'select public.materialize_recurrences()');
  await as(db, LEO, 'select public.materialize_recurrences()');
  const first = await list();
  assert.equal(first.length, 3);

  await as(db, ANA, 'update incomes set amount_cents = 1 where id = $1', [first[0].id]);
  await as(db, ANA, 'delete from incomes where id = $1', [first[1].id]);
  await as(db, ANA, 'update recurrences set amount_cents = 400000 where id = $1', [r.id]);
  await as(db, ANA, 'select public.materialize_recurrences()');
  assert.deepEqual((await list()).map((i) => Number(i.amount_cents)), [1, 300000]);
});

test('o parceiro vê a recorrência gerada mesmo se o dono não abriu o app', async () => {
  await as(db, LEO, `insert into recurrences (user_id, kind, category_id, amount_cents, description, day, start_month, split, partner_share_cents)
    values ($1,'expense',$2,9000,'Streaming',10,date_trunc('month', now() at time zone 'America/Sao_Paulo')::date,true,4500)`, [LEO, leoCat]);
  await as(db, ANA, 'select public.materialize_recurrences()');
  const [e] = await as(db, ANA, `select * from expenses where description = 'Streaming'`);
  assert.equal(e.user_id, LEO);
  assert.equal(e.partner_id, ANA);
});

test('taxas: autorizados só leem; só o serviço grava', async () => {
  await db.exec(`set role service_role;
    insert into rates (series, value, ref_date) values (432, 13.75, '2027-01-27');
    reset role;`);
  assert.equal((await as(db, ANA, 'select * from rates')).length, 1);
  await assert.rejects(as(db, ANA, 'update rates set value = 1'), DENIED);
});

test('usuário de fora não lê nem grava nada', async () => {
  const [{ b }] = await as(db, INTRUSO, 'select public.bootstrap() as b');
  assert.deepEqual(b, { allowed: false });
  for (const t of TABLES) {
    const rows = await as(db, INTRUSO, `select * from ${t}`).catch((e) => {
      assert.match(e.message, DENIED);
      return [];
    });
    assert.equal(rows.length, 0, t);
  }
  await assert.rejects(as(db, INTRUSO, `insert into incomes (user_id, kind, amount_cents, description, occurred_on)
    values ($1,'other',1,'x','2026-12-05')`, [INTRUSO]), DENIED);
  await assert.rejects(as(db, INTRUSO, `insert into categories (owner_id, name) values ($1,'x')`, [INTRUSO]), DENIED);
  await assert.rejects(as(db, INTRUSO, `insert into goals (owner_id, name, target_cents, term_months) values ($1,'x',1,1)`, [INTRUSO]), DENIED);
  await assert.rejects(as(db, INTRUSO, `insert into investments (user_id, type, amount_cents, invested_on) values ($1,'cdb',1,'2026-12-05')`, [INTRUSO]), DENIED);
  for (const call of ['create_invite()', `accept_invite('X')`, 'settle_up(0)', 'materialize_recurrences()', 'undo_settlement(gen_random_uuid())'])
    await assert.rejects(as(db, INTRUSO, `select public.${call}`), /não autorizado/, call);
});

test('visitante sem login não acessa tabelas nem funções', async () => {
  for (const t of TABLES) await assert.rejects(as(db, null, `select * from ${t}`), DENIED, t);
  await assert.rejects(as(db, null, 'select public.bootstrap()'), DENIED);
});

test('a lista de e-mails não pode ser lida nem alterada pelo app', async () => {
  await assert.rejects(as(db, ANA, 'select * from allowed_emails'), DENIED);
  await assert.rejects(as(db, ANA, `insert into allowed_emails values ('x@exemplo.com','indigo')`), DENIED);
});

test('e-mail não confirmado não entra', async () => {
  await db.query('update auth.users set email_confirmed_at = null where id = $1', [LEO]);
  assert.equal((await as(db, LEO, 'select * from profiles')).length, 0);
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [LEO]);
});
