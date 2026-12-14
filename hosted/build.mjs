// Create a standalone deployment without copying CLI code, Git history or local files.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFileSync(resolve(root, file), 'utf8');
const output = resolve(root, 'hosted/dist');
const site = resolve(output, 'site');
mkdirSync(resolve(site, 'app'), { recursive: true });
mkdirSync(resolve(site, 'definitions'), { recursive: true });
for (const path of ['branchloom.svg', 'app/woven-tree.webp', 'app/style.css', 'app/core.js',
  'app/agent.js', 'app/workspace.js', 'app/discovery.js', 'app/projects.js',
  'app/guide-contract.js', 'app/guide.js']) {
  copyFileSync(resolve(root, path), resolve(site, path));
}
for (const name of ['manifest.js', 'process.js']) {
  copyFileSync(resolve(root, '.branchloom', name), resolve(site, 'definitions', name));
}
writeFileSync(resolve(site, 'index.html'), read('index.html')
  .replaceAll('src=".branchloom/', 'src="definitions/')
  .replace('data-guide="browser"', 'data-guide="hosted"'));
writeFileSync(resolve(output, 'contract.mjs'),
  [read('.branchloom/process.js'), read('app/guide-contract.js'), 'export { guideContract };'].join('\n'));
copyFileSync(resolve(root, 'hosted/worker.mjs'), resolve(output, 'worker.mjs'));
