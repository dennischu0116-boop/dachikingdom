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
vm.runInContext(`${prefix}\nglobalThis.__opening={openingCinematicSceneAt,openingCinematicMotionBlocked,attachOpeningStoryboard};`,context);
const {openingCinematicSceneAt,openingCinematicMotionBlocked,attachOpeningStoryboard}=context.__opening;

class FakeClock{
  now=0;next=1;timers=new Map();
  setTimeout(callback,delay){const id=this.next++;this.timers.set(id,{at:this.now+delay,callback});return id;}
  clearTimeout(id){this.timers.delete(id);}
  tick(ms){const until=this.now+ms;while(true){const due=[...this.timers].filter(([,entry])=>entry.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;this.now=due[1].at;this.timers.delete(due[0]);due[1].callback();}this.now=until;}
}
const caseOf=()=>{
  const clock=new FakeClock(),result={scenes:[],ends:0};
  const detach=attachOpeningStoryboard({onScene:index=>result.scenes.push(index),onEnd:()=>result.ends++},clock);
  return {clock,result,detach};
};
assert([0,2.99,3,6,9,11,15].map(openingCinematicSceneAt).join(',')==='0,0,1,2,3,4,4','opening captions must follow the five scenes');
assert(openingCinematicMotionBlocked(false,false)===false&&
  openingCinematicMotionBlocked(true,false)===true&&
  openingCinematicMotionBlocked(true,true)===false,
  'reduced motion must be optional when the player explicitly starts or replays the cinematic');
{
  const {clock,result,detach}=caseOf();
  clock.tick(2999);
  assert(result.scenes.length===0&&result.ends===0,'the first scene must begin without waiting for every image');
  clock.tick(1);
  assert(result.scenes.join(',')==='1','the second scene must start after three seconds');
  clock.tick(8000);
  assert(result.scenes.join(',')==='1,2,3,4'&&result.ends===0,'storyboard must advance through all five scenes');
  clock.tick(4000);
  assert(result.ends===1,'storyboard must complete at 15 seconds');detach();
}
{
  const {clock,result,detach}=caseOf();
  detach();clock.tick(30000);
  assert(result.ends===0&&result.scenes.length===0,'leaving the cinematic must clear every scheduled scene');
}
{
  const {clock,result,detach}=caseOf();
  clock.tick(11000);
  detach();clock.tick(30000);
  assert(result.ends===0&&result.scenes.join(',')==='1,2,3,4','skipping near the end must not complete twice');
}

for(const name of ['opening-poster','landscape','forbidden-city','coronation','edict-background','title-background','jade-seal']){
  const image=fs.readFileSync(path.join(root,`assets/cinematics/${name}.webp`));
  assert(image.toString('ascii',0,4)==='RIFF'&&image.toString('ascii',8,12)==='WEBP',`${name} WebP image is missing`);
}
const styles=read('Styles.html');
for(const effect of ['opening-camera-landscape','opening-camera-palace','opening-camera-coronation','opening-camera-edict','opening-camera-title','opening-haze-drift','opening-rays-shift','opening-gold-particle','opening-storyboard-stamp','opening-imprint','opening-title-reveal','opening-title-gleam']){
  assert(styles.includes(`@keyframes ${effect}`),`opening animation effect ${effect} is missing`);
}
assert(source.includes('reduceMotion')&&source.includes('進入遊戲')&&source.includes('opening-storyboard-frame')&&
  source.includes('播放動畫')&&source.includes('replay||forcePlay')&&
  source.includes('OPENING_CINEMATIC_PARTICLES.map')&&source.includes('opening-storyboard-imprint')&&source.includes('opening-title-gleam')&&
  source.includes('setFailedFrames(previous=>({...previous,[index]:true}))')&&source.includes('onError={()=>setSealFailed(true)}')&&
  !source.includes('new ImageType()')&&
  !styles.includes('.opening-storyboard-frame,.opening-storyboard-image,.opening-storyboard-seal { animation:none; }')&&
  styles.includes('.opening-storyboard-frame.is-active')&&styles.includes('transition:opacity .45s')&&
  read('AppState.html').includes('openingCinematicPending:true')&&read('AppState.html').includes('openingCinematicPending:false')&&
  read('AppWarAndMain.html').includes('gameState.openingCinematicPending||replayOpeningCinematic')&&
  read('AppWarAndMain.html').includes('replay={replayOpeningCinematic}')&&
  read('ClientShell.html').includes('重播開局動畫')&&read('ClientContent.html').includes('【開局動畫】')&&
  read('ClientContent.html').includes("version:'v1.6.9'")&&
  read('.github/workflows/deploy-character-pages.yml').includes('assets/cinematics/*.webp')&&
  read('scripts/build-beta-preview.mjs').includes('QING_CINEMATIC_ASSET_BASE'),
  'opening playback, safe fallback, save state, manual, version, or asset publishing is missing');
console.log('Opening cinematic verified: independent scenes, 15-second timeline, image fallback, saved state and replay.');
