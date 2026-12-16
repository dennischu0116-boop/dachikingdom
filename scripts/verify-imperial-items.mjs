import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync('ClientCore.html','utf8');
const start=source.indexOf('      const INVENTORY_SCHEMA_VERSION = 2;');
const end=source.indexOf('      // 健康 100 時每年最多',start);
assert(start>=0&&end>start);
let seed=0x31415926;
const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/2**32;};
const math=Object.create(Math);math.random=random;
let serial=0;
const context={Math:math,console,royalNewId:prefix=>`${prefix}_${++serial}`,
  TECHNOLOGY_MAP:{agricultural_reform:{name:'農政改良'}},getFertility:()=>67};
vm.runInNewContext(source.slice(start,end)+`;globalThis.api={IMPERIAL_ITEMS,IMPERIAL_ITEM_MAP,IMPERIAL_ITEM_POOLS,
  createYearlyImperialShop,normalizeInventoryState,drawInventoryItem,imperialHealthAgeFactor,
  applyImperialItemTransaction,claimImperialItemReward,grantInventoryItem,consumeImperialBattleHorse,
  migrateImperialFixedRewards,createSpecialAdventureEvent,generateDynamicEvent};`,context);
const api=context.api,items=api.IMPERIAL_ITEMS;
assert.equal(items.length,56);
assert.equal(new Set(items.map(item=>item.id)).size,56);
for(const [rarity,count] of Object.entries({common:6,rare:21,legendary:29}))
  assert.equal(items.filter(item=>item.rarity===rarity).length,count);
assert.equal(items.filter(item=>item.price).length,17);
assert.equal(items.filter(item=>item.exclusiveNationId).length,20);
assert.equal(api.IMPERIAL_ITEM_POOLS.GENERAL.length,34);
for(const id of ['ginseng','century_ginseng','palace_elixir','imperial_silk','imperial_gold','gold_hairpin',
  'jade_ruyi','night_pearl','primer','art_of_war','rule_classic','wumu_book','revival_pill'])assert(api.IMPERIAL_ITEM_MAP[id]);
let ginsengYears=0;
for(let year=1;year<=10000;year++){
  const stock=api.createYearlyImperialShop(year),ids=stock.map(card=>card.itemId);
  assert.equal(stock.length,16);
  assert.equal(new Set(stock.map(card=>card.id)).size,16);
  assert(ids.every(id=>api.IMPERIAL_ITEM_MAP[id]?.price));
  assert(ids.filter(id=>id==='imperial_tonic').length<=2);
  assert(ids.filter(id=>id==='ginseng').length<=1);
  assert(ids.filter(id=>api.IMPERIAL_ITEM_MAP[id].rarity==='common').length>=10);
  for(const item of items.filter(item=>item.price&&item.rarity==='common'))assert(ids.includes(item.id));
  const rareIds=ids.filter(id=>api.IMPERIAL_ITEM_MAP[id].rarity==='rare'&&id!=='ginseng');
  assert.equal(new Set(rareIds).size,rareIds.length);
  if(ids.includes('ginseng'))ginsengYears++;
}
assert(Math.abs(ginsengYears/10000-.1)<.025,`人參上架率 ${ginsengYears/10000}`);
const old={dynastyYear:5,inventory:{ginseng:2},pendingItemRewards:[{itemId:'imperial_silk',quantity:3}],
  imperialShopYear:5,imperialShopStock:[{id:'old',itemId:'ginseng',sold:true}]};
const migrated=api.normalizeInventoryState(old),migratedAgain=api.normalizeInventoryState(migrated);
assert.equal(migrated.inventory.ginseng,2);assert.equal(migrated.inventory.imperial_silk,3);
assert.equal(migratedAgain.inventory.imperial_silk,3);assert.equal(migrated.imperialShopStock[0].id,'old');
assert.equal(migrated.pendingItemRewards.length,0);
assert.equal(api.normalizeInventoryState({dynastyYear:1,inventorySchemaVersion:2,inventory:{}}).inventoryMigrationBackup,undefined);
for(const [age,factor] of [[50,1],[51,.9],[60,.9],[61,.8],[70,.8],[71,.7],[80,.7],[81,.6],[90,.6],[91,.5],[100,.5],[101,.4]])
  assert.equal(api.imperialHealthAgeFactor(age),factor);
const base={dynastyYear:10,age:61,health:80,energy:100,treasury:2000,inventory:{ginseng:2,dragon_seal:1},
  ministers:[{id:'m',loyalty:50}],consorts:[],childrenList:[],royalFamily:[]};
const used=api.applyImperialItemTransaction(base,[{itemId:'ginseng',kind:'emperor',targetId:'emperor',quantity:2}]);
assert.equal(used.error,null);assert.equal(used.state.health,83.2);assert.equal(used.state.energy,120);
assert.equal(used.state.inventory.ginseng,undefined);
const fullHealth=api.applyImperialItemTransaction({...base,health:100,energy:20,inventory:{ginseng:1}},
  [{itemId:'ginseng',kind:'emperor',targetId:'emperor',quantity:1}]);
assert.equal(fullHealth.state.health,100);assert.equal(fullHealth.state.energy,30);
assert.equal(fullHealth.state.inventory.ginseng,undefined);
const cappedLoyalty=api.applyImperialItemTransaction({...base,inventory:{imperial_silk:1},ministers:[{id:'m',loyalty:100}]},
  [{itemId:'imperial_silk',kind:'minister',targetId:'m',quantity:1}]);
