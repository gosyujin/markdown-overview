/*
 * tabtitle.js — Markdown ソースからタブに出す短い名前を作る（純粋関数のみ）
 *
 * 規則:
 *   1. 最初の見出し（# 〜 ######）を使う。コードブロック（``` / ~~~）の中の # は見出しとみなさない
 *   2. 見出しが無ければ、最初の「文字のある行」を使う
 *   3. 強調・コード・リンクなどの記号は外し、長すぎるものは切り詰める
 * 見るのは先頭 SCAN_LINES 行だけ（巨大な入力でも軽く済ませるため）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.MDO = root.MDO || {}).TabTitle = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SCAN_LINES = 200;
  var MAX_CHARS = 80;

  // 行頭の引用・箇条書き・番号・タスクの記号と、行内の装飾記号を外す
  function clean(line) {
    var s = String(line)
      .replace(/^\s*(?:(?:>|[-*+]|\d+[.)])\s+)*/, '')
      .replace(/^\[[ xX]\]\s+/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/\*\*|__|~~|[*`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    // 区切り線（---）や表の罫線（|---|）のように、文字を含まない行は名前にしない
    if (!/[\p{L}\p{N}]/u.test(s)) return '';
    var chars = Array.from(s);
    return chars.length > MAX_CHARS ? chars.slice(0, MAX_CHARS).join('') + '…' : s;
  }

  function fromText(text) {
    var lines = String(text == null ? '' : text).split(/\r\n|\r|\n/, SCAN_LINES);
    var fence = '';
    var first = '';
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var f = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fence) {
        if (f && f[1].charAt(0) === fence.charAt(0) && f[1].length >= fence.length && !f[2].trim()) fence = '';
        continue;
      }
      if (f) { fence = f[1]; continue; }
      var h = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
      if (h) {
        var title = clean(h[1]);
        if (title) return title;
        continue;
      }
      if (!first) first = clean(line);
    }
    return first;
  }

  return { fromText: fromText };
});
