import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const desktop = path.join(root, 'desktop');
const electron = path.join(desktop, 'node_modules', 'electron', 'dist');
if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Run this build on Windows x64.');
if (!fs.existsSync(path.join(electron, 'electron.exe'))) throw new Error('Run npm ci --prefix desktop, then npm run setup --prefix desktop.');

execFileSync(process.execPath, [path.join(root, 'scripts/build-itch.mjs')], {cwd:root, stdio:'inherit'});
const dist = fs.realpathSync(path.join(root, 'dist'));
if (dist !== path.join(fs.realpathSync(root), 'dist')) throw new Error('dist must be inside the checkout.');
const output = path.join(dist, 'windows-x64');
if (fs.existsSync(output) && fs.realpathSync(output) !== output) throw new Error('Windows output must be inside dist.');
const staging = fs.mkdtempSync(path.join(dist, 'windows-stage-'));
fs.cpSync(electron, staging, {recursive:true});
fs.renameSync(path.join(staging, 'electron.exe'), path.join(staging, 'Dragon Empire.exe'));
const appDir = path.join(staging, 'resources', 'app');
fs.mkdirSync(appDir, {recursive:true});
for (const file of ['package.json', 'main.cjs']) fs.copyFileSync(path.join(desktop, file), path.join(appDir, file));
fs.cpSync(path.join(dist, 'itch'), path.join(appDir, 'game'), {recursive:true});
fs.rmSync(output, {recursive:true, force:true});
fs.renameSync(staging, output);
console.log(path.join(output, 'Dragon Empire.exe'));
