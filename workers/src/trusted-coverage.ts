export type TrustedCoverageStatus='supported'|'partial'|'blocked';
export interface TrustedCoverageEntry { status:TrustedCoverageStatus; reason:string; events:readonly string[] }

// 此矩陣是安全邊界，不是產品功能清單。blocked/partial 不得核發 verified 排行資格。
export const TRUSTED_VERIFICATION_COVERAGE=Object.freeze({
  attemptResumeEpoch:{status:'supported',reason:'同 attempt、owner、RNG commitment、sequence 與 checkpoint high-water 原子續接',events:[]},
  canonicalInitialDynasty:{status:'partial',reason:'正式初始 core 已建立；特殊取得來源尚未完成',events:[]},
  personCore:{status:'partial',reason:'任命、手動進修、教育、出生、初始年度老化與繼位已驗證；完整死亡／宮廷鏈未完成',
    events:['MINISTER_APPOINTMENT','MINISTER_MANUAL_STUDY','CHILD_EDUCATION','ROYAL_BIRTH','ANNUAL_PERSON_SETTLEMENT','IMPERIAL_SUCCESSION']},
  nationalPolicySelection:{status:'partial',reason:'選擇及純 modifiers 共用；完整多年套用仍受年度系統阻擋',events:['NATIONAL_POLICY_SET']},
  annualSettlement:{status:'partial',reason:'只支援來源固定的初始年度 core；第二年起 fail closed',events:['ANNUAL_CORE_SETTLEMENT']},
  technologyAndItems:{status:'blocked',reason:'科技進度、皇家寶庫、物品取得／消耗及特殊人物來源未形成完整 server reducer',events:[]},
  palaceAndPregnancy:{status:'blocked',reason:'懷孕建立、病危、宮鬥、案件及死亡狀態機未完成',events:[]},
  governmentAndRandomEvents:{status:'blocked',reason:'貪腐、天災、政務、年度事件與其 RNG／順序尚未完整抽取',events:[]},
  warAndBattleLedger:{status:'blocked',reason:'v1.7.6 receipt 可供相容核對但不是 Workers 的完整合法狀態轉移證據',events:[]},
  territoryAndUnification:{status:'blocked',reason:'失城、收復、統一、外國勢力與跨域征服 reducer 未完成',events:[]},
  expeditionAndMerit:{status:'blocked',reason:'A/B/C、無盡、戰功與歷史峰值尚未由 server 重播',events:[]},
  verifiedLeaderboardWrite:{status:'blocked',reason:'rankedWrites 與 rankedVerification 固定為 false',events:[]}
} satisfies Record<string,TrustedCoverageEntry>);

export const TRUSTED_UNSUPPORTED_DEPENDENCIES=Object.freeze(Object.entries(TRUSTED_VERIFICATION_COVERAGE)
  .filter(([,entry])=>entry.status!=='supported').map(([name])=>name));
export const TRUSTED_SUPPORTED_EVENTS=Object.freeze(Object.values(TRUSTED_VERIFICATION_COVERAGE)
  .flatMap(entry=>entry.events));
