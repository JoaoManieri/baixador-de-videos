// Calcula a próxima versão a publicar e a imprime (ex.: "1.0.2").
//
// Regra: se o "version" do package.json for maior que a última tag vX.Y.Z, usa ele
// (é assim que se sobe para 1.1.0 ou 2.0.0). Senão, usa a última tag com o último
// número +1 (1.0.1 → 1.0.2). Sem nenhuma tag ainda, usa o package.json.
//
// Uso: node scripts/next-version.mjs   (precisa das tags: git fetch --tags)

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)$/;

function parse(text) {
  const m = SEMVER.exec(text.trim());
  return m ? m.slice(1, 4).map(Number) : null;
}

function compare(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const base = parse(pkg.version);
if (!base) throw new Error(`Versão inválida no package.json: ${pkg.version}`);

const tags = execFileSync('git', ['tag', '--list', 'v*'], { encoding: 'utf8' })
  .split('\n')
  .map(parse)
  .filter(Boolean)
  .sort(compare);
const latest = tags[tags.length - 1];

const next = !latest || compare(base, latest) > 0 ? base : [latest[0], latest[1], latest[2] + 1];
console.log(next.join('.'));
