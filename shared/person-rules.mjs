// 大清帝國人物／皇室／宮廷共用規則來源。
// 必須保持無 DOM、無平台 API、無 Date.now 及無 Math.random；所有隨機值由呼叫端注入。
const PERSON_RULES_ENGINE_VERSION='dynasty-person-v1';
const MINISTER_RETIRE_AGE=70;
const MINISTER_RETENTION_YEARS=3;
const MINISTER_RETIRE_FINAL_AGE=MINISTER_RETIRE_AGE+MINISTER_RETENTION_YEARS;

const CHILD_TALENTS=Object.freeze({
  civil:Object.freeze({name:'文治之才',short:'文',course:'civil',civilRatio:.75}),
  military:Object.freeze({name:'武略之才',short:'武',course:'military',civilRatio:.25}),
  balanced:Object.freeze({name:'文武雙全',short:'文武',course:'balanced',civilRatio:.5})
});

const finite=(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback;
const clamp=(value,minimum,maximum)=>Math.max(minimum,Math.min(maximum,finite(value,minimum)));
const clone=value=>JSON.parse(JSON.stringify(value));
const stableHash=value=>{
  const text=String(value??''); let hash=2166136261;
  for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
  return hash>>>0;
};

const calculateMaxEnergy=(health,consortBonus=0)=>{
  const numeric=Number(health),current=Number.isFinite(numeric)?Math.max(0,Math.min(100,numeric)):100;
  return 80+Math.round(current/5)+Math.max(0,Math.round(finite(consortBonus)));
};
const calculateSuccessionLoyaltyLoss=heir=>Math.max(5,Math.min(35,
  Math.round(30-(Math.max(0,finite(heir?.civil))+Math.max(0,finite(heir?.military)))/20)));
const calculateSuccessionHealth=heir=>Math.max(50,100-Math.max(0,Math.round(finite(heir?.age,16))-30));

const inferChildEducationTalent=child=>{
  const civil=finite(child?.civil),military=finite(child?.military);
  return civil>=military+15?'civil':military>=civil+15?'military':'balanced';
};
const getChildEducationTalent=child=>CHILD_TALENTS[child?.educationTalent]?child.educationTalent:inferChildEducationTalent(child);
const childTalentCourse=child=>CHILD_TALENTS[getChildEducationTalent(child)].course;
const inferMinisterEducationTalent=minister=>{
  const civil=finite(minister?.civil),military=finite(minister?.military);
  return Math.abs(civil-military)<=15?'balanced':civil>military?'civil':'military';
};
const ministerEducationTalent=minister=>CHILD_TALENTS[minister?.educationTalent]
  ?minister.educationTalent:inferMinisterEducationTalent(minister);
const withMinisterEducationTalent=minister=>({...minister,educationTalent:ministerEducationTalent(minister)});
const rollNewChildEducationTalent=(aptitude,random)=>{
  if(typeof random!=='function')throw new Error('TRUSTED_RNG_REQUIRED');
  const value=clamp(aptitude,0,100),balancedChance=value<40?.10:value<60?.15:value<80?.20:.30,roll=random();
  return roll<balancedChance?'balanced':roll<balancedChance+(1-balancedChance)/2?'civil':'military';
};
const rollChildEducation=(child,random)=>{
  if(typeof random!=='function')throw new Error('TRUSTED_RNG_REQUIRED');
  const age=Math.max(0,Math.floor(finite(child?.age))),aptitude=Math.max(0,finite(child?.aptitude));
  const ageMultiplier=age<=3?1.5:age<=7?1.25:age<=11?1:.65;
  const total=Math.max(2,Math.round((3+Math.floor(aptitude/20)+Math.floor(random()*6))*ageMultiplier));
  const talent=getChildEducationTalent(child),meta=CHILD_TALENTS[talent],civil=Math.round(total*meta.civilRatio);
  return {civil,military:total-civil,total,focus:meta.name,talent};
};

const isRoyalChildMinister=minister=>Boolean(minister&&(minister.isRoyalChild===true||
  /^(皇子|公主|宗室|長公主|宗親)\s/.test(String(minister.name||''))));
const peakNonRoyalMinister=ministers=>(ministers||[]).filter(item=>!isRoyalChildMinister(item)).reduce((best,item)=>{
  const score=finite(item.civil)+finite(item.military);
  return score>best.score?{name:item.name||'無',score}:best;
},{name:'無',score:0});
const historicalNonRoyalMinister=(history,current)=>{
  const previous=history?.maxMinister;
  return previous&&!isRoyalChildMinister(previous)&&finite(previous.score)>=finite(current?.score)?previous:current;
};
const peakChild=children=>(children||[]).reduce((best,item)=>{
  const score=finite(item.civil)+finite(item.military);
  return score>best.score?{name:item.name||'無',score}:best;
},{name:'無',score:0});
const longestEmperorReign=state=>Math.max(Math.max(1,Math.floor(finite(state?.year,1))),
  ...(state?.emperorHistory||[]).map(item=>Math.max(0,Math.floor(finite(item?.reignYears)))));
const updatePersonHistoryPeaks=state=>{
  const history=state?.statsHistory||{},minister=historicalNonRoyalMinister(history,peakNonRoyalMinister(state?.ministers));
  const child=peakChild(state?.childrenList),previousChild=history.maxChild||{name:'無',score:0};
  return {...history,maxMinister:minister,maxChild:child.score>finite(previousChild.score)?child:previousChild,
    maxReignYears:Math.max(finite(history.maxReignYears),longestEmperorReign(state))};
};

const inferMinisterAge=(minister,state={})=>{
  if(isRoyalChildMinister(minister)){
    const child=(state.childrenList||[]).find(item=>minister.royalChildId!=null&&String(item.id)===String(minister.royalChildId));
    if(child&&Number.isFinite(Number(child.age)))return Math.max(0,Math.floor(Number(child.age)));
    const member=(state.royalFamily||[]).find(item=>minister.royalChildId!=null&&
      (String(item.childId)===String(minister.royalChildId)||String(item.id)===String(minister.royalChildId)));
    if(member&&member.age!=null&&Number.isFinite(Number(member.age)))return Math.max(0,Math.floor(Number(member.age)));
  }
  const age=Number(minister?.age);
  if(minister?.age!==null&&minister?.age!==undefined&&Number.isFinite(age)&&age>=16)return Math.floor(age);
  return 28+stableHash(`${minister?.id??''}|${minister?.name||''}`)%28;
};
const settleMinisterYear=(minister,state,loyaltyDecay,loyaltyBonus=0)=>{
  const nextAge=inferMinisterAge(minister,state)+1;
  return {...minister,age:nextAge,loyalty:Math.min(100,Math.max(0,
    Math.round(finite(minister?.loyalty))-Math.max(0,Math.floor(finite(loyaltyDecay)))+Math.max(0,Math.floor(finite(loyaltyBonus)))))};
};
const isMinisterRetiring=minister=>finite(minister?.loyalty)<=0||
  (minister?.retirementRetained&&finite(minister.age)>=MINISTER_RETIRE_FINAL_AGE+Math.max(0,finite(minister.retirementDelayYears)))||
  (!minister?.retirementRetained&&finite(minister.age)>MINISTER_RETIRE_AGE+Math.max(0,finite(minister.retirementDelayYears)));

const getFertility=consort=>consort?.fertility!==undefined&&consort?.fertility!==null&&Number.isFinite(Number(consort.fertility))
  ?Math.max(1,Math.round(Number(consort.fertility))):20+stableHash(consort?.id??consort?.name??'unknown')%81;
const getConsortAge=consort=>consort?.age!==undefined&&consort?.age!==null&&Number.isFinite(Number(consort.age))
  ?Math.max(16,Math.floor(Number(consort.age))):18+stableHash(consort?.id??consort?.name??'consort')%18;
const buildConsortFertilitySchedule=personId=>{
  const hash=stableHash(personId??'consort'); let seed=hash,result=Array(30).fill(0);
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0,target=20+hash%21;i<target;i++)result[Math.floor(random()*30)]++;
  return result;
};
const yearlyConsortFertilityLoss=(age,personId)=>Number(age)<40||Number(age)>69?0:
  buildConsortFertilitySchedule(personId)[Math.max(0,Math.min(29,Math.floor(Number(age)-40)))]||0;
