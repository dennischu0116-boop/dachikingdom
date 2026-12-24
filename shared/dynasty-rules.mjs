// 大清帝國跨 GAS／Pages／SPA／Workers 的唯一規則來源。
// 此檔必須保持無 DOM、無 Date.now、無 Math.random 及無平台 API。
const DYNASTY_RULES_ENGINE_VERSION = 'dynasty-core-v2';
const CAMPAIGN_RULES_VERSION = 1;
const DEFAULT_CORRUPTION_RATE = 0.10;
const MIN_CORRUPTION_RATE = 0.05;
const MAX_CORRUPTION_RATE = 0.30;

const ANNUAL_TAX_POLICIES = Object.freeze({
  1:{incomeRate:1/3,stability:4,populationGrowth:1},
  2:{incomeRate:2/3,stability:2,populationGrowth:.5},
  3:{incomeRate:1,stability:0,populationGrowth:0},
  4:{incomeRate:4/3,stability:-2,populationGrowth:-.5},
  5:{incomeRate:5/3,stability:-5,populationGrowth:-1},
  6:{incomeRate:2,stability:-9,populationGrowth:-2},
  7:{incomeRate:7/3,stability:-14,populationGrowth:-3},
  8:{incomeRate:8/3,stability:-20,populationGrowth:-5},
  9:{incomeRate:3,stability:-27,populationGrowth:-8},
  10:{incomeRate:10/3,stability:-35,populationGrowth:-12}
});

const CHALLENGE_DEBUFFS = Object.freeze([
  {id:'recruitment',name:'募兵困難',icon:'🪖',points:[1,2,3],values:[15,30,45],unit:'%',description:'募兵實際人數降低'},
  {id:'income',name:'稅收不振',icon:'🪙',points:[1,2,3],values:[10,20,30],unit:'%',description:'正常年度正向歲入降低'},
  {id:'playerPower',name:'軍力受限',icon:'⚔️',points:[2,4,6],values:[10,20,30],unit:'%',description:'攻守戰我軍最終有效戰力降低'},
  {id:'enemyPower',name:'強敵環伺',icon:'👹',points:[2,4,6],values:[10,20,30],unit:'%',description:'攻守戰敵軍最終有效戰力提高'},
  {id:'energyCost',name:'政務繁重',icon:'⚡',points:[1,2,3],values:[10,20,30],unit:'%',description:'所有需要體力的行動消耗提高'},
  {id:'corruptionFloor',name:'貪腐難治',icon:'💸',points:[1,2,3],values:[10,15,20],unit:'%',description:'國家貪腐率最低值提高'},
  {id:'stabilityDrain',name:'民心動盪',icon:'💢',points:[1,2,3],values:[2,4,6],unit:'',description:'每年結算額外降低民心'}
].map(item=>Object.freeze({...item,points:Object.freeze(item.points),values:Object.freeze(item.values)})));
const CHALLENGE_DEBUFF_MAP = Object.freeze(Object.fromEntries(CHALLENGE_DEBUFFS.map(item=>[item.id,item])));

const DEFAULT_MINISTERS_SOURCE = Object.freeze([
  { id: 1, name: '索尼', civil: 88, military: 45, loyalty: 90, aptitude: 67, age: 48, avatar: '🦁' },
  { id: 2, name: '鰲拜', civil: 30, military: 98, loyalty: 40, aptitude: 64, age: 37, avatar: '🐯' },
  { id: 3, name: '蘇克薩哈', civil: 75, military: 60, loyalty: 70, aptitude: 68, age: 34, avatar: '🦊' },
  { id: 4, name: '遏必隆', civil: 65, military: 65, loyalty: 80, aptitude: 65, age: 33, avatar: '🐹' },
  { id: 5, name: '施琅', civil: 40, military: 92, loyalty: 85, aptitude: 66, age: 26, avatar: '🦈' },
  { id: 6, name: '范文程', civil: 95, military: 20, loyalty: 95, aptitude: 58, age: 52, avatar: '🐢' },
  { id: 7, name: '納蘭明珠', civil: 92, military: 50, loyalty: 85, aptitude: 71, age: 22, avatar: '🦚' },
  { id: 8, name: '周培公', civil: 94, military: 88, loyalty: 95, aptitude: 91, age: 20, avatar: '🐲' },
  { id: 9, name: '姚啟聖', civil: 89, military: 70, loyalty: 60, aptitude: 80, age: 31, avatar: '🐍' },
  { id: 10, name: '李光地', civil: 85, military: 30, loyalty: 88, aptitude: 58, age: 20, avatar: '🦉' },
  { id: 11, name: '納蘭性德', civil: 90, military: 80, loyalty: 100, aptitude: 85, age: 20, avatar: '🦋' }
].map(Object.freeze));
const DEFAULT_PROVINCES_SOURCE = Object.freeze([
  Object.freeze({ id: 1, name: '京師', development: 40, officials: Object.freeze([null, null]) }),
  Object.freeze({ id: 2, name: '江寧', development: 50, officials: Object.freeze([null, null]) })
]);
const DEFAULT_CONSORTS_SOURCE = Object.freeze([
  Object.freeze({ id: 1, name: '富察氏', title: '孝賢', rank: '皇后', affection: 80, bio: '賢良淑德', isSoulmate: false, inColdPalace: false }),
  Object.freeze({ id: 2, name: '烏拉那拉氏', title: '', rank: '貴妃', affection: 60, bio: '性格剛烈', isSoulmate: false, inColdPalace: false }),
  Object.freeze({ id: 3, name: '高佳氏', title: '慧', rank: '貴妃', affection: 75, bio: '溫婉可人', isSoulmate: false, inColdPalace: false })
]);

