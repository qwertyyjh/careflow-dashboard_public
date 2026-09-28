import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

test('walkthrough uses native click, touch and keyboard navigation with packaged media', () => {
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
  assert.equal(attrs.target.text, '_blank');
  assert.equal(attrs.title.text, '웹사이트 시연 열기 (새 탭)');
  assert.equal(attrs.onClick, undefined, 'Native click must not be prevented');
  assert.equal(attrs.onDoubleClick, undefined, 'No scripted popup or double-click requirement');
  const root = new URL('../public/walkthrough/', import.meta.url);
  for (const [file, count, duration] of [['index.html', 8, 90], ['full.html', 93, 1079.083]]) {
    const html = readFileSync(new URL(file, root), 'utf8');
    assert.doesNotMatch(html, /file:\/\/|\/Users\//);
    const chapters = JSON.parse(html.match(/const chapters=(.*?);const v=/)[1]);
    assert.equal(chapters.length, count);
    const last = chapters.at(-1);
    assert.ok(Math.abs(last.start + last.duration - duration) < 0.01);
    assert.match(html, /href="index.html"/);
    assert.match(html, /href="full.html"/);
    for (const [, value] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https:|data:|#)/.test(value)) continue;
      assert.ok(existsSync(new URL(value, root)), `Missing asset: ${value}`);
    }
  }
});
