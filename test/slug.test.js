'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Slug = require('../js/slug.js');

test('slug: GitHub と同じ規則（記号削除・小文字・スペース→-）', () => {
  assert.equal(Slug.slug('0-1.request_to_sysbu.txt'), '0-1request_to_sysbutxt');
  assert.equal(Slug.slug('Compare-FolderHash.ps1'), 'compare-folderhashps1');
  assert.equal(Slug.slug('Hello, World!'), 'hello-world');
  assert.equal(Slug.slug('  a  b '), '--a--b-');
});

test('slug: 日本語は残し、全角記号・全角スペースは消す', () => {
  assert.equal(Slug.slug('付録 B. スクリプト'), '付録-b-スクリプト');
  assert.equal(Slug.slug('手順（4-5）　監査を止める'), '手順4-5監査を止める');
});

test('createSlugger: 重複には -1, -2 を付ける', () => {
  const s = Slug.createSlugger();
  assert.deepEqual(['a', 'a', 'a', 'a-1'].map(s), ['a', 'a-1', 'a-2', 'a-1-1']);
});
