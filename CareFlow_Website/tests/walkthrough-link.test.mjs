import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

test('walkthrough opens only on double-click or native keyboard activation, with packaged media', () => {
  const source = ts.createSourceFile('page.tsx', readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let link;
  function visit(node) {
    if (ts.isJsxOpeningElement(node) && node.tagName.getText(source) === 'a' && node.attributes.getText(source).includes('walkthrough-link')) link = node;
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(link);
  const attrs = Object.fromEntries(link.attributes.properties.map(a => [a.name.getText(source), a.initializer]));
  assert.equal(attrs.href.text, '/walkthrough/index.html');
  assert.equal(attrs.rel.text, 'noopener noreferrer');
  const opened = [];
  const handler = name => new Function('window', `return (${attrs[name].expression.getText(source)})`)({open: (...args) => opened.push(args)});
  let prevented = false;
  const event = {detail: 1, currentTarget: {href: 'https://careflow.example/walkthrough/index.html'}, preventDefault() { prevented = true; }};
  handler('onClick')(event);
  assert.equal(prevented, true);
  assert.equal(opened.length, 0);
  handler('onDoubleClick')(event);
  assert.deepEqual(opened, [[event.currentTarget.href, '_blank', 'noopener,noreferrer']]);
  prevented = false;
  handler('onClick')({...event, detail: 0});
  assert.equal(prevented, false, 'Enter must retain native link activation');
  const root = new URL('../public/walkthrough/', import.meta.url);
  const html = readFileSync(new URL('index.html', root), 'utf8');
  assert.doesNotMatch(html, /file:\/\/|\/Users\//);
  for (const [, value] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https:|data:|#)/.test(value)) continue;
    assert.ok(existsSync(new URL(value, root)), `Missing asset: ${value}`);
  }
});
