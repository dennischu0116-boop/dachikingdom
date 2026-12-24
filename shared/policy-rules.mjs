const POLICY_RULES_ENGINE_VERSION='dynasty-policy-v2';
// 正式 v1.7.11 國策公式；由 main 的 ClientPolicies.html 原式抽取，GAS／Pages／SPA／Workers 共用。
const NATIONAL_POLICY_CATEGORIES=[
  {id:'land',label:'土地發展',icon:'🏞️'},
  {id:'army',label:'軍隊',icon:'⚔️'},
  {id:'morale',label:'民心',icon:'💗'},
  {id:'tax',label:'稅收',icon:'💰'}
];
const NATIONAL_POLICY_OPTIONS={
  land:[
    {id:'rapid_build',label:'加緊營建',gain:'建設發展 +60%',cost:'建設銀兩 +30%'},
    {id:'frugal_build',label:'節用修築',gain:'建設銀兩 -40%',cost:'建設發展 -20%（最低 +1）'},
    {id:'war_rebuild',label:'經略州郡',gain:'每年依財力使各省發展 +2，不耗體力',cost:'每省支付普通建設每點成本的 90%'}
  ],
  army:[
    {id:'rapid_recruit',label:'急募擴軍',gain:'募兵軍力 +40%',cost:'募兵銀兩 +20%、民心 -3；人口按實得軍力消耗'},
    {id:'border_rotation',label:'整軍經武',gain:'進攻有效戰力 +15%、防守有效戰力 +30%',cost:'年度軍費 +20%'},
    {id:'veteran_farms',label:'軍屯養兵',gain:'年度軍費 -25%',cost:'進攻有效戰力 -15%、募兵軍力 -20%'}
  ],
  morale:[
    {id:'benevolent_rule',label:'寬政養民',gain:'稅率不高於 3 成時年度民心 +3、自然人口成長 +30%',cost:'生效時年度人口稅收 -15%'},
    {id:'war_relief',label:'安民撫軍',gain:'年度民心 +1、戰勝民心 +3、戰敗民心損失 -50%、戰損 -15%',cost:'每場符合條件的戰爭銀兩 +20%'},
    {id:'disaster_relief',label:'賑災優先',gain:'年度民心 +1、自然人口成長 +10%、天災民心損失 -60%、人口損失 -50%',cost:'年度地方上繳 -5%'}
  ],
  tax:[
    {id:'new_land_relief',label:'整飭吏治',gain:'年度實際貪腐損耗 -40%',cost:'年度官員俸祿 +25%'},
    {id:'border_market',label:'關市通商',gain:'所有發展達 60 的省份地方上繳 +10%',cost:'人口稅收 -10%、年度有效貪腐率 +3 個百分點'},
    {id:'disaster_reserve',label:'節流理財',gain:'官員俸祿、宮廷用度 -40%，科技研發銀兩 -20%',cost:'科舉銀兩 +30%、官員培訓銀兩 +25%'}
  ]
};
const createNationalPolicies=()=>({active:{land:'none',army:'none',morale:'none',tax:'none'},pending:{},changedYear:{},everSelected:{},recoveredIds:[],incomeRelief:{},disbandBonusYear:null});
const normalizeNationalPolicies=raw=>{
  const source=raw&&typeof raw==='object'?raw:{},base=createNationalPolicies(),active={},pending={};
  NATIONAL_POLICY_CATEGORIES.forEach(({id})=>{
    const valid=new Set(['none',...NATIONAL_POLICY_OPTIONS[id].map(option=>option.id)]);
    active[id]=valid.has(source.active?.[id])?source.active[id]:'none';
    if(valid.has(source.pending?.[id]))pending[id]=source.pending[id];
  });
  const incomeRelief=Object.fromEntries(Object.entries(source.incomeRelief||{}).filter(([id,value])=>
    id&&value&&Number.isFinite(Number(value.year))&&Number(value.rate)>=0&&Number(value.rate)<=1)
    .map(([id,value])=>[id,{year:Math.max(1,Math.floor(Number(value.year))),rate:Number(value.rate)}]));
  return {...base,active,pending,changedYear:{...(source.changedYear||{})},everSelected:{...(source.everSelected||{})},
    recoveredIds:[...new Set((Array.isArray(source.recoveredIds)?source.recoveredIds:[]).map(String))],incomeRelief,
    disbandBonusYear:Number.isFinite(Number(source.disbandBonusYear))?Number(source.disbandBonusYear):null};
};
const nationalPolicy=(state,category)=>normalizeNationalPolicies(state?.nationalPolicies).active[category]||'none';
const hasNationalPolicy=(state,category,id)=>nationalPolicy(state,category)===id;
const isNationalPolicyChoice=(category,choice)=>Boolean(NATIONAL_POLICY_OPTIONS[category]&&
  ['none',...NATIONAL_POLICY_OPTIONS[category].map(item=>item.id)].includes(choice));
