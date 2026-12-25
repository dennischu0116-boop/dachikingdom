import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const outputDir=path.join(root,'gas_production_deploy');
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const files=fs.readdirSync(outputDir).sort();
assert(JSON.stringify(files)===JSON.stringify(['CodeSave.js','CodeDynastyLeaderboard.js','CodeBattleLedger.js','Index.html','appsscript.json','程式碼.js'].sort()),
  `unexpected GAS production files: ${files.join(', ')}`);

const html=fs.readFileSync(path.join(outputDir,'Index.html'),'utf8');
const gameVersion=`v${JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version}`;
assert(html.includes(gameVersion),`GAS build must display ${gameVersion}`);
assert(!html.includes('<?!='),'production Index contains an unresolved GAS include');
assert(!html.includes('type="text/babel"')&&!html.includes('@babel/standalone'),
  'production Index must not compile Babel in the browser');
assert(!html.includes('cdn.tailwindcss.com')&&html.includes('id="qing-production-tailwind"'),
  'production Index must contain precompiled Tailwind CSS');
assert(html.includes('react.production.min.js')&&html.includes('react-dom.production.min.js'),
  'production React runtime is missing');
const application=html.match(/<script data-qing-production-app>([\s\S]*?)<\/script>/)?.[1];
assert(application&&application.length>500000,'precompiled application bundle is missing or unexpectedly small');
new vm.Script(application,{filename:'gas-production-app.js'});
// The shared zh-TW/en catalog intentionally adds roughly 1 MB to the single-file
// GAS artifact. Keep a bounded regression guard without rejecting the bilingual build.
assert(Buffer.byteLength(html)<4_000_000,'production Index unexpectedly exceeds 4 MB');

console.log(`GAS production bundle verified: ${Buffer.byteLength(html).toLocaleString('en-US')} bytes, no browser Babel or Tailwind compiler.`);