const consortOldAgeIllnessRate=age=>age<70?0:Math.min(.8,.02+(age-70)*.02);
const ageConsortForNewYear=(raw,illnessRoll)=>{
  const age=getConsortAge(raw)+1,oldFertility=getFertility(raw),fertility=Math.max(1,oldFertility-yearlyConsortFertilityLoss(age,raw?.id));
  const changed=fertility!==oldFertility;
  return {consort:{...raw,age,fertility,fertilityKnown:changed?false:!!raw?.fertilityKnown,
    fertilityCheckExpired:changed&&!!(raw?.fertilityKnown||raw?.fertilityCheckExpired),pregnancy:raw?.pregnancy||null,
    injuredUntil:finite(raw?.injuredUntil)},ill:Boolean(illnessRoll<consortOldAgeIllnessRate(age))};
};
const specialConsortMultiplier=(state,id)=>{
  const person=(state?.consorts||[]).find(item=>item.specialConsortId===id&&item.alive!==false&&!item.inColdPalace);
  const affection=finite(person?.affection);
  if(!person||affection<60)return 0;
  return (affection>=100?1:affection>=80?.75:.5)+(person.rank==='皇后'?.25:0);
};
const scaledSpecialConsortValue=(state,id,base)=>Math.round(Math.max(0,finite(base))*specialConsortMultiplier(state,id));
const scaledSpecialConsortPercent=(state,id,base)=>Math.max(0,finite(base))*specialConsortMultiplier(state,id);
const calculateSuccessionLoyaltyLossForState=(state,heir)=>Math.max(0,
  calculateSuccessionLoyaltyLoss(heir)+finite(heir?.extraLoyaltyLoss)-scaledSpecialConsortValue(state,'xiaozhuang',10));
