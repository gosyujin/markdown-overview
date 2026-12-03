'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const TabTitle = require('../js/tabtitle.js');

test('fromText: 最初の見出しを使う（本文が先にあっても見出し優先）', () => {
  assert.equal(TabTitle.fromText('# 設計メモ\n\n本文'), '設計メモ');
  assert.equal(TabTitle.fromText('結論から書きます。\n\n## 手順 ##\n\n### 補足'), '手順');
});

test('fromText: 見出しが無ければ最初の文字のある行', () => {
  assert.equal(TabTitle.fromText('\n\n---\n最初の行です\n次の行'), '最初の行です');
  assert.equal(TabTitle.fromText('- [x] **買い物** に行く'), '買い物 に行く');
  assert.equal(TabTitle.fromText('> 1. 引用の中の番号'), '引用の中の番号');
});

test('fromText: コードブロックの中の # は見出しにしない', () => {
  assert.equal(TabTitle.fromText('```bash\n# コメント\n```\n\n## 本当の見出し'), '本当の見出し');
  assert.equal(TabTitle.fromText('~~~\n# a\n```\n# b\n~~~\n# c'), 'c');
});

test('fromText: 装飾記号を外す（snake_case の _ は残す）', () => {
  assert.equal(TabTitle.fromText('# `app.js` の **変更** [詳細](https://example.com/x)'), 'app.js の 変更 詳細');
  assert.equal(TabTitle.fromText('## request_to_sysbu.txt'), 'request_to_sysbu.txt');
  assert.equal(TabTitle.fromText('# <b>太字</b> ![図](a.png)'), '太字 図');
});

test('fromText: 長い名前は切り詰める / 空・記号だけは空文字', () => {
  const long = TabTitle.fromText('# ' + 'あ'.repeat(200));
  assert.equal(Array.from(long).length, 81);
  assert.ok(long.endsWith('…'));
  assert.equal(TabTitle.fromText(''), '');
  assert.equal(TabTitle.fromText(null), '');
  assert.equal(TabTitle.fromText('---\n| --- | --- |\n   '), '');
});
