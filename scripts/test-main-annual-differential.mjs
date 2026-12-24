import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {calculateAnnualDomesticIncome,calculateAnnualExpenses,settleAnnualResourceCore} from '../shared/dynasty-rules.mjs';
import {generateSharedRulesFragment} from './shared-rules-generator.mjs';

// Frozen v1.7.11 main annual-formula example: benevolent tax relief, border market,
// inspector morale, military upkeep, corruption, and population growth. These
// expected figures are derived from main's AppState.html annual expressions.
const incomeInput={population:3000,stability:70,annualTaxRate:3,
  provinces:[{development:60,governorCivil:80,marketEligible:true,reliefRate:0},
    {development:40,governorCivil:0,marketEligible:false,reliefRate:0}],
  revenueMinisterCivil:50,revenueMinisterSpecialId:null,localIncomeBonus:0,taxBonus:0,
  populationPolicyLoss:.25,localIncomePenalty:.05,yangYuhuanIncomePercent:0,
  xiaoQiaoIncomePercent:0,mode:'standard',challengeConfig:{}};
const expenseInput={army:50,hasNewArmy:true,armyMaintenanceMultiplier:1.1,
  yuJiDiscountPercent:10,armyPolicyMultiplier:1.2,activeConsortCount:3,childCount:2,
  weiZifuDiscountPercent:15,yangYuhuanActive:true,ministerCount:10,
  luZhiSalaryDiscountPercent:15,corruptionRate:.1,mode:'standard',challengeConfig:{},
  palacePolicyMultiplier:1,salaryPolicyMultiplier:1,corruptionPolicyRateBonus:.03,
  corruptionPolicyMultiplier:1,luZhiCorruptionDiscountPercent:30,royalAcademy:20,ministerAcademy:30};
const resourceInput={treasury:1000,stability:70,inspectorMorale:3,
  policyAnnualMorale:3,policyNaturalGrowthMultiplier:1.3,techStabilityPenalty:2,
  yangYuhuanStability:0,daQiaoStability:0,luZhiStability:0,foreignConquestStability:0,
  annualTaxRate:3,mode:'standard',challengeConfig:{},population:3000,provinceCount:2,
  hasAgriculturalReform:true,daQiaoPopulationPercent:10,health:100,age:51,energy:5};

const browserContext=vm.createContext({globalThis:{}});
vm.runInContext(fs.readFileSync(generateSharedRulesFragment(),'utf8'),browserContext);
const browser=browserContext.globalThis.QingDynastyRules;
const income=calculateAnnualDomesticIncome(incomeInput);
const expenses=calculateAnnualExpenses({...expenseInput,incomeTotal:income.total});
const resources=settleAnnualResourceCore({...resourceInput,incomeTotal:income.total,expenseTotal:expenses.total});
assert.deepStrictEqual([income.basePopulationTax,income.pop,income.prov,income.ministry,income.total],[210,157,210,102,1069]);
assert.deepStrictEqual([expenses.army,expenses.palace,expenses.salary,expenses.corruption,expenses.total,
  expenses.corruptionRate],[308,360,170,96,984,.13]);
assert.deepStrictEqual([resources.treasury,resources.stability,resources.population,resources.health,
  resources.healthDecay],[1085,74,3103,92,8]);
for(const [method,input,expected] of [
  ['calculateAnnualDomesticIncome',incomeInput,income],
  ['calculateAnnualExpenses',{...expenseInput,incomeTotal:income.total},expenses],
  ['settleAnnualResourceCore',{...resourceInput,incomeTotal:income.total,expenseTotal:expenses.total},resources]
])assert.equal(JSON.stringify(browser[method](input)),JSON.stringify(expected),`${method} GAS/Pages/SPA`);

// At tax rate 4, benevolent relief pauses: population tax no longer loses 15%.
const taxFour=calculateAnnualDomesticIncome({...incomeInput,annualTaxRate:4,populationPolicyLoss:.10});
assert.equal(taxFour.pop,252);
const noInspector=settleAnnualResourceCore({...resourceInput,inspectorMorale:0,policyAnnualMorale:0,
  policyNaturalGrowthMultiplier:1,incomeTotal:income.total,expenseTotal:expenses.total});
assert.deepStrictEqual([noInspector.stability,noInspector.population],[68,3079.2]);
console.log('Main v1.7.11 annual differential passed: policy income, expenses, inspector morale, growth, and boundary snapshots match generated clients.');