assert(cappedLoyalty.error);assert.equal(cappedLoyalty.state.inventory.imperial_silk,1);
const invalid=api.applyImperialItemTransaction(base,[{itemId:'ginseng',kind:'emperor',targetId:'emperor',quantity:1},
  {itemId:'dragon_seal',kind:'minister',targetId:'m',quantity:1}]);
assert(invalid.error);assert.equal(invalid.state.health,80);assert.equal(invalid.state.inventory.ginseng,2);
const group=api.applyImperialItemTransaction(base,[{itemId:'dragon_seal',kind:'all',quantity:1}]);
assert.equal(group.state.ministers[0].loyalty,70);
const fertility=api.applyImperialItemTransaction({...base,inventory:{jade_ruyi:1},consorts:[{id:'c',affection:50}]},
  [{itemId:'jade_ruyi',kind:'consort',targetId:'c',quantity:1}]);
assert.equal(fertility.state.consorts[0].fertility,72);
const training=api.applyImperialItemTransaction({...base,inventory:{master_tutoring_decree:2},
  childrenList:[{id:'r',civil:50,military:50,aptitude:75}]},
  [{itemId:'master_tutoring_decree',kind:'royal',targetId:'r',quantity:2}]);
assert.equal(training.state.childrenList[0].itemTeacherUntilYear,20);
const claimed=api.claimImperialItemReward(base,'fixed:test','ginseng','測試');
const claimedAgain=api.claimImperialItemReward(claimed,'fixed:test','ginseng','測試');
assert.equal(claimed.inventory.ginseng,3);assert.equal(claimedAgain.inventory.ginseng,3);
const horse={...base,ministers:[{id:'m',horseBattleCharges:2}]};
const spent=api.consumeImperialBattleHorse(horse,'m','battle:1');
assert.equal(spent.ministers[0].horseBattleCharges,1);
assert.equal(api.consumeImperialBattleHorse(spent,'m','battle:1').ministers[0].horseBattleCharges,1);
const retro=api.migrateImperialFixedRewards({...base,unlockedTechs:['agricultural_reform'],
  expedition:{A:{countries:{foreign_joseon:{completionClaimed:true}}},B:{highestCleared:57}}});
assert.equal(retro.inventory.complete_restoration_pill,1);
assert.equal(retro.inventory.century_ginseng,1);
assert.equal(retro.imperialLegacyEndlessItemMilestoneFloor,50);
assert.equal(api.migrateImperialFixedRewards(retro).inventory.century_ginseng,1);
const sample={};for(let i=0;i<100000;i++){const id=api.drawInventoryItem('GENERAL');sample[id]=(sample[id]||0)+1;}
assert(!sample.revival_pill&&!sample.civil_martial_heavenly_book);
const rarity={common:0,rare:0,legendary:0};Object.entries(sample).forEach(([id,count])=>rarity[api.IMPERIAL_ITEM_MAP[id].rarity]+=count);
assert(Math.abs(rarity.common/100000-.65)<.015);
assert(Math.abs(rarity.rare/100000-.30)<.015);
assert(Math.abs(rarity.legendary/100000-.05)<.006);
const adventureCounts={},annualCounts={};
for(let i=0;i<100000;i++){
  const event=api.createSpecialAdventureEvent({treasury:2000});
  adventureCounts[event.title]=(adventureCounts[event.title]||0)+1;
  const annual=api.generateDynamicEvent({treasury:2000});
  if(annual)annualCounts[annual.title]=(annualCounts[annual.title]||0)+1;
}
assert.equal(Object.keys(adventureCounts).length,10);
assert.equal(Object.keys(annualCounts).length,5);
assert(Math.abs(adventureCounts['異人獻丹']/100000-1/26)<.003);
assert(Math.abs(adventureCounts['天書現世']/100000-1/26)<.003);
assert(Math.abs(annualCounts['天降奇書']/100000-.15*2/51)<.003);
const diplomacySource=fs.readFileSync('ClientContent.html','utf8');
const affairStart=diplomacySource.indexOf('      const tributeChanceForRelation=');
const affairEnd=diplomacySource.indexOf('      const completeAnnualAffair=',affairStart);
assert(affairStart>=0&&affairEnd>affairStart);
const diplomacyContext={Math,FOREIGN_NATIONS:[{id:'foreign_joseon',name:'朝鮮王朝'}],
  normalizeEnemyDiplomacy:raw=>raw,foreignNationIsSubject:()=>true};
vm.runInNewContext(diplomacySource.slice(affairStart,affairEnd)+
  ';globalThis.prepareAnnualAffair=prepareAnnualAffair;',diplomacyContext);
const subject={pendingBattleLines:[],enemyDiplomacy:{foreign_joseon:{relation:100,lastTributeYear:3,lastTreasureTributeYear:null}}};
assert(diplomacyContext.prepareAnnualAffair(subject,3,()=>0));
subject.enemyDiplomacy.foreign_joseon.lastTreasureTributeYear=2;
assert.equal(diplomacyContext.prepareAnnualAffair(subject,3,()=>0),null);
console.log(`Imperial items passed: 56 definitions, 10,000 annual shops, 100,000 general draws and 100,000 event draws; ginseng ${ginsengYears/10000}, rarity ${JSON.stringify(rarity)}.`);