const setNationalPolicy=(state,category,choice)=>{
  if(!isNationalPolicyChoice(category,choice))return state;
  const policies=normalizeNationalPolicies(state.nationalPolicies),year=Number(state.dynastyYear||state.year)||1;
  if(Number(policies.changedYear[category])===year)return state;
  const first=!policies.everSelected[category];
  return {...state,nationalPolicies:{...policies,
    active:first?{...policies.active,[category]:choice}:policies.active,
    pending:first?policies.pending:{...policies.pending,[category]:choice},
    changedYear:{...policies.changedYear,[category]:year},everSelected:{...policies.everSelected,[category]:true}}};
};
const advanceNationalPolicies=(state,newYear)=>{
  const policies=normalizeNationalPolicies(state.nationalPolicies);
  const incomeRelief=Object.fromEntries(Object.entries(policies.incomeRelief).filter(([,value])=>Number(value.year)>newYear));
  return {...state,nationalPolicies:{...policies,active:{...policies.active,...policies.pending},pending:{},incomeRelief}};
};
const nationalWarMorale=(state,amount,kind,{funded=true,abandon=false}={})=>{
  if(!funded||abandon||kind==='abandon'||!hasNationalPolicy(state,'morale','war_relief'))return amount;
  if(kind==='win')return Number(amount||0)+3;
  if(kind!=='loss'||amount>=0)return amount;
  const loss=Math.abs(amount),saved=Math.min(15,Math.round(loss*.5));
  return -Math.max(1,loss-saved);
};
const nationalBattleCost=(state,base)=>hasNationalPolicy(state,'morale','war_relief')?Math.ceil(base*1.2):base;
const nationalBattleCasualtyMultiplier=(state,{funded=true,abandon=false}={})=>
  funded&&!abandon&&hasNationalPolicy(state,'morale','war_relief')?0.85:1;
const nationalDisasterMorale=(state,loss)=>hasNationalPolicy(state,'morale','disaster_relief')?
  Math.max(0,Math.round(Number(loss||0)*.4)):Math.max(0,Number(loss)||0);
const nationalDisasterPopulation=(state,loss)=>hasNationalPolicy(state,'morale','disaster_relief')?
  Math.max(0,Number(loss||0)*.5):Math.max(0,Number(loss)||0);
const nationalDisasterCost=(state,cost)=>Math.max(0,Math.round(Number(cost)||0));
const nationalAttackPowerMultiplier=state=>hasNationalPolicy(state,'army','border_rotation')?1.15:
  hasNationalPolicy(state,'army','veteran_farms')?0.85:1;
const nationalDefensePowerMultiplier=state=>hasNationalPolicy(state,'army','border_rotation')?1.3:1;
const nationalArmyMaintenanceMultiplier=state=>hasNationalPolicy(state,'army','border_rotation')?1.2:
  hasNationalPolicy(state,'army','veteran_farms')?0.75:1;
const nationalRecruitmentMultiplier=state=>hasNationalPolicy(state,'army','rapid_recruit')?1.4:
  hasNationalPolicy(state,'army','veteran_farms')?0.8:1;
const nationalBenevolentActive=state=>hasNationalPolicy(state,'morale','benevolent_rule')&&Number(state?.annualTaxRate||3)<=3;
const nationalNaturalGrowthMultiplier=state=>nationalBenevolentActive(state)?1.3:
  hasNationalPolicy(state,'morale','disaster_relief')?1.1:1;
const nationalAnnualMorale=state=>nationalBenevolentActive(state)?3:
  hasNationalPolicy(state,'morale','war_relief')||hasNationalPolicy(state,'morale','disaster_relief')?1:0;
