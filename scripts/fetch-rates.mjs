// Busca as taxas no Banco Central (API SGS) e grava em public.rates.
// Roda só no GitHub Actions; a chave secreta vem de GitHub Actions Secrets.
import { fileURLToPath } from 'node:url';
import { SUPABASE_URL } from '../site/js/config.js';

// Unidades conferidas na API em 29/12/2026. A faixa evita gravar valor na unidade errada.
const SERIES = {
  432: { name: 'Meta Selic (% a.a.)', min: 0, max: 100 },
  4389: { name: 'CDI (% a.a.)', min: 0, max: 100 },
  13522: { name: 'IPCA em 12 meses (%)', min: -20, max: 100 },
  195: { name: 'Poupança (% ao mês)', min: 0, max: 5 },
};

export function parseSgs(series, json) {
  // A ordem da resposta não é garantida: fica com a data mais recente.
  const iso = (r) => String(r?.data ?? '').split('/').reverse().join('-');
  const row = Array.isArray(json) ? json.reduce((a, b) => (iso(b) > iso(a) ? b : a), json[0]) : null;
  const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(row?.data ?? '');
  const value = row?.valor?.trim() ? Number(row.valor) : NaN;
  if (!date || !Number.isFinite(value)) throw new Error(`Série ${series}: resposta inesperada`);
  const { min, max } = SERIES[series];
  if (value < min || value > max) throw new Error(`Série ${series}: valor ${value} fora da faixa esperada`);
  return { series, ref_date: `${date[3]}-${date[2]}-${date[1]}`, value };
}

// As chaves novas (sb_secret_...) não são JWT e não podem ir em Authorization.
export function authHeaders(key) {
  return key.startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

export async function fetchSeries(series) {
  for (let attempt = 1; ; attempt++) {
    // ultimos/1 às vezes volta 304 sem conteúdo (visto em 29/12/2026). Pede 2 e muda a URL a cada tentativa.
    const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados/ultimos/${attempt + 1}?formato=json`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`Série ${series}: HTTP ${res.status}`);
      return parseSgs(series, await res.json());
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((ok) => setTimeout(ok, attempt * 5_000));
    }
  }
}

async function main() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!SUPABASE_URL || !key) throw new Error('Falta a URL em site/js/config.js ou o segredo SUPABASE_SECRET_KEY.');

  const results = await Promise.allSettled(Object.keys(SERIES).map((s) => fetchSeries(Number(s))));
  const fetched_at = new Date().toISOString();
  const rows = results.filter((r) => r.status === 'fulfilled').map((r) => ({ ...r.value, fetched_at }));

  // Grava as que deram certo; as outras ficam com o último valor salvo.
  if (rows.length) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rates?on_conflict=series,ref_date`, {
      method: 'POST',
      headers: { ...authHeaders(key), 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
      body: JSON.stringify(rows),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Supabase respondeu HTTP ${res.status}: ${await res.text()}`);
    for (const r of rows) console.log(`${SERIES[r.series].name}: ${r.value} (${r.ref_date})`);
  }

  const failures = results.filter((r) => r.status === 'rejected');
  for (const f of failures) console.error(`::error::${f.reason.message}`);
  if (failures.length) process.exitCode = 1;
}

// "::error::" faz a mensagem aparecer no resumo da execução no GitHub.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((error) => {
    console.error(`::error::${error.message.replace(/\s+/g, ' ')}`);
    process.exitCode = 1;
  });
}
