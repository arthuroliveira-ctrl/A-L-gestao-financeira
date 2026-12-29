// CSV para planilhas em português: ponto e vírgula, vírgula decimal e BOM para os acentos.
export function csvMoney(cents) {
  if (cents == null) return '';
  const digits = String(Math.abs(cents)).padStart(3, '0');
  return `${cents < 0 ? '-' : ''}${digits.slice(0, -2)},${digits.slice(-2)}`;
}

function cell(value) {
  let text = value == null ? '' : String(value);
  // Uma descrição como "=1+1" viraria fórmula ao abrir; o apóstrofo a mantém como texto.
  if (/^[=+\-@\t\r]/.test(text) && !/^-\d+(,\d+)?$/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
export const toCsv = (headers, rows) => `\uFEFF${[headers, ...rows].map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;

export async function saveFile(name, content) {
  const type = 'text/csv;charset=utf-8';
  // No app instalado no iPhone o download comum não funciona bem; a folha de compartilhar, sim.
  if (navigator.standalone) {
    const file = new File([content], name, { type });
    if (navigator.canShare?.({ files: [file] })) {
      return navigator.share({ files: [file] }).catch((error) => { if (error.name !== 'AbortError') throw error; });
    }
  }
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
