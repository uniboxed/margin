// Run before the outer app is signed. A development build can lack a signed file.
// Always replace this build product so it can't inherit a file from an older release.
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

export function bundleBrowsers(dist: string, resources: string, build = Date.now()) {
  const chromium = join(dist, 'chromium');
  const { version, background } = JSON.parse(readFileSync(join(chromium, 'manifest.json'), 'utf8'));
  if (!Number.isSafeInteger(build) || build <= 0 || background.service_worker !== 'background.bundle.js') throw Error('Invalid extension build');
  const root = join(resources, 'Browser'), folder = join(root, 'Margin');
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  cpSync(chromium, folder, { recursive: true });
  const worker = join(folder, background.service_worker);
  const script = readFileSync(worker);
  writeFileSync(worker, 'globalThis.marginBuild = ' + build + ';\n');
  appendFileSync(worker, script);
  writeFileSync(join(folder, 'margin-build.txt'), String(build));
  // (Mozilla signs a version once, so each file has a fourth number, the commit's count: scripts/sign-firefox.sh. The last one.)
  const signed = join(dist, 'signed'), name = new RegExp('^margin-' + RegExp.escape(version) + '\\.(\\d+)-firefox\\.xpi$');
  const count = (file: string) => Number(name.exec(file)?.[1] ?? NaN);
  const file = (existsSync(signed) ? readdirSync(signed) : []).filter((f) => count(f) >= 0).sort((a, b) => count(b) - count(a))[0];
  if (file) copyFileSync(join(signed, file), join(root, 'Margin.xpi'));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) bundleBrowsers('dist', process.argv[2]);