const clone = value => JSON.parse(JSON.stringify(value));
const finite = (value,fallback=0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const roundPopulation = value => Math.max(0,Math.round(finite(value)*10)/10);
const normalizeAnnualTaxRate = value => Math.max(1,Math.min(10,Math.round(finite(value,3)||3)));
const getAnnualTaxPolicy = value => ANNUAL_TAX_POLICIES[normalizeAnnualTaxRate(value)];
const emptyChallengeConfig = () => Object.fromEntries(CHALLENGE_DEBUFFS.map(item=>[item.id,0]));
const normalizeChallengeConfig = raw => Object.fromEntries(CHALLENGE_DEBUFFS.map(item=>[
  item.id,Math.max(0,Math.min(3,Math.floor(finite(raw?.[item.id]))))
]));
const calculateChallengePoints = raw => {
  const config=normalizeChallengeConfig(raw);
  return CHALLENGE_DEBUFFS.reduce((sum,item)=>sum+(config[item.id]?item.points[config[item.id]-1]:0),0);
};
const challengeValueFor = (mode,raw,id) => {
  const rank=mode==='challenge'?normalizeChallengeConfig(raw)[id]||0:0,definition=CHALLENGE_DEBUFF_MAP[id];
  return rank&&definition?definition.values[rank-1]:0;
};
const normalizeCorruptionRate = (rawRate,modeOrState='standard',challengeConfig={}) => {
  const state=modeOrState&&typeof modeOrState==='object'?modeOrState:null;
  const mode=state?.gameMode||modeOrState;
  const config=state?.challengeConfig||challengeConfig;
  const challengeFloor=mode==='challenge'?challengeValueFor(mode,config,'corruptionFloor')/100:0;
  const floor=Math.max(MIN_CORRUPTION_RATE,challengeFloor);
  const parsed=rawRate===undefined||rawRate===null||rawRate===''?DEFAULT_CORRUPTION_RATE:Number(rawRate);
  const safe=Number.isFinite(parsed)?parsed:DEFAULT_CORRUPTION_RATE;
  return Math.round(Math.max(floor,Math.min(MAX_CORRUPTION_RATE,safe))*10000)/10000;
};
const calculateAnnualCorruptionCost = (annualIncome,rate,mode='standard',challengeConfig={}) =>
  Math.floor(Math.max(0,finite(annualIncome))*normalizeCorruptionRate(rate,mode,challengeConfig));
const normalizeCustomName = (raw,maximum) => String(raw??'').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g,'')
  .replace(/\s+/g,' ').trim().slice(0,maximum);

const initialMaxMinister = DEFAULT_MINISTERS_SOURCE.reduce((acc,curr)=>{
  const score=curr.civil+curr.military;
  return score>acc.score?{name:curr.name,score}:acc;
},{name:'無',score:0});