const specialConsortReducedCost=(state,base,discountIds=[])=>{
  const amount=Math.max(0,finite(base));
  if(!amount)return 0;
  const discounted=discountIds.reduce((value,[id,percent])=>value*(1-scaledSpecialConsortPercent(state,id,percent)/100),amount);
  return Math.max(1,Math.floor(discounted));
};
const calculateAppointmentEnergyCost=(state,challengeEnergyPercent=0)=>{
  const prime=(state?.ministers||[]).find(item=>String(item.id)===String(state?.centralOfficials?.primeMinister));
  const reduction=Math.floor(finite(prime?.civil)/200*4),technologyMultiplier=(state?.unlockedTechs||[]).includes('grand_council')?.8:1;
  const discounted=specialConsortReducedCost(state,Math.max(1,5-reduction)*technologyMultiplier,[['wu_zetian',30]]);
  return discounted<=0?0:Math.ceil(discounted*(1+Math.max(0,finite(challengeEnergyPercent))/100));
};
const safeAcademyAbility=value=>Number.isFinite(Number(value))?Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Number(value))):0;
const academyAptitudeMultiplier=person=>{
  const aptitude=Math.max(0,finite(person?.aptitude));
  return .75+.005*Math.min(100,aptitude)+.0025*Math.min(100,Math.max(0,aptitude-100))+
    .00125*Math.min(100,Math.max(0,aptitude-200))+.000625*Math.min(200,Math.max(0,aptitude-300))+
    .0003125*Math.max(0,aptitude-500);
};
const academyFeeNodes=[[120,1],[150,2],[170,4],[200,10],[250,40],[300,150]];
const academyHighAbilityFeeMultiplier=ability=>{
  const value=safeAcademyAbility(ability);
  if(value<=120)return 1;
  let index=1;
  while(index<academyFeeNodes.length-1&&value>academyFeeNodes[index][0])index++;
  const [lowAt,lowFee]=academyFeeNodes[index-1],[highAt,highFee]=academyFeeNodes[index];
  return value===highAt?highFee:Math.exp(Math.log(lowFee)+(value-lowAt)/(highAt-lowAt)*(Math.log(highFee)-Math.log(lowFee)));
};
const academyRepeatFeeMultiplier=count=>{
  const steps=[1,1.5,3,5.5,9],index=Math.max(1,Math.floor(finite(count,1)||1));
  return index<=5?steps[index-1]:9+3.5*(index-5);
};
const manualAcademyCost=(person,minister=false,count=1,state=null)=>{
  const civil=safeAcademyAbility(person?.civil),military=safeAcademyAbility(person?.military);
  const base=(minister?100:30)+(minister?1.5:.6)*(civil+military);
  const price=base*academyHighAbilityFeeMultiplier(Math.max(civil,military))*academyRepeatFeeMultiplier(count);
  const policyMultiplier=minister&&state?.nationalPolicies?.active?.tax==='disaster_reserve'?1.25:1;
  return Number.isFinite(price)?Math.min(Number.MAX_SAFE_INTEGER,Math.ceil(price*policyMultiplier)):Number.MAX_SAFE_INTEGER;
};
const getMinisterStudyTier=minister=>{
  const aptitude=Math.max(0,finite(minister?.aptitude));
  const label=aptitude<20?'基礎':aptitude<40?'普通':aptitude<60?'良好':aptitude<80?'優秀':'卓越';
  const multiplier=Math.max(1,academyAptitudeMultiplier(minister)/1.25);
  return {label,aptitude,minGain:1,maxGain:Math.round(8*multiplier),
    expectedGain:(1+7*Math.min(100,aptitude)/100)*multiplier};
};
const rollMinisterStudyGain=(minister,state,randoms)=>{
  if(!Array.isArray(randoms)||randoms.length!==7||randoms.some(value=>!Number.isFinite(value)||value<0||value>=1))
    throw new Error('TRUSTED_RNG_REQUIRED');
  const probability=Math.min(1,getMinisterStudyTier(minister).aptitude/100);
  let gain=1; randoms.forEach(value=>{if(value<probability)gain++;});
  return Math.max(1,Math.round(gain*Math.max(1,academyAptitudeMultiplier(minister)/1.25)*
    imperialTrainingItemMultiplier(state,minister)));
};
const imperialTrainingItemMultiplier=(state,person)=>{
  const year=finite(state?.dynastyYear||state?.year,1),teacher=finite(person?.itemTeacherUntilYear)>year?.30:0;
  const rulerId=String(state?.currentEmperorId||`emperor_${state?.gameId||'unknown'}`);
  const mothers=[...(state?.consorts||[]),...(state?.historicalConsorts||[]).flatMap(group=>group.consorts||[])];
  const mother=mothers.find(consort=>consort.alive!==false&&String(consort.royalConsortId||`consort_${rulerId}_${consort.id}`)===String(person?.motherId));
  return 1+teacher+(mother&&finite(mother.itemMotherUntilYear)>year?.20:0);
};
const calculateRoyalTrainingQuote=(state,child,count,challengeEnergyPercent=0)=>({
  silver:specialConsortReducedCost(state,manualAcademyCost(child,false,count),[['wei_zifu',15]]),
  energy:Math.ceil(5*(1+Math.max(0,finite(challengeEnergyPercent))/100))
});
const calculateRoyalTrainingGrowth=(state,child,growth)=>{
  const crown=String(child.id)===String(state?.crownPrinceId);
  const crownRate=crown?1+scaledSpecialConsortPercent(state,'xiaozhuang',20)/100:1;
  const itemRate=imperialTrainingItemMultiplier(state,child)*Math.max(1,academyAptitudeMultiplier(child)/1.25);
  return {civil:Math.round(finite(growth?.civil)*crownRate*itemRate),military:Math.round(finite(growth?.military)*crownRate*itemRate*
    (1+scaledSpecialConsortPercent(state,'sun_shangxiang',20)/100))};
};
const annualConsortSkillSnapshot=(state,options={})=>Object.freeze({
  ministerLoyalty:scaledSpecialConsortValue(state,'lu_zhi',5),maxEnergy:scaledSpecialConsortValue(state,'xi_shi',4),
  emperorCivil:scaledSpecialConsortValue(state,'li_qingzhao',5)+scaledSpecialConsortValue(state,'chen_yuanyuan',3)+
    (options.allTechnologiesUnlocked?scaledSpecialConsortValue(state,'ban_zhao',3):0),
  emperorMilitary:scaledSpecialConsortValue(state,'chen_yuanyuan',3)+scaledSpecialConsortValue(state,'sun_shangxiang',3),
  stability:scaledSpecialConsortValue(state,'yang_yuhuan',3)+scaledSpecialConsortValue(state,'da_qiao',1)-scaledSpecialConsortValue(state,'lu_zhi',2)
});
const specialEmperorDecay=ability=>ability<=120?1:ability<=150?.8:ability<=180?.6:ability<=200?.4:ability<=250?.2:.1;
const applySpecialEmperorGain=(state,ability,baseGain,fractionKey)=>{
  const raw=Math.max(0,finite(baseGain))*specialEmperorDecay(ability)+Math.max(0,finite(state?.[fractionKey]));
  const gain=Math.floor(raw+1e-9);
  return {ability:finite(ability)+gain,fraction:raw-gain,gain};
};
const specialEmperorAnnualGrowth=(state,civil,military,allTechnologiesUnlocked=false)=>{
  const civilBase=scaledSpecialConsortPercent(state,'li_qingzhao',5)+scaledSpecialConsortPercent(state,'chen_yuanyuan',3)+
    (allTechnologiesUnlocked?scaledSpecialConsortPercent(state,'ban_zhao',3):0);
  const militaryBase=scaledSpecialConsortPercent(state,'chen_yuanyuan',3)+scaledSpecialConsortPercent(state,'sun_shangxiang',3);
  const c=applySpecialEmperorGain(state,civil,civilBase,'specialCivilFraction');
  const m=applySpecialEmperorGain(state,military,militaryBase,'specialMilitaryFraction');
  return {civil:c.ability,military:m.ability,specialCivilFraction:c.fraction,specialMilitaryFraction:m.fraction,
    civilGain:c.gain,militaryGain:m.gain};
};

