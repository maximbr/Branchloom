// Create a standalone deployment without copying CLI code, Git history or local files.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFileSync(resolve(root, file), 'utf8');
const output = resolve(root, 'hosted/dist');
const site = resolve(output, 'site');
// The public directory is generated. Exclude leftovers from earlier builds.
rmSync(site, { recursive: true, force: true });
mkdirSync(resolve(site, 'app'), { recursive: true });
mkdirSync(resolve(site, 'definitions'), { recursive: true });
for (const path of JSON.parse(read('app/assets.json'))) {
  const target = path.replace(/^\.branchloom\//, 'definitions/');
  copyFileSync(resolve(root, path), resolve(site, target));
}
writeFileSync(resolve(site, 'index.html'), read('index.html')
  .replaceAll('src=".branchloom/', 'src="definitions/')
  .replace('data-guide="browser"', 'data-guide="hosted"'));
writeFileSync(resolve(output, 'contract.mjs'),
  [read('.branchloom/process.js'), read('app/guide-contract.js'), 'export { guideContract };'].join('\n'));
copyFileSync(resolve(root, 'hosted/worker.mjs'), resolve(output, 'worker.mjs'));
// Reuse the browser handoff rules for hosted GitHub previews and writes.
writeFileSync(resolve(output, 'checks.mjs'), [
  read('.branchloom/manifest.js'), read('.branchloom/process.js'), read('app/core.js'),
  'export { validate, compatibility, confirmedForSetup, confirmedPersonal };',
].join('\n'));