const createInitialDynastyCore = (input={}) => {
  const challengeConfig=normalizeChallengeConfig(input.challengeConfig);
  const challengePoints=calculateChallengePoints(challengeConfig);
  const mode=input.mode==='challenge'&&challengePoints>0?'challenge':'standard';
  const finalConfig=mode==='challenge'?challengeConfig:emptyChallengeConfig();
  const eraName=normalizeCustomName(input.eraName,4);
  const playerName=normalizeCustomName(input.playerName,16);
  if(input.requireNames!==false&&(!eraName||!playerName))throw new Error('TRUSTED_NAMES_REQUIRED');
  return {
    rulesEngineVersion:DYNASTY_RULES_ENGINE_VERSION,campaignVersion:CAMPAIGN_RULES_VERSION,
    gameMode:mode,challengeConfig:finalConfig,challengePoints:mode==='challenge'?challengePoints:0,
    challengeVersion:mode==='challenge'?1:0,year:1,dynastyYear:1,eraName,playerName,
    treasury:3000,population:3000,annualTaxRate:3,army:50,stability:70,health:100,energy:100,
    age:16,accessionAge:16,civil:60,military:60,corruptionRate:normalizeCorruptionRate(DEFAULT_CORRUPTION_RATE,mode,finalConfig),
    ministers:clone(DEFAULT_MINISTERS_SOURCE),provinces:clone(DEFAULT_PROVINCES_SOURCE),consorts:clone(DEFAULT_CONSORTS_SOURCE),
    childrenList:[],centralOfficials:{primeMinister:null,revenueMinister:null,warMinister:null},
    unlockedTechs:[],techProgress:{},inventory:{},lostProvinces:[],conqueredEnemies:[],
    nationalPolicies:{active:{land:'none',army:'none',morale:'none',tax:'none'},pending:{},changedYear:{},everSelected:{},recoveredIds:[],incomeRelief:{},disbandBonusYear:null},
    statsHistory:{maxMinister:clone(initialMaxMinister),maxChild:{name:'無',score:0},maxTreasury:1000,maxConsortCount:3,maxDescendantCount:0}
  };
};

const calculateAnnualDomesticIncome = input => {
  const population=Math.max(0,finite(input.population)),stability=finite(input.stability),taxRate=normalizeAnnualTaxRate(input.annualTaxRate);
  const taxPolicy=getAnnualTaxPolicy(taxRate),provinces=Array.isArray(input.provinces)?input.provinces:[];
  let totalCivilBonus=0,marketCivilBonus=0,reliefCivilBonus=0;
  provinces.forEach(province=>{
    const weighted=Math.max(0,finite(province.development))*(1+finite(province.governorCivil)/200);
    totalCivilBonus+=weighted;
    if(province.marketEligible)marketCivilBonus+=weighted;
    reliefCivilBonus+=weighted*Math.max(0,Math.min(1,finite(province.reliefRate)));
  });
  const baseIncome=600,taxableStability=Math.min(100,Math.max(0,stability));
  const basePopulationTax=Math.floor(population*.10*(taxableStability/100));
  const populationPolicyLoss=Math.max(0,Math.min(1,finite(input.populationPolicyLoss)));
  const popTax=Math.floor(basePopulationTax*taxPolicy.incomeRate*(1+finite(input.yangYuhuanIncomePercent)/100)*(1-populationPolicyLoss));
  const baseProvIncome=Math.floor(basePopulationTax*(totalCivilBonus/100)*.8);
  const grossProvIncome=Math.floor(baseProvIncome*(1+finite(input.localIncomeBonus))*(1+finite(input.xiaoQiaoIncomePercent)/100));
  const marketBonus=totalCivilBonus?Math.floor(grossProvIncome*marketCivilBonus/totalCivilBonus*.1):0;
  const reliefLoss=totalCivilBonus?Math.round(grossProvIncome*reliefCivilBonus/totalCivilBonus):0;
  const localPenalty=Math.max(0,Math.min(1,finite(input.localIncomePenalty)));
  const provIncome=Math.max(0,Math.floor((grossProvIncome+marketBonus-reliefLoss)*(1-localPenalty)));
  const unchangedIncomeBase=baseIncome+basePopulationTax+provIncome;
  const ministryIncome=Math.floor(unchangedIncomeBase*(finite(input.revenueMinisterCivil)/500));
  const techIncome=Math.floor(unchangedIncomeBase*finite(input.taxBonus));
  const subtotal=baseIncome+popTax+provIncome+ministryIncome+techIncome;
  const special= input.revenueMinisterSpecialId==='xiao_he'?Math.floor(subtotal*.08):0;
  const rawTotal=subtotal+special,challengeReduction=challengeValueFor(input.mode,input.challengeConfig,'income');
  const total=Math.floor(rawTotal*(1-challengeReduction/100));
  return {base:baseIncome,pop:popTax,basePopulationTax,prov:provIncome,ministry:ministryIncome,tech:techIncome,
    special,taxRate,rawTotal,challengeReduction,challengeLoss:rawTotal-total,total};
};

