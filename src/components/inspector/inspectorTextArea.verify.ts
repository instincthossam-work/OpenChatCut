import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolveInspectorTextAreaRows } from './inspectorTextArea';
import { PropSchemaField } from './PropSchemaField';

assert.equal(resolveInspectorTextAreaRows(''), 1);
assert.equal(resolveInspectorTextAreaRows('One line'), 1);
assert.equal(resolveInspectorTextAreaRows('First\nSecond'), 2);
assert.equal(resolveInspectorTextAreaRows('First\nSecond\nThird'), 2);

// Template text fields must pick their base direction from the content, or an
// Arabic value like "3 خطوات" / "أطلقه اليوم!" shows its digits and punctuation
// on the wrong end in the inspector while the template renders it correctly.
const textField = renderToStaticMarkup(createElement(PropSchemaField, {
  spec: { key: 'headline', label: 'العنوان', type: 'text', defaultValue: '' },
  value: '3 خطوات عملية',
  onChange: () => undefined,
}));
assert.match(textField, /<textarea[^>]*dir="auto"/, 'text props must render an RTL-aware textarea');
assert.ok(textField.includes('3 خطوات عملية'));

console.log('inspectorTextArea.verify: compact, direction-aware text field passed');
