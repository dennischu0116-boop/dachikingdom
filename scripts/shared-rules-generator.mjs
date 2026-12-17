import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

export function generateSharedRulesFragment(){
  const sourcePath=path.join(root,'shared/dynasty-rules.mjs');
  const targetPath=path.join(root,'ClientSharedRules.html');
  const source=fs.readFileSync(sourcePath,'utf8')
    .replace(/export\s*\{[\s\S]*?\};\s*/g,'')
    .replace(/export default QingDynastyRules;\s*/g,'');
  const output=`      /* 由 shared/dynasty-rules.mjs 自動產生；請勿直接編輯。 */\n      (()=>{\n${source}\n      globalThis.QingDynastyRules=QingDynastyRules;\n      })();\n`;
  fs.writeFileSync(targetPath,output);
  return targetPath;
}