const calculateAnnualExpenses = input => {
  const baseArmyCost=Math.max(0,finite(input.army))*4;
  const newArmyExtra=input.hasNewArmy?Math.floor(baseArmyCost*.3):0;
  const army=Math.floor((baseArmyCost+newArmyExtra)*finite(input.armyMaintenanceMultiplier,1)*
    (1-finite(input.yuJiDiscountPercent)/100)*finite(input.armyPolicyMultiplier,1));
  const rawPalace=150+Math.max(0,Math.floor(finite(input.activeConsortCount)))*30+
    Math.max(0,Math.floor(finite(input.childCount)))*20;
  const palaceDiscount=Math.min(50,Math.max(0,finite(input.weiZifuDiscountPercent)));
  const yangYuhuanCost=input.yangYuhuanActive?100:0;
  const basePalace=150+Math.floor((rawPalace-150)*(1-palaceDiscount/100))+yangYuhuanCost;
  const palace=Math.floor(basePalace*finite(input.palacePolicyMultiplier,1));
  const baseSalary=Math.floor(Math.max(0,Math.floor(finite(input.ministerCount)))*20*(1-finite(input.luZhiSalaryDiscountPercent)/100));
  const salary=Math.floor(baseSalary*finite(input.salaryPolicyMultiplier,1));
  const baseCorruptionRate=normalizeCorruptionRate(input.corruptionRate,input.mode,input.challengeConfig);
  const corruptionRate=normalizeCorruptionRate(baseCorruptionRate+finite(input.corruptionPolicyRateBonus),input.mode,input.challengeConfig);
  const corruptionLossMultiplier=finite(input.corruptionPolicyMultiplier,1);
  const corruption=Math.floor(calculateAnnualCorruptionCost(input.incomeTotal,corruptionRate,input.mode,input.challengeConfig)*
    (1-finite(input.luZhiCorruptionDiscountPercent)/100)*corruptionLossMultiplier);
  const royalAcademy=Math.max(0,finite(input.royalAcademy)),ministerAcademy=Math.max(0,finite(input.ministerAcademy));
  const total=army+palace+salary+corruption+royalAcademy+ministerAcademy;
  return {army,palace,salary,corruption,basePalace,baseSalary,baseCorruptionRate,corruptionRate,corruptionLossMultiplier,
    tech:0,royalAcademy,ministerAcademy,academy:royalAcademy+ministerAcademy,total,
    baseArmyCost,newArmyExtra,rawPalace,palaceDiscount,yangYuhuanCost};
};

const settleAnnualResourceCore = input => {
  const treasury=finite(input.treasury),incomeTotal=finite(input.incomeTotal),expenseTotal=finite(input.expenseTotal);
  const nextTreasury=treasury+incomeTotal-expenseTotal;
  const debtPenalty=nextTreasury<0?5+Math.floor(Math.abs(nextTreasury)/500):0;
  const taxPolicy=getAnnualTaxPolicy(input.annualTaxRate);
  const stability=finite(input.stability)+finite(input.inspectorMorale,Math.floor(finite(input.militaryStabilityBonus)/50))+
    finite(input.policyAnnualMorale)-debtPenalty-
    finite(input.techStabilityPenalty)+finite(input.yangYuhuanStability)+finite(input.daQiaoStability)-
    finite(input.luZhiStability)+finite(input.foreignConquestStability)+taxPolicy.stability-
    challengeValueFor(input.mode,input.challengeConfig,'stabilityDrain');
  const populationStart=roundPopulation(input.population);
  const baseGrowthRate=Math.min(3,1+Math.max(0,Math.floor(finite(input.provinceCount)))*.5);
  const agriculturalGrowthMultiplier=input.hasAgriculturalReform?1.2:1;
  const naturalGrowthRate=baseGrowthRate*agriculturalGrowthMultiplier*(1+finite(input.daQiaoPopulationPercent)/100)*
    finite(input.policyNaturalGrowthMultiplier,1);
  const totalGrowthRate=naturalGrowthRate+taxPolicy.populationGrowth;
  const population=roundPopulation(populationStart*(1+totalGrowthRate/100));
  const healthDecay=finite(input.age)>50?3:1;
  const finalHealthDecay=healthDecay+(finite(input.energy)<10?5:0);
  return {treasury:nextTreasury,debtPenalty,stability,population,populationStart,
    baseGrowthRate,agriculturalGrowthMultiplier,naturalGrowthRate,totalGrowthRate,
    health:Math.max(0,finite(input.health)-finalHealthDecay),healthDecay:finalHealthDecay};
};

