import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// supabase-js vem do CDN com versão fixa e hash de integridade (ver index.html).
export const client = isConfigured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } })
  : null;

export async function signIn() {
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;
}

// Sai só deste aparelho.
export const signOut = () => client.auth.signOut({ scope: 'local' });

export async function bootstrap() {
  const { data, error } = await client.rpc('bootstrap');
  if (error) throw error;
  return data;
}
