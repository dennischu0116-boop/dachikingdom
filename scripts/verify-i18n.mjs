import fs from 'node:fs';
import path from 'node:path';
import { extractI18nSources, messageId, root } from './i18n-sources.mjs';

const catalog = JSON.parse(fs.readFileSync(path.join(root, 'shared/i18n/catalog.json'), 'utf8'));
const reviewedCorrections = JSON.parse(fs.readFileSync(path.join(root, 'shared/i18n/reviewed-corrections.json'), 'utf8'));
const messages = catalog.messages || [];
const fail = message => { throw new Error(message); };
const placeholders = value => [...String(value).matchAll(/\{\{(\d+)\}\}/g)].map(match => match[1]).sort().join(',');
const ids = new Set(), zh = new Set();
const obviousTranslationArtifacts = /I don.t know|It.s all right|It.s not a good idea|I.m sorry|\bDPRK\b|\bMin-soo\b|Cold House|Back House|Takeshi|High-capacity text|Photo by|Flickr|Libya Protests|Syria Protests|_Other Organiser|Chuckles|Applause|Christmas|This post is part of|Five Tray|login cane|Come on\. Come on|Western applied|body--|silver--|-{10,}|_{4,}/i;
const unsupportedFirstPerson = /\b(?:I(?:'m| am| don.t| can.t| have| think| will))\b/i;

for (const message of messages) {
  if (!message.id || ids.has(message.id)) fail(`Duplicate or missing i18n id: ${message.id}`);
  if (!message.zhTW || zh.has(message.zhTW)) fail(`Duplicate or missing zh-TW source: ${message.zhTW}`);
  if (!message.en || /\p{Script=Han}/u.test(message.en)) fail(`Missing English translation: ${message.id} ${message.zhTW.slice(0, 80)}`);
  if (placeholders(message.zhTW) !== placeholders(message.en)) fail(`Placeholder mismatch: ${message.id}`);
  if (obviousTranslationArtifacts.test(message.en)) fail(`Obvious English translation artifact: ${message.id} ${message.en.slice(0, 120)}`);
  if (!message.zhTW.includes('♪') && message.en.includes('♪')) fail(`Unexpected music symbol in English translation: ${message.id}`);
  if (!/[朕我本人]/u.test(message.zhTW) && unsupportedFirstPerson.test(message.en)) fail(`Unexpected first-person English translation: ${message.id}`);
  if (message.zhTW.includes('文治') && /\bWenji\b/i.test(message.en)) fail(`Civil Ability mistranslated as a name: ${message.id}`);
  if (message.zhTW.includes('武') && /\b(?:Takeshi|Wind)\b/i.test(message.en)) fail(`Martial term mistranslated: ${message.id}`);
  if (message.zhTW.includes('萬') && !message.zhTW.includes('文') && /\bMan\b/.test(message.en)) fail(`Ten-thousand unit mistranslated: ${message.id}`);
  if (message.zhTW.length >= 120 && message.en.length < message.zhTW.length * 0.55) fail(`Suspiciously short long-form English translation: ${message.id}`);
  if (message.id !== messageId(message.zhTW)) fail(`Unstable i18n id: ${message.id}`);
  ids.add(message.id); zh.add(message.zhTW);
}

const sources = extractI18nSources();
const missing = sources.filter(item => !zh.has(item.source));
const stale = messages.filter(message => !sources.some(item => item.source === message.zhTW));
if (missing.length) fail(`Missing ${missing.length} catalog messages; first: ${missing.slice(0, 8).map(item => item.source).join(' | ')}`);
if (stale.length) fail(`Stale ${stale.length} catalog messages; run npm run i18n:update`);
for (const [source, translation] of Object.entries(reviewedCorrections)) {
  if (!sources.some(item => item.source === source)) fail(`Stale reviewed correction: ${source.slice(0, 100)}`);
  if (!translation || placeholders(source) !== placeholders(translation)) fail(`Invalid reviewed correction placeholders: ${source.slice(0, 100)}`);
}

const required = ['The Qing Empire', 'Language', 'Automatic (platform locale)', 'Traditional Chinese', 'English'];
for (const expected of required) if (!messages.some(message => message.en === expected)) fail(`Required English term missing: ${expected}`);
console.log(JSON.stringify({ messages: messages.length, locales: ['zh-TW', 'en'], missing: 0, stale: 0 }, null, 2));
