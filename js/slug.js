/*
 * slug.js — 見出しテキストから GitHub 互換のアンカー名（slug）を作る（純粋関数のみ）
 *
 * GitHub（github-slugger）と同じ規則:
 *   1. 小文字にする
 *   2. 文字（各国語を含む）・結合文字・数字・連結句読点（_ など）・半角スペース・ハイフン 以外を削除
 *   3. 半角スペースを - にする
 *   4. 同じ slug が2回目以降に出たら -1, -2 … を付ける
 * 例: "0-1.request_to_sysbu.txt" → "0-1request_to_sysbutxt"
 *     "付録 B. スクリプト"        → "付録-b-スクリプト"
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.MDO = root.MDO || {}).Slug = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var REMOVE = /[^\p{L}\p{M}\p{N}\p{Pc} -]/gu;

  function slug(text) {
    return String(text == null ? '' : text).toLowerCase().replace(REMOVE, '').replace(/ /g, '-');
  }

  // 1文書ぶんの重複管理つき slug 生成器
  function createSlugger() {
    var occurrences = Object.create(null);
    return function (text) {
      var base = slug(text);
      var out = base;
      while (out in occurrences) {
        occurrences[base]++;
        out = base + '-' + occurrences[base];
      }
      occurrences[out] = 0;
      return out;
    };
  }

  return { slug: slug, createSlugger: createSlugger };
});