const calculateInitialAnnualCore = state => {
  const revenueMinister=(state.ministers||[]).find(item=>String(item.id)===String(state.centralOfficials?.revenueMinister));
  const income=calculateAnnualDomesticIncome({population:state.population,stability:state.stability,annualTaxRate:state.annualTaxRate,
    provinces:(state.provinces||[]).map(province=>({development:province.development,
      governorCivil:(state.ministers||[]).find(item=>String(item.id)===String(province.officials?.[0]))?.civil||0,
      marketEligible:false,reliefRate:0})),revenueMinisterCivil:revenueMinister?.civil||0,
    revenueMinisterSpecialId:revenueMinister?.specialId||null,localIncomeBonus:0,taxBonus:0,populationPolicyLoss:0,
    localIncomePenalty:0,yangYuhuanIncomePercent:0,xiaoQiaoIncomePercent:0,mode:state.gameMode,challengeConfig:state.challengeConfig});
  const expenses=calculateAnnualExpenses({army:state.army,hasNewArmy:false,armyMaintenanceMultiplier:1,yuJiDiscountPercent:0,
    armyPolicyMultiplier:1,activeConsortCount:(state.consorts||[]).filter(item=>!item.inColdPalace).length,
    childCount:(state.childrenList||[]).length,weiZifuDiscountPercent:0,yangYuhuanActive:false,
    ministerCount:(state.ministers||[]).length,luZhiSalaryDiscountPercent:0,incomeTotal:income.total,
    corruptionRate:state.corruptionRate,mode:state.gameMode,challengeConfig:state.challengeConfig,
    luZhiCorruptionDiscountPercent:0,royalAcademy:0,ministerAcademy:0});
  const resources=settleAnnualResourceCore({treasury:state.treasury,incomeTotal:income.total,expenseTotal:expenses.total,
    stability:state.stability,militaryStabilityBonus:0,techStabilityPenalty:0,yangYuhuanStability:0,daQiaoStability:0,
    luZhiStability:0,foreignConquestStability:0,annualTaxRate:state.annualTaxRate,mode:state.gameMode,
    challengeConfig:state.challengeConfig,population:state.population,provinceCount:(state.provinces||[]).length,
    hasAgriculturalReform:false,daQiaoPopulationPercent:0,health:state.health,age:state.age,energy:state.energy});
  return {income,expenses,resources};
};

const QingDynastyRules=Object.freeze({DYNASTY_RULES_ENGINE_VERSION,CAMPAIGN_RULES_VERSION,DEFAULT_CORRUPTION_RATE,
  MIN_CORRUPTION_RATE,MAX_CORRUPTION_RATE,ANNUAL_TAX_POLICIES,CHALLENGE_DEBUFFS,CHALLENGE_DEBUFF_MAP,
  defaultMinisters:()=>clone(DEFAULT_MINISTERS_SOURCE),defaultProvinces:()=>clone(DEFAULT_PROVINCES_SOURCE),
  defaultConsorts:()=>clone(DEFAULT_CONSORTS_SOURCE),roundPopulation,normalizeAnnualTaxRate,getAnnualTaxPolicy,
  emptyChallengeConfig,normalizeChallengeConfig,calculateChallengePoints,challengeValueFor,normalizeCorruptionRate,
  calculateAnnualCorruptionCost,normalizeCustomName,createInitialDynastyCore,calculateAnnualDomesticIncome,
  calculateAnnualExpenses,settleAnnualResourceCore,calculateInitialAnnualCore});

export {DYNASTY_RULES_ENGINE_VERSION,CAMPAIGN_RULES_VERSION,DEFAULT_CORRUPTION_RATE,MIN_CORRUPTION_RATE,
  MAX_CORRUPTION_RATE,ANNUAL_TAX_POLICIES,CHALLENGE_DEBUFFS,CHALLENGE_DEBUFF_MAP,roundPopulation,
  normalizeAnnualTaxRate,getAnnualTaxPolicy,emptyChallengeConfig,normalizeChallengeConfig,calculateChallengePoints,
  challengeValueFor,normalizeCorruptionRate,calculateAnnualCorruptionCost,normalizeCustomName,createInitialDynastyCore,
  calculateAnnualDomesticIncome,calculateAnnualExpenses,settleAnnualResourceCore,calculateInitialAnnualCore};
export default QingDynastyRules;
