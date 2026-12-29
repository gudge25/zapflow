/**
 * Traduções (issue #6): roda scripts/i18n-check.mjs no projeto todo.
 * - en.json e uk.json com as mesmas chaves e as mesmas {{variáveis}}; plural completo em cada idioma.
 * - Todo tr('…') e <Trans i18nKey="…"> tem tradução; nomes padrão do servidor também.
 * - Nenhum texto de tela sem tr() (JSX e title / placeholder / aria-label / alt).
 * - Toda mensagem error: '…' do servidor tem tradução em server/i18n.
 *   node scripts/test-i18n.mjs
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const check = fileURLToPath(new URL('./i18n-check.mjs', import.meta.url));
const r = spawnSync(process.execPath, [check], { encoding: 'utf8' });
process.stdout.write(r.stdout);
process.stderr.write(r.stderr);
if (r.status !== 0) {
  console.error('Traduções com problema: veja a lista acima.');
  process.exit(1);
}
