// Mensagem perguntando preço, em português ou em ucraniano: passa o atendimento ao agente de fechamento.
// O \b do JavaScript não enxerga cirílico; os limites de palavra em ucraniano usam \p{L}.
const PT = /pre[çc]o|valor|proposta|quanto custa|or[çc]amento/i;
const UK = /(?<!\p{L})(?:цін(?:а|и|і|у|ою|ам|ами|ах)?(?!\p{L})|вартість|вартост|варту[єю]|кошту(?!й)|кошторис|прайс|розцін|пропозиці)/iu;
const UK_KOSHTUE = /(?<!\p{L})скільки (?:це |буде )?(?:кошту|стоїть|за )/iu;

export function pedePreco(texto) {
  const t = String(texto || '');
  return PT.test(t) || UK.test(t) || UK_KOSHTUE.test(t);
}
