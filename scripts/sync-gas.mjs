import { copyFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = resolve(rootDir, 'src/services/gas_script.ts');
const targetDir = resolve(rootDir, 'gas');
const targetPath = resolve(targetDir, 'Code.gs');

if (!existsSync(sourcePath)) {
  console.error(`[gas:prepare] 找不到來源檔案: ${sourcePath}`);
  process.exit(1);
}

mkdirSync(targetDir, { recursive: true });
copyFileSync(sourcePath, targetPath);

const lineCount = readFileSync(targetPath, 'utf8').split(/\r?\n/).length;
console.log(`[gas:prepare] 已同步 src/services/gas_script.ts -> gas/Code.gs (${lineCount} 行)`);

if (!existsSync(resolve(rootDir, '.clasp.json'))) {
  console.log('[gas:prepare] 提示：尚未建立 .clasp.json，請先複製 .clasp.json.example 並填入你的 Apps Script ID。');
}
