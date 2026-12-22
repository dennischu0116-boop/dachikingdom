import { jsxMessage, normalizeMessage } from './i18n-sources.mjs';

const TRANSLATABLE_ATTRIBUTES = new Set(['aria-label', 'title', 'placeholder', 'alt']);

export default function i18nDisplayPlugin({ types: t }) {
  const qingCall = (name, args) => t.callExpression(t.identifier(name), args);
  return {
    name: 'qing-i18n-display-layer',
    visitor: {
      JSXElement(pathRef) {
        const message = jsxMessage(pathRef.node.children);
        if (!message) return;
        pathRef.node.children = [t.jsxExpressionContainer(qingCall('qingT', [
          t.stringLiteral(message.source), t.arrayExpression(message.expressions)
        ]))];
      },
      JSXExpressionContainer(pathRef) {
        if (pathRef.node.expression.type === 'JSXEmptyExpression') return;
        if (!t.isJSXElement(pathRef.parent) && !t.isJSXFragment(pathRef.parent)) return;
        const expression = pathRef.node.expression;
        if (t.isCallExpression(expression) && t.isIdentifier(expression.callee) && ['qingT', 'qingDisplay'].includes(expression.callee.name)) return;
        pathRef.node.expression = qingCall('qingDisplay', [expression]);
      },
      JSXAttribute(pathRef) {
        const name = pathRef.node.name?.name;
        if (!TRANSLATABLE_ATTRIBUTES.has(name) || !t.isStringLiteral(pathRef.node.value)) return;
        const value = normalizeMessage(pathRef.node.value.value);
        if (!value) return;
        pathRef.node.value = t.jsxExpressionContainer(qingCall('qingT', [t.stringLiteral(value)]));
      }
    }
  };
}
