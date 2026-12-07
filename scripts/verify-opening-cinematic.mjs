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
vm.runInContext(`${prefix}\nglobalThis.__opening={openingCinematicSceneAt,attachOpeningPlayback};`,context);
const {openingCinematicSceneAt,attachOpeningPlayback}=context.__opening;

class FakeClock{
  now=0;next=1;timers=new Map();
  setTimeout(callback,delay){const id=this.next++;this.timers.set(id,{at:this.now+delay,callback});return id;}
  clearTimeout(id){this.timers.delete(id);}
  tick(ms){const until=this.now+ms;while(true){const due=[...this.timers].filter(([,entry])=>entry.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;this.now=due[1].at;this.timers.delete(due[0]);due[1].callback();}this.now=until;}
}
class FakeVideo{
  listeners=new Map();currentTime=0;plays=0;pauses=0;
  addEventListener(name,callback){const set=this.listeners.get(name)||new Set();set.add(callback);this.listeners.set(name,set);}
  removeEventListener(name,callback){this.listeners.get(name)?.delete(callback);}
  emit(name){for(const callback of this.listeners.get(name)||[])callback();}
  load(){}
  play(){this.plays++;return Promise.resolve();}
  pause(){this.pauses++;}
}
const caseOf=()=>{
  const video=new FakeVideo(),clock=new FakeClock(),result={scenes:[],failures:0,ends:0};
  const detach=attachOpeningPlayback(video,{onScene:index=>result.scenes.push(index),onFail:()=>result.failures++,onEnd:()=>result.ends++},clock);
  return {video,clock,result,detach};
};
assert([0,2.99,3,6,9,11,15].map(openingCinematicSceneAt).join(',')==='0,0,1,2,3,4,4','opening captions must follow the five scenes');
{
  const {video,result,detach}=caseOf();
  video.emit('loadeddata');video.currentTime=9.5;video.emit('timeupdate');video.emit('ended');video.emit('ended');video.emit('error');
  assert(video.plays===1&&result.scenes.join(',')==='3'&&result.ends===1&&result.failures===0,'normal playback must complete exactly once');
  detach();
}
{
  const video=new FakeVideo(),clock=new FakeClock();video.readyState=2;
  let failures=0;
  const detach=attachOpeningPlayback(video,{onScene:()=>{},onFail:()=>failures++,onEnd:()=>{}},clock);
  assert(video.plays===1&&failures===0,'a video already loaded when listeners attach must play immediately');detach();
}
{
  const {video,clock,result,detach}=caseOf();clock.tick(5000);
  assert(result.failures===1&&video.pauses>0,'an unresponsive video must reach the fallback');detach();
}
{
  const {video,clock,result,detach}=caseOf();video.emit('loadeddata');video.emit('stalled');clock.tick(3500);
  assert(result.failures===1,'a stalled video must reach the fallback');detach();
}
{
  const video=new FakeVideo(),clock=new FakeClock();let failures=0;
  video.load=()=>{throw new Error('media blocked');};
  const detach=attachOpeningPlayback(video,{onScene:()=>{},onFail:()=>failures++,onEnd:()=>{}},clock);
  assert(failures===1,'a media load exception must reach the fallback');detach();
}
{
  const video=new FakeVideo(),clock=new FakeClock();let failures=0;
  video.play=()=>Promise.reject(new Error('autoplay rejected'));
  const detach=attachOpeningPlayback(video,{onScene:()=>{},onFail:()=>failures++,onEnd:()=>{}},clock);
  video.emit('loadeddata');await Promise.resolve();
  assert(failures===1,'autoplay rejection must reach the fallback');detach();
}
{
  const {video,clock,result,detach}=caseOf();detach();clock.tick(21000);video.emit('error');
  assert(result.failures===0&&result.ends===0,'unmounted playback must not deliver late events');
}

const video=fs.readFileSync(path.join(root,'assets/cinematics/opening-v1.6.7.mp4'));
const poster=fs.readFileSync(path.join(root,'assets/cinematics/opening-poster.webp'));
assert(video.toString('ascii',4,8)==='ftyp'&&video.length<4_000_000,'opening MP4 is missing or unexpectedly large');
assert(poster.toString('ascii',0,4)==='RIFF'&&poster.toString('ascii',8,12)==='WEBP','opening fallback poster is missing');
assert(read('AppState.html').includes('openingCinematicPending:true')&&read('AppState.html').includes('openingCinematicPending:false')&&
  read('AppWarAndMain.html').includes('gameState.openingCinematicPending||replayOpeningCinematic')&&
  !read('ClientContent.html').includes('openingCinematicPending: true'),
  'opening must start only for new dynasties and clear its saved pending state');
assert(read('ClientShell.html').includes('重播開局動畫')&&read('ClientContent.html').includes('【開局動畫】')&&
  read('ClientContent.html').includes("version:'v1.6.7'")&&
  read('.github/workflows/deploy-character-pages.yml').includes('assets/cinematics/opening-v1.6.7.mp4')&&
  read('scripts/build-beta-preview.mjs').includes('QING_CINEMATIC_ASSET_BASE'),
  'opening replay, manual, release notes, or asset publishing is missing');
console.log('Opening cinematic verified: playback, failure fallback, new-save state and published assets.');
