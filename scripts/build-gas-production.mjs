import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { transformSync } from '@babel/core';
import presetReact from '@babel/preset-react';
import { generateSharedRulesFragment } from './shared-rules-generator.mjs';
import { generateI18nFragment } from './i18n-runtime-generator.mjs';
import i18nDisplayPlugin from './i18n-babel-plugin.mjs';
import { generateGameVersionFragment } from './game-version.mjs';

const scriptDir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(scriptDir,'..');
const outputDir=path.join(root,'gas_production_deploy');
const require=createRequire(import.meta.url);
const read=relative=>fs.readFileSync(path.join(root,relative),'utf8');
generateSharedRulesFragment();
generateI18nFragment();
generateGameVersionFragment();

fs.rmSync(outputDir,{recursive:true,force:true});
fs.mkdirSync(outputDir,{recursive:true});

const includePattern=/<\?!=\s*include\(['"]([^'"]+)['"]\);\s*\?>/g;
let html=read('Index.html').replace(includePattern,(_,name)=>{
  const relative=`${name}.html`;
  if(!fs.existsSync(path.join(root,relative)))throw new Error(`Missing GAS include: ${relative}`);
  return read(relative);
});
if(html.includes('<?!='))throw new Error('Unresolved Apps Script template include');

const babelScript=html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/);
if(!babelScript)throw new Error('Could not find the JSX application script');
const compiled=transformSync(babelScript[1],{
  presets:[[presetReact,{runtime:'classic'}]],
  plugins:[i18nDisplayPlugin],
  babelrc:false,
  configFile:false,
  comments:false,
  compact:true,
  sourceType:'script'
}).code.replace(/<\/script/gi,'<\\/script');

const expandedPath=path.join(outputDir,'.expanded-source.html');
const cssPath=path.join(outputDir,'.tailwind-production.css');
fs.writeFileSync(expandedPath,html);
const tailwindResult=spawnSync(process.execPath,[
  require.resolve('tailwindcss/lib/cli.js'),
  '-i',path.join(root,'scripts/beta-preview-tailwind.css'),
  '-o',cssPath,
  '--content',expandedPath,
  '--minify'
],{cwd:root,stdio:'inherit'});
if(tailwindResult.status!==0)throw new Error(`Tailwind production build failed (${tailwindResult.status})`);
const css=fs.readFileSync(cssPath,'utf8');

html=html
  .replace(/\s*<script src="https:\/\/unpkg\.com\/@babel\/standalone@7\.28\.5\/babel\.min\.js"><\/script>/,'')
  .replace('<script src="https://cdn.tailwindcss.com"></script>',`<style id="qing-production-tailwind">${css}</style>`)
  // Use a replacer function so `$&` and similar sequences in compiled source are
  // treated as JavaScript text rather than String.replace substitution tokens.
  .replace(babelScript[0],()=>`<script data-qing-production-app>${compiled}</script>`);

for(const filename of ['程式碼.js','CodeSave.js','CodeDynastyLeaderboard.js','CodeBattleLedger.js','appsscript.json']){
  fs.copyFileSync(path.join(root,filename),path.join(outputDir,filename));
}
fs.writeFileSync(path.join(outputDir,'Index.html'),html);
fs.rmSync(expandedPath,{force:true});
fs.rmSync(cssPath,{force:true});

console.log(`Built GAS production bundle: ${Buffer.byteLength(html).toLocaleString('en-US')} bytes`);