const nationalInspectorMoraleSummary=state=>{
  const ministerMap=new Map((state?.ministers||[]).filter(item=>item&&item.alive!==false).map(item=>[String(item.id),item]));
  const provinces=Array.isArray(state?.provinces)?state.provinces:[];
  const inspectors=provinces.map(province=>ministerMap.get(String(province?.officials?.[1]))).filter(Boolean);
  const totalMilitary=inspectors.reduce((sum,item)=>sum+Math.max(0,Number(item.military)||0),0);
  const morale=Math.floor(Math.sqrt(totalMilitary/25)),nextThreshold=25*Math.pow(morale+1,2);
  return {provinceCount:provinces.length,appointedCount:inspectors.length,totalMilitary,morale,nextThreshold,
    additionalMilitary:Math.max(0,nextThreshold-totalMilitary)};
};
const nationalDevelopmentPlan=(state,quoteFor,availableTreasury=state?.treasury)=>{
  const enabled=hasNationalPolicy(state,'land','war_rebuild'),sorted=[...(state?.provinces||[])].sort((a,b)=>
    (Number(a.development)||0)-(Number(b.development)||0)||String(a.id).localeCompare(String(b.id)));
  let remaining=Math.max(0,Math.floor(Number(availableTreasury)||0)),spent=0;
  const provinces=sorted.map(province=>{
    const quote=quoteFor(province),gain=Math.max(1,Number(quote?.baseGain)||1),cost=Math.max(0,Number(quote?.baseCost)||0);
    const developmentGain=2,developmentCost=Math.max(0,Math.round(cost/gain*developmentGain*.9));
    const funded=enabled&&remaining>=developmentCost;
    if(funded){remaining-=developmentCost;spent+=developmentCost;}
    return {id:String(province.id),name:province.name,development:Number(province.development)||0,
      afterDevelopment:(Number(province.development)||0)+(funded?developmentGain:0),developmentGain:funded?developmentGain:0,
      developmentCost,funded};
  });
  return {enabled,provinces,spent,remaining,fundedCount:provinces.filter(item=>item.funded).length,
    unfundedCount:provinces.filter(item=>!item.funded).length,totalGain:provinces.reduce((sum,item)=>sum+item.developmentGain,0),
    fullCost:provinces.reduce((sum,item)=>sum+item.developmentCost,0)};
};
const nationalTerritoryEffect=(state,{captured=[],recovered=[]}={})=>{
  let next={...state},policies=normalizeNationalPolicies(state.nationalPolicies),provinces=[...(state.provinces||[])];
  // 新版不再於征服或收復時建立土地／減賦收益；舊存檔承諾由年度收入流程履行一次。
  next={...next,provinces,nationalPolicies:policies};
  return {state:next,changes:[]};
};
const QingPolicyRules=Object.freeze({POLICY_RULES_ENGINE_VERSION,NATIONAL_POLICY_CATEGORIES,NATIONAL_POLICY_OPTIONS,createNationalPolicies,normalizeNationalPolicies,nationalPolicy,hasNationalPolicy,isNationalPolicyChoice,setNationalPolicy,advanceNationalPolicies,nationalWarMorale,nationalBattleCost,nationalBattleCasualtyMultiplier,nationalDisasterMorale,nationalDisasterPopulation,nationalDisasterCost,nationalAttackPowerMultiplier,nationalDefensePowerMultiplier,nationalArmyMaintenanceMultiplier,nationalRecruitmentMultiplier,nationalBenevolentActive,nationalNaturalGrowthMultiplier,nationalAnnualMorale,nationalInspectorMoraleSummary,nationalDevelopmentPlan,nationalTerritoryEffect});
export {POLICY_RULES_ENGINE_VERSION,NATIONAL_POLICY_CATEGORIES,NATIONAL_POLICY_OPTIONS,createNationalPolicies,normalizeNationalPolicies,nationalPolicy,hasNationalPolicy,isNationalPolicyChoice,setNationalPolicy,advanceNationalPolicies,nationalWarMorale,nationalBattleCost,nationalBattleCasualtyMultiplier,nationalDisasterMorale,nationalDisasterPopulation,nationalDisasterCost,nationalAttackPowerMultiplier,nationalDefensePowerMultiplier,nationalArmyMaintenanceMultiplier,nationalRecruitmentMultiplier,nationalBenevolentActive,nationalNaturalGrowthMultiplier,nationalAnnualMorale,nationalInspectorMoraleSummary,nationalDevelopmentPlan,nationalTerritoryEffect};
export default QingPolicyRules;