const createRoyalBabyCore=(state,mother,input)=>{
  const randoms=input?.randoms||[];
  if(randoms.length!==5||randoms.some(value=>!Number.isFinite(value)||value<0||value>=1))throw new Error('TRUSTED_RNG_REQUIRED');
  const pregnancy=mother?.pregnancy;
  if(!pregnancy)throw new Error('PREGNANCY_REQUIRED');
  const fertility=getFertility(mother),specialMother=mother.specialConsortId==='zhen_mi'&&specialConsortMultiplier(state,'zhen_mi')>0;
  const gender=randoms[0]<.5?'male':'female';
  const aptitude=Math.round(20+fertility*.55+randoms[1]*25)+(specialMother?scaledSpecialConsortValue(state,'zhen_mi',6):0)+Math.max(0,finite(mother.nextBirthAptitude));
  const civil=Math.round(5+fertility/9+randoms[2]*5)+(specialMother?scaledSpecialConsortValue(state,'zhen_mi',8):0);
  const military=Math.round(5+fertility/9+randoms[3]*5)+(specialMother?scaledSpecialConsortValue(state,'zhen_mi',5):0);
  const educationTalent=rollNewChildEducationTalent(aptitude,()=>randoms[4]);
  return {id:String(input.childId),royalId:String(input.royalId),fatherId:pregnancy.fatherId,motherId:pregnancy.motherId,
    generation:input.fatherGeneration==null?null:Number(input.fatherGeneration)+1,name:String(input.name),gender,age:0,
    aptitude,civil,military,educationTalent,motherName:pregnancy.motherName||mother.name||'',isAdult:false,isAppointed:false,alive:true};
};
const ageRoyalChild=child=>child?.alive===false?clone(child):{...child,age:Math.max(0,Math.floor(finite(child?.age)))+1,
  isAdult:Math.max(0,Math.floor(finite(child?.age)))+1>=16};
