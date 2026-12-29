// Dinheiro é sempre um inteiro em centavos. Nada de conta com vírgula flutuante.
const MAX_CENTS = 100_000_000_000; // o mesmo limite do banco
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const formatMoney = (cents) => BRL.format((cents || 0) / 100);

// Aceita "50", "12,5", "1.234,56" e "1234.56". "1.234" é mil, como se escreve no Brasil.
export function parseMoney(text, { zero = false } = {}) {
  const clean = text.replace(/^\s*R\$/, '').trim();
  const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(clean) ?? /^(\d+)\.(\d{1,2})$/.exec(clean);
  if (!match) return null;
  const cents = Number(match[1].replaceAll('.', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents >= (zero ? 0 : 1) && cents <= MAX_CENTS ? cents : null;
}

export const moneyInput = (cents) => formatMoney(cents).replace(/^R\$\s*/, '');
