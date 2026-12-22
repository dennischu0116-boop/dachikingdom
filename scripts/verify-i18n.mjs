import fs from 'node:fs';
import path from 'node:path';
import { extractI18nSources, messageId, root } from './i18n-sources.mjs';

const catalog = JSON.parse(fs.readFileSync(path.join(root, 'shared/i18n/catalog.json'), 'utf8'));
const messages = catalog.messages || [];
const fail = message => { throw new Error(message); };
const placeholders = value => [...String(value).matchAll(/\{\{(\d+)\}\}/g)].map(match => match[1]).sort().join(',');
const ids = new Set(), zh = new Set();

for (const message of messages) {
  if (!message.id || ids.has(message.id)) fail(`Duplicate or missing i18n id: ${message.id}`);
  if (!message.zhTW || zh.has(message.zhTW)) fail(`Duplicate or missing zh-TW source: ${message.zhTW}`);
  if (!message.en || /\p{Script=Han}/u.test(message.en)) fail(`Missing English translation: ${message.id} ${message.zhTW.slice(0, 80)}`);
  if (placeholders(message.zhTW) !== placeholders(message.en)) fail(`Placeholder mismatch: ${message.id}`);
  if (message.id !== messageId(message.zhTW)) fail(`Unstable i18n id: ${message.id}`);
  ids.add(message.id); zh.add(message.zhTW);
}

const sources = extractI18nSources();
const missing = sources.filter(item => !zh.has(item.source));
const stale = messages.filter(message => !sources.some(item => item.source === message.zhTW));
if (missing.length) fail(`Missing ${missing.length} catalog messages; first: ${missing.slice(0, 8).map(item => item.source).join(' | ')}`);
if (stale.length) fail(`Stale ${stale.length} catalog messages; run npm run i18n:update`);

const required = ['The Qing Empire', 'Language', 'Automatic (platform locale)', 'Traditional Chinese', 'English'];
for (const expected of required) if (!messages.some(message => message.en === expected)) fail(`Required English term missing: ${expected}`);
console.log(JSON.stringify({ messages: messages.length, locales: ['zh-TW', 'en'], missing: 0, stale: 0 }, null, 2));
