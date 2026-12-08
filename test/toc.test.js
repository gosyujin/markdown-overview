'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Toc = require('../js/toc.js');

const h = (level, text) => ({ level, text, slug: text.toLowerCase() });
// 形だけ比べやすいよう "A[B,C]" のような文字列にする
const shape = (nodes) => nodes.map((n) => n.text + (n.children.length ? '[' + shape(n.children) + ']' : '')).join(',');

test('tree: レベルに従って入れ子にする', () => {
  const t = Toc.tree([h(1, 'A'), h(2, 'B'), h(3, 'C'), h(2, 'D'), h(1, 'E')]);
  assert.equal(shape(t), 'A[B[C],D],E');
  assert.deepEqual(t[1], { level: 1, text: 'E', slug: 'e', children: [] });
});

test('tree: レベルが飛んでも 1 段だけ下げる', () => {
  assert.equal(shape(Toc.tree([h(1, 'A'), h(3, 'B'), h(2, 'C'), h(1, 'D')])), 'A[B,C],D');
});

test('tree: 深い見出しから始まる文書は、それを最上位として扱う', () => {
  assert.equal(shape(Toc.tree([h(3, 'A'), h(3, 'B'), h(2, 'C'), h(3, 'D')])), 'A,B,C[D]');
});

test('tree: 空の入力は空の配列', () => {
  assert.deepEqual(Toc.tree([]), []);
  assert.deepEqual(Toc.tree(null), []);
});
