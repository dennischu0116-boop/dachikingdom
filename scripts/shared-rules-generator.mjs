import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

export function generateSharedRulesFragment(){
  const targetPath=path.join(root,'ClientSharedRules.html');
  const modules=[
    {file:'dynasty-rules.mjs',name:'QingDynastyRules'},
    {file:'person-rules.mjs',name:'QingPersonRules'},
    {file:'policy-rules.mjs',name:'QingPolicyRules'}
  ];
  const source=modules.map(({file,name})=>{
    const code=fs.readFileSync(path.join(root,'shared',file),'utf8')
      .replace(/export\s*\{[\s\S]*?\};\s*/g,'')
      .replace(new RegExp(`export default ${name};\\s*`,'g'),'');
    return `      (()=>{\n${code}\n      globalThis.${name}=${name};\n      })();`;
  }).join('\n');
  const output=`      /* 由 shared/*.mjs 自動產生；請勿直接編輯。 */\n${source}\n`;
  fs.writeFileSync(targetPath,output);
  return targetPath;
}
