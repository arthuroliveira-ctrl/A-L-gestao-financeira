// Postgres real em WASM imitando o mínimo do Supabase: papéis, auth.users e auth.uid().
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

export const ANA = '00000000-0000-0000-0000-00000000000a';
export const LEO = '00000000-0000-0000-0000-00000000000b';
export const INTRUSO = '00000000-0000-0000-0000-00000000000c';

export async function createDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (
      id uuid primary key, email text, email_confirmed_at timestamptz,
      raw_user_meta_data jsonb default '{}'
    );
    create function auth.uid() returns uuid language sql stable as
      $$ select (nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid $$;
  `);
  // O Supabase concede tudo por padrão; o schema precisa revogar sozinho.
  await db.exec(`
    grant usage on schema auth, public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  await db.exec(await readFile(new URL('../../supabase/schema.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../../supabase/migrations/002-resgates.sql', import.meta.url), 'utf8'));
  await db.exec(`
    insert into auth.users values
      ('${ANA}', 'Ana@exemplo.com', now(), '{"full_name":"Ana Souza"}'),
      ('${LEO}', 'leo@exemplo.com', now(), '{"full_name":"Leo Lima"}'),
      ('${INTRUSO}', 'intruso@exemplo.com', now(), '{"full_name":"Ivo Intruso"}');
    insert into public.allowed_emails (email, color) values
      ('ana@exemplo.com', 'indigo'), ('leo@exemplo.com', 'coral');
  `);
  return db;
}

// Executa uma consulta como um usuário logado (ou visitante, com id nulo).
export async function as(db, userId, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`,
      [userId ? JSON.stringify({ sub: userId }) : '']);
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
    return (await tx.query(sql, params)).rows;
  });
}

export async function link(db) {
  await as(db, ANA, 'select public.bootstrap()');
  await as(db, LEO, 'select public.bootstrap()');
  const [{ code }] = await as(db, ANA, 'select public.create_invite() as code');
  await as(db, LEO, 'select public.accept_invite($1)', [code]);
}
