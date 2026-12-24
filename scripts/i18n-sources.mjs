import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { parse } = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(scriptDir, '..');

const HAN = /\p{Script=Han}/u;
const SOURCE_FILES = [
  'src/generated/Game.tsx',
  'src/generated/CrazyGamesGame.tsx',
  'src/crazygames/bridge.ts',
  'src/firebase/bridge.ts',
  'src/global-api/client.ts',
  'spa/main.tsx',
  'crazygames/main.ts'
];

const EXTRA_SOURCES = [
  '大清帝國載入中',
  '正在讀取遊戲與雲端狀態，請稍候……',
  '遊戲載入失敗，請重新整理頁面。',
  // The current introduction is assembled from legacy text through chained replacements.
  // Keep the shared prefix explicit so the display layer can localize the composed result.
  '王朝累計年份不會因皇帝繼位重置，會持續影響',
  '天命{{0}}年'
];

export const normalizeMessage = value => String(value ?? '')
  .replace(/\r\n?/g, '\n')
  .replace(/[ \t]+/g, ' ')
  .replace(/ *\n */g, '\n')
  .trim();

const templateMessage = node => normalizeMessage(node.quasis.map((quasi, index) =>
  quasi.value.cooked + (index < node.expressions.length ? `{{${index}}}` : '')).join(''));

const containsJsx = node => {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'JSXElement' || node.type === 'JSXFragment') return true;
  return Object.entries(node).some(([key, value]) => key !== 'loc' && key !== 'start' && key !== 'end' &&
    (Array.isArray(value) ? value.some(containsJsx) : containsJsx(value)));
};

export function jsxMessage(children) {
  if (!Array.isArray(children) || children.length < 2 || children.some(child =>
    child.type !== 'JSXText' && (child.type !== 'JSXExpressionContainer' || child.expression.type === 'JSXEmptyExpression' || containsJsx(child.expression)))) return null;
  let expressionIndex = 0;
  const source = normalizeMessage(children.map(child => child.type === 'JSXText'
    ? child.value
    : `{{${expressionIndex++}}}`).join(''));
  return HAN.test(source) ? { source, expressions: children.filter(child => child.type === 'JSXExpressionContainer').map(child => child.expression) } : null;
}

const parseFile = filename => {
  let source = fs.readFileSync(path.join(root, filename), 'utf8');
  source = source.replace(/\/\* ===== ClientI18n\.html ===== \*\/[\s\S]*?(?=\/\* ===== ClientCore\.html ===== \*\/)/, '');
  return parse(source, {
  sourceType: 'module',
  plugins: ['jsx', 'typescript', 'optionalChaining', 'nullishCoalescingOperator']
  });
};

export function extractI18nSources() {
  const messages = new Map();
  const store = (source, filename, kind) => {
    const normalized = normalizeMessage(source);
    if (!normalized || !HAN.test(normalized)) return;
    const existing = messages.get(normalized) || { source: normalized, locations: [] };
    if (existing.locations.length < 8) existing.locations.push(`${filename}:${kind}`);
    messages.set(normalized, existing);
  };
  const add = (source, filename, kind) => {
    const normalized = normalizeMessage(source);
    store(normalized, filename, kind);
    if (!normalized.includes('\n') && normalized.length < 80) return;
    for (const segment of normalized.split(/\n+|(?<=[。！？；])/u)) {
      const value = normalizeMessage(segment);
      if (value && value !== normalized) store(value, filename, `${kind}-segment`);
    }
  };

  for (const filename of SOURCE_FILES) {
    const fullPath = path.join(root, filename);
    if (!fs.existsSync(fullPath)) continue;
    const ast = parseFile(filename);
    traverse(ast, {
      StringLiteral(pathRef) { add(pathRef.node.value, filename, 'string'); },
      TemplateLiteral(pathRef) { add(templateMessage(pathRef.node), filename, 'template'); },
      JSXText(pathRef) { add(pathRef.node.value, filename, 'jsx'); },
      JSXElement(pathRef) { const message = jsxMessage(pathRef.node.children); if (message) add(message.source, filename, 'jsx-template'); }
    });
  }
  EXTRA_SOURCES.forEach(source => add(source, 'Index.html', 'static'));
  return [...messages.values()].sort((left, right) => left.source.localeCompare(right.source, 'zh-Hant'));
}

export const messageId = source => `msg_${crypto.createHash('sha256').update(source).digest('hex').slice(0, 16)}`;
