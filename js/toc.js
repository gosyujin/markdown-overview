/*
 * toc.js — 見出しの並びを目次用の入れ子にする（純粋関数のみ）
 *
 * 規則: 各見出しは「自分より前にあって、自分よりレベルが浅い、いちばん近い見出し」の子になる。
 * レベルが飛んでいても（h1 の次が h3 など）、空の段を挟まず 1 段だけ下げる。
 * 例: h1 A, h3 B, h2 C, h1 D → A[B, C], D
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.MDO = root.MDO || {}).Toc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // items: 文書順の [{ level: 1〜6, text, slug }] → [{ level, text, slug, children: [...] }]
  function tree(items) {
    var roots = [];
    var path = []; // いま見ている位置までの祖先（浅い順）
    (items || []).forEach(function (item) {
      while (path.length && path[path.length - 1].level >= item.level) path.pop();
      var node = { level: item.level, text: item.text, slug: item.slug, children: [] };
      (path.length ? path[path.length - 1].children : roots).push(node);
      path.push(node);
    });
    return roots;
  }

  return { tree: tree };
});