const validHeirs=state=>{
  const family=new Map((state?.royalFamily||[]).map(person=>[String(person.id),person]));
  return (state?.childrenList||[]).filter(child=>{
    const member=family.get(String(child.royalId||(state?.gameId?`royal_${state.gameId}_${child.id}`:child.id)));
    return child.gender==='male'&&finite(child.age)>=16&&child.alive!==false&&!child.expelled&&
      member?.alive!==false&&!member?.expelled&&!member?.hasBeenEmperor;
  });
};

const QingPersonRules=Object.freeze({PERSON_RULES_ENGINE_VERSION,MINISTER_RETIRE_AGE,MINISTER_RETENTION_YEARS,
  MINISTER_RETIRE_FINAL_AGE,CHILD_TALENTS,calculateMaxEnergy,calculateSuccessionLoyaltyLoss,calculateSuccessionHealth,
  inferChildEducationTalent,getChildEducationTalent,childTalentCourse,inferMinisterEducationTalent,ministerEducationTalent,
  withMinisterEducationTalent,rollNewChildEducationTalent,rollChildEducation,isRoyalChildMinister,peakNonRoyalMinister,
  historicalNonRoyalMinister,peakChild,longestEmperorReign,updatePersonHistoryPeaks,inferMinisterAge,settleMinisterYear,
  isMinisterRetiring,getFertility,getConsortAge,buildConsortFertilitySchedule,yearlyConsortFertilityLoss,
  consortOldAgeIllnessRate,ageConsortForNewYear,specialConsortMultiplier,scaledSpecialConsortValue,
  scaledSpecialConsortPercent,calculateSuccessionLoyaltyLossForState,specialConsortReducedCost,calculateAppointmentEnergyCost,safeAcademyAbility,
  academyAptitudeMultiplier,academyHighAbilityFeeMultiplier,academyRepeatFeeMultiplier,manualAcademyCost,
  getMinisterStudyTier,rollMinisterStudyGain,
  imperialTrainingItemMultiplier,calculateRoyalTrainingQuote,calculateRoyalTrainingGrowth,annualConsortSkillSnapshot,
  specialEmperorDecay,applySpecialEmperorGain,specialEmperorAnnualGrowth,createRoyalBabyCore,ageRoyalChild,validHeirs});

