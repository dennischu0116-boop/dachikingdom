import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const source=read('ClientCinematics.html');
const prefix=source.slice(0,source.indexOf('      const OpeningCinematic='));
const context=vm.createContext({});
vm.runInContext(`${prefix}\nglobalThis.__opening={openingCinematicSceneAt,attachOpeningStoryboard};`,context);
const {openingCinematicSceneAt,attachOpeningStoryboard}=context.__opening;

class FakeClock{
  now=0;next=1;timers=new Map();
  setTimeout(callback,delay){const id=this.next++;this.timers.set(id,{at:this.now+delay,callback});return id;}
  clearTimeout(id){this.timers.delete(id);}
  tick(ms){const until=this.now+ms;while(true){const due=[...this.timers].filter(([,entry])=>entry.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;this.now=due[1].at;this.timers.delete(due[0]);due[1].callback();}this.now=until;}
}
class FakeImage{
  static instances=[];complete=false;naturalWidth=0;onload=null;onerror=null;
  constructor(){FakeImage.instances.push(this);}
  set src(value){this.url=value;}
  emitLoad(){this.complete=true;this.naturalWidth=1280;this.onload?.();}
  emitError(){this.onerror?.();}
}
const caseOf=()=>{
  FakeImage.instances=[];
  const clock=new FakeClock(),result={ready:0,scenes:[],failures:0,ends:0};
  const detach=attachOpeningStoryboard({onReady:()=>result.ready++,onScene:index=>result.scenes.push(index),onFail:()=>result.failures++,onEnd:()=>result.ends++},clock,FakeImage);
  return {clock,result,images:FakeImage.instances,detach};
};
assert([0,2.99,3,6,9,11,15].map(openingCinematicSceneAt).join(',')==='0,0,1,2,3,4,4','opening captions must follow the five scenes');
{
  const {clock,result,images,detach}=caseOf();
  assert(images.length===6,'all five scenes and the jade seal must preload');
  images.forEach(image=>image.emitLoad());images[0].emitLoad();
  assert(result.ready===1&&result.scenes.join(',')==='0','preloaded storyboard must start exactly once');
  clock.tick(11000);
  assert(result.scenes.join(',')==='0,1,2,3,4'&&result.ends===0,'storyboard must advance through all scenes');
  clock.tick(4000);
  assert(result.ends===1&&result.failures===0,'storyboard must complete at 15 seconds');detach();
}
{
  const {clock,result,images,detach}=caseOf();images[0].emitError();images[1].emitError();clock.tick(30000);
  assert(result.failures===1&&result.ready===0&&result.ends===0,'a missing scene must show the static fallback once');detach();
}
{
  const {clock,result,detach}=caseOf();clock.tick(8000);
  assert(result.failures===1&&result.ready===0,'slow image loading must show the static fallback');detach();
}
{
  const {clock,result,images,detach}=caseOf();images.forEach(image=>image.emitLoad());detach();clock.tick(30000);
  assert(result.ends===0&&result.scenes.join(',')==='0','leaving the cinematic must clear every scheduled scene');
}

for(const name of ['opening-poster','landscape','forbidden-city','coronation','edict-background','title-background','jade-seal']){
  const image=fs.readFileSync(path.join(root,`assets/cinematics/${name}.webp`));
  assert(image.toString('ascii',0,4)==='RIFF'&&image.toString('ascii',8,12)==='WEBP',`${name} WebP image is missing`);
}
assert(source.includes('reduceMotion')&&source.includes('進入遊戲')&&source.includes('opening-storyboard-frame')&&
  read('Styles.html').includes('@keyframes opening-storyboard-fade')&&
  read('AppState.html').includes('openingCinematicPending:true')&&read('AppState.html').includes('openingCinematicPending:false')&&
  read('AppWarAndMain.html').includes('gameState.openingCinematicPending||replayOpeningCinematic')&&
  read('ClientShell.html').includes('重播開局動畫')&&read('ClientContent.html').includes('【開局動畫】')&&
  read('ClientContent.html').includes("version:'v1.6.8'")&&
  read('.github/workflows/deploy-character-pages.yml').includes('assets/cinematics/*.webp')&&
  read('scripts/build-beta-preview.mjs').includes('QING_CINEMATIC_ASSET_BASE'),
  'opening playback, safe fallback, save state, manual, version, or asset publishing is missing');
console.log('Opening cinematic verified: six image assets, 15-second storyboard, fallback, saved state and replay.');
