import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { extractI18nSources, messageId, root } from './i18n-sources.mjs';

const catalogPath = path.join(root, 'shared/i18n/catalog.json');
const overridesPath = path.join(root, 'shared/i18n/overrides.json');
const reviewedCorrectionsPath = path.join(root, 'shared/i18n/reviewed-corrections.json');
const cachePath = process.env.I18N_TRANSLATION_CACHE
  ? path.resolve(process.env.I18N_TRANSLATION_CACHE)
  : path.join(root, '..', 'phase08-artifacts', 'i18n-translation-cache.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const overrides = JSON.parse(fs.readFileSync(overridesPath, 'utf8'));
const reviewedCorrections = JSON.parse(fs.readFileSync(reviewedCorrectionsPath, 'utf8'));
const previous = new Map((catalog.messages || []).map(message => [message.zhTW, message.en]));
const compactPlaceholderSpacing = value => String(value).replace(/\s*(\{\{\d+\}\})\s*/g, '$1');
const previousByCompactSpacing = new Map();
for (const message of catalog.messages || []) {
  const key = compactPlaceholderSpacing(message.zhTW);
  if (!previousByCompactSpacing.has(key)) previousByCompactSpacing.set(key, message.en);
}
const cached = new Map(fs.existsSync(cachePath) ? Object.entries(JSON.parse(fs.readFileSync(cachePath, 'utf8'))) : []);
const sources = extractI18nSources();

const polish = value => String(value || '')
  .replaceAll('Qing Dynasty Simulator', 'The Qing Empire')
  .replaceAll('Qing Empire Simulator', 'The Qing Empire')
  .replaceAll('concubine', 'consort')
  .replaceAll('Concubine', 'Consort')
  .replaceAll('physical strength', 'energy')
  .replaceAll('Physical strength', 'Energy')
  .replaceAll('military force', 'military strength')
  .replaceAll('Military force', 'Military Strength')
  .trim();

const normalizeReviewedEnglish = (source, value) => {
  let output = polish(value);
  if (!source.includes('♪')) output = output.replaceAll('♪', '');
  output = output
    .replace(/\[\s*(?:Chuckles|Applause)\s*\]/gi, '')
    .replace(/\bCold House\b/gi, 'Cold Palace')
    .replace(/\bBack House\b|\bBackdoor\b/gi, 'inner court')
    .replace(/\bMin-soo\b/gi, 'Public Support')
    .replace(/\bTakeshi[.!]?\b/g, 'Martial');
  if (source.includes('朝鮮')) output = output.replace(/\b(?:the )?DPRK\b|\bKoreans\b/gi, 'Joseon');
  else if (source.includes('朝')) output = output.replace(/\b(?:the )?DPRK\b/gi, 'the imperial court');
  if (source.includes('文治')) output = output.replace(/\bWenji(?:g|e)?[.!]?\b/gi, 'Civil Ability');
  if (source.includes('文') && !source.includes('萬')) output = output.replace(/\bMan\.?\b|\bWen\.?\b/gi, 'Civil');
  if (source.includes('武')) output = output.replace(/\bWind\b|\bWu\b/gi, 'Martial');
  if (source.includes('萬') && !source.includes('文')) output = output.replace(/\bMan\.?\b|\bVan\b/gi, 'ten-thousand');
  const currencyContext = /(?:銀|國庫|學費|軍費|歲幣|贓銀|禮金|支出|支付|費用|兩)/.test(source)
    && /(?:\{\{\d+\}\}|\d)\s*兩|銀兩|國庫|學費|軍費|歲幣|贓銀|禮金|支出|支付|費用/.test(source);
  if (currencyContext) output = output.replace(/\bTwo\.?\b/g, 'taels');
  if (/(?:體力|體-)/.test(source) && !/(?:全身|身體)/.test(source)) {
    output = output.replace(/\bbody\b/gi, 'Energy').replace(/body--/gi, 'Energy -');
  }
  return output.replace(/[ \t]{2,}/g, ' ').replace(/ +([,.;:!?])/g, '$1').trim();
};

const compatiblePrevious = source => previousByCompactSpacing.get(compactPlaceholderSpacing(source));
const pending = sources.filter(({ source }) => !reviewedCorrections[source] && !overrides[source] && !previous.get(source) && !compatiblePrevious(source) && !cached.get(source));
const translated = new Map();
if (pending.length) {
  const python = process.env.I18N_TRANSLATOR_PYTHON;
  const model = process.env.ARGOS_ZH_EN_MODEL_DIR;
  if (!python || !model) {
    throw new Error(`Missing ${pending.length} English translations (${pending.slice(0, 10).map(item => JSON.stringify(item.source)).join(', ')}). Set I18N_TRANSLATOR_PYTHON and ARGOS_ZH_EN_MODEL_DIR, or add reviewed entries to shared/i18n/overrides.json.`);
  }

  const segments = [];
  const layouts = pending.map(item => {
    const parts = item.source.split(/(\{\{\d+\}\})/g);
    const indexes = parts.map(part => {
      if (!part || /^\{\{\d+\}\}$/.test(part)) return -1;
      const index = segments.length;
      segments.push(part);
      return index;
    });
    return { item, parts, indexes };
  });
  const result = spawnSync(python, [path.join(root, 'scripts/translate-i18n-local.py'), model], {
    input: JSON.stringify(segments), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024
  });
  if (result.status !== 0) throw new Error(result.stderr.trim() || `Local translator exited ${result.status}`);
  const translatedSegments = JSON.parse(result.stdout);
  if (!Array.isArray(translatedSegments) || translatedSegments.length !== segments.length) throw new Error('Local translator returned an invalid result');
  for (const { item, parts, indexes } of layouts) {
    const value = polish(parts.map((part, index) => indexes[index] < 0 ? part : translatedSegments[indexes[index]]).join(''));
    translated.set(item.source, value);
    cached.set(item.source, value);
  }
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, `${JSON.stringify(Object.fromEntries(cached), null, 2)}\n`);
  console.log(`Translated ${pending.length} messages with the configured local model`);
}

catalog.schemaVersion = 1;
catalog.generatedAt = new Date().toISOString();
catalog.messages = sources.map(({ source, locations }) => ({
  id: messageId(source), zhTW: source,
  en: normalizeReviewedEnglish(source, reviewedCorrections[source] || overrides[source] || previous.get(source) || compatiblePrevious(source) || translated.get(source) || cached.get(source)),
  locations
}));
fs.writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Wrote ${catalog.messages.length} bilingual messages to ${path.relative(root, catalogPath)}`);
