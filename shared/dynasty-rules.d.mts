export const DYNASTY_RULES_ENGINE_VERSION: string;
export const CAMPAIGN_RULES_VERSION: number;
export const CHALLENGE_DEBUFFS: ReadonlyArray<{id:string;name:string;icon:string;points:readonly number[];values:readonly number[];unit:string;description:string}>;
export function emptyChallengeConfig(): Record<string,number>;
export function normalizeChallengeConfig(value: unknown): Record<string,number>;
export function calculateChallengePoints(value: unknown): number;
export function challengeValueFor(mode:string,value:unknown,id:string):number;
export function normalizeCustomName(value: unknown, maximum: number): string;
export function createInitialDynastyCore(input?: Record<string,unknown>): Record<string,any>;
export function calculateInitialAnnualCore(state: Record<string,any>): {
  income: Record<string,number>; expenses: Record<string,number>; resources: Record<string,number>;
};
declare const rules: Record<string,unknown>;
export default rules;
