// Zero-dependency build: strips TypeScript types with Node's built-in transformer
// (node:module stripTypeScriptTypes, Node >= 22.13) and copies static assets to dist/.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, statSync, copyFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src');
const out = join(root, 'dist');
const apiCompiled = join(root, 'api', '_compiled');

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function compileTree(sourceDir, targetDir) {
  let compiled = 0;
  for (const file of walk(sourceDir).filter((f) => f.endsWith('.ts'))) {
    const code = readFileSync(file, 'utf8');
    let js;
    try {
      js = stripTypeScriptTypes(code, { mode: 'strip', sourceUrl: relative(root, file) });
    } catch (e) {
      console.error(`\n✖ ${relative(root, file)}: ${e.message}`);
      process.exit(1);
    }
    js = js
      .replace(/(from\s+['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3')
      .replace(/(import\s+['"])(\.{1,2}\/[^'"]+)\.ts(['"])/g, '$1$2.js$3')
      .replace(/(import\s*\(\s*['"])(\.{1,2}\/[^'"]+)\.ts(['"]\s*\))/g, '$1$2.js$3');
    const target = join(targetDir, relative(sourceDir, file)).replace(/\.ts$/, '.js');
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, js);
    compiled++;
  }
  return compiled;
}

const started = Date.now();
rmSync(out, { recursive: true, force: true });
rmSync(apiCompiled, { recursive: true, force: true });
const count = compileTree(src, join(out, 'js'));
compileTree(join(root, 'server'), join(apiCompiled, 'server'));
compileTree(join(src, 'core'), join(apiCompiled, 'src', 'core'));
for (const f of ['tool.html', 'styles.css', '_headers']) copyFileSync(join(root, f), join(out, f));
for (const file of walk(join(root, 'website'))) {
  const target = join(out, relative(join(root, 'website'), file));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(file, target);
}
console.log(`✔ Built ${count} modules to dist/ in ${Date.now() - started} ms`);
