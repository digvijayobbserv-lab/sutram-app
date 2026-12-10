// Lightweight static check (no type checker available offline): every named import
// must be exported by the module it is imported from. Run: node scripts/check-imports.mjs
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [...walk(join(root, 'src')), ...walk(join(root, 'tests')), ...walk(join(root, 'server'))].filter((f) => f.endsWith('.ts'));
const exportsOf = new Map();
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  const names = new Set();
  for (const m of s.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class|interface|type)\s+(\w+)/gm)) names.add(m[1]);
  for (const m of s.matchAll(/^export\s+\{([^}]+)\}/gm)) m[1].split(',').forEach((x) => names.add(x.trim().split(/\s+as\s+/).pop()));
  exportsOf.set(f, names);
}
let errors = 0;
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/import\s+(type\s+)?\{([^}]+)\}\s+from\s+'(\.[^']+)'/g)) {
    const target = resolve(dirname(f), m[3]);
    const ex = exportsOf.get(target);
    if (!ex) { console.error(`${relative(root, f)}: cannot resolve ${m[3]}`); errors++; continue; }
    for (const raw of m[2].split(',')) {
      const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
      if (name && !ex.has(name)) { console.error(`${relative(root, f)}: '${name}' is not exported by ${m[3]}`); errors++; }
    }
  }
}
if (errors) { console.error(`\n✖ ${errors} import problem(s)`); process.exit(1); }
console.log(`✔ Imports consistent across ${files.length} files`);