export {PERSON_RULES_ENGINE_VERSION,MINISTER_RETIRE_AGE,MINISTER_RETENTION_YEARS,MINISTER_RETIRE_FINAL_AGE,
  CHILD_TALENTS,calculateMaxEnergy,calculateSuccessionLoyaltyLoss,calculateSuccessionHealth,inferChildEducationTalent,
  getChildEducationTalent,childTalentCourse,inferMinisterEducationTalent,ministerEducationTalent,withMinisterEducationTalent,
  rollNewChildEducationTalent,rollChildEducation,isRoyalChildMinister,peakNonRoyalMinister,historicalNonRoyalMinister,
  peakChild,longestEmperorReign,updatePersonHistoryPeaks,inferMinisterAge,settleMinisterYear,isMinisterRetiring,getFertility,
  getConsortAge,buildConsortFertilitySchedule,yearlyConsortFertilityLoss,consortOldAgeIllnessRate,ageConsortForNewYear,
  specialConsortMultiplier,scaledSpecialConsortValue,scaledSpecialConsortPercent,calculateSuccessionLoyaltyLossForState,annualConsortSkillSnapshot,
  specialConsortReducedCost,calculateAppointmentEnergyCost,safeAcademyAbility,academyAptitudeMultiplier,
  academyHighAbilityFeeMultiplier,academyRepeatFeeMultiplier,manualAcademyCost,imperialTrainingItemMultiplier,
  getMinisterStudyTier,rollMinisterStudyGain,
  calculateRoyalTrainingQuote,calculateRoyalTrainingGrowth,specialEmperorDecay,applySpecialEmperorGain,
  specialEmperorAnnualGrowth,createRoyalBabyCore,ageRoyalChild,validHeirs};
export default QingPersonRules;
