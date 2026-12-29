// Mostra cada teste que falhou no resumo da execução do GitHub Actions.
const escape = (s) => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');

export default async function* report(events) {
  for await (const { type, data } of events) {
    if (type !== 'test:fail') continue;
    const error = data.details.error.cause ?? data.details.error;
    yield `::error title=${escape(data.name).replace(/[,:]/g, ' ')}::${escape(String(error.stack ?? error).slice(0, 1500))}\n`;
  }
}
