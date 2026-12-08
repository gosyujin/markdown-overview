/*
 * app.js — Markdown Overview 本体
 *
 * 方針:
 *  - 入力（全タブぶん）・マスク定義はメモリ上にしか置かない。localStorage / Cookie / IndexedDB / 通信は使わない。
 *  - マスクは「Markdown ソース」に対して置換してからレンダリングする。
 *    こうすると見出し・コード・表・リンク等どこに現れた語句も一貫して置換され、コピーされる内容も表示と一致する。
 *  - 出力は DOMPurify でサニタイズ（貼り付けテキストに含まれる HTML / script は無効化）。
 */
(function () {
  'use strict';

  var Mask = window.MDO.Mask;
  var Vault = window.MDO.Vault;
  var TableText = window.MDO.TableText;
  var Slug = window.MDO.Slug;
  var TabTitle = window.MDO.TabTitle;
  var Toc = window.MDO.Toc;

  function $(sel) { return document.querySelector(sel); }

  var els = {
    src: $('#src'), preview: $('#preview'), status: $('#status'),
    modeRaw: $('#mode-raw'), modeMask: $('#mode-mask'),
    btnRules: $('#btn-rules'), rulesCount: $('#rules-count'),
    inputPane: $('#input-pane'), btnPaste: $('#btn-paste'), btnToggleSrc: $('#btn-toggle-src'), btnClear: $('#btn-clear'), btnTheme: $('#btn-theme'),
    file: $('#file'), tabList: $('#tab-list'), btnNewTab: $('#btn-new-tab'),
    dialog: $('#rules-dialog'), rulesSrc: $('#rules-src'), rulesInfo: $('#rules-info'),
    pass: $('#pass'), rulesFile: $('#rules-file'),
    saveEnc: $('#rules-save-enc'), savePlain: $('#rules-save-plain'), rulesClear: $('#rules-clear')
  };

  var state = { mode: 'raw', rules: [], ruleErrors: [], theme: 'auto', tocOpen: true };

  /* ======================= サニタイズ設定 ======================= */

  var SAFE_HREF = /^(https?:|mailto:)/i;
  var PAGE_HREF = /^#./;

  // 見出しの id には接頭辞を付ける。ページ本体の id（#preview, #src など）と衝突させないため。
  // リンク側は GitHub と同じ素の slug（#slug）のままでよい（クリック時に接頭辞を補って探す）。
  var ANCHOR_PREFIX = 'mdo-';

  var purifyConfig = {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'option', 'iframe', 'object', 'embed', 'link', 'meta', 'base'],
    FORBID_ATTR: ['style']
  };

  /* ======================= レンダリング ======================= */

  var renderTimer = 0;
  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 120);
  }

  // 表示中のタブ（activeTab）を描画する。貼り付け欄の内容がそのタブの内容。
  function render() {
    clearTimeout(renderTimer);
    var raw = els.src.value;
    if (activeTab.text !== raw) { activeTab.text = raw; activeTab.title = null; }
    renderPreview(raw);
    renderTabs();
  }

  function renderPreview(raw) {
    var maskedCount = 0;

    if (!raw.trim()) {
      showEmpty();
      updateStatus(0);
      return;
    }

    var text = raw;
    if (state.mode === 'mask') {
      var r = Mask.apply(raw, state.rules, { mark: true });
      text = r.text;
      maskedCount = r.count;
    }

    var html = window.marked.parse(text, { gfm: true, breaks: false, async: false });
    var frag = window.DOMPurify.sanitize(html, purifyConfig);
    enhance(frag);
    if (state.mode === 'mask') highlightMasked(frag);
    var body = document.createElement('div');
    body.className = 'md-body';
    body.appendChild(frag);
    els.preview.replaceChildren(body);
    updateStatus(maskedCount);
  }

  // 初期 HTML に書かれた空表示を退避しておき、入力が空になったら戻す
  var emptyTemplate = els.preview.firstElementChild.cloneNode(true);
  function showEmpty() { els.preview.replaceChildren(emptyTemplate.cloneNode(true)); }

  function updateStatus(maskedCount) {
    if (state.mode !== 'mask') { els.status.textContent = ''; return; }
    if (!state.rules.length) { els.status.textContent = 'Mask: ルール未設定'; return; }
    els.status.textContent = 'Mask: ' + maskedCount + ' 箇所を置換（ルール ' + state.rules.length + ' 件）';
  }

  /* ----------- マスク箇所の黄色マーカー ----------- */

  // Mask.apply が置換箇所を MARK_OPEN … MARK_CLOSE で囲んでいる。
  // 描画後の DOM を文書順にたどり、囲まれた範囲を <mark class="masked"> にする（要素をまたいでも対応）。
  function highlightMasked(root) {
    var OPEN = Mask.MARK_OPEN, CLOSE = Mask.MARK_CLOSE;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var nodes = [];
    for (var n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
    var inside = false;
    nodes.forEach(function (node) {
      var v = node.nodeValue;
      if (!inside && v.indexOf(OPEN) < 0 && v.indexOf(CLOSE) < 0) return;
      var frag = document.createDocumentFragment();
      var buf = '';
      function flush() {
        if (!buf) return;
        if (inside) {
          var m = document.createElement('mark');
          m.className = 'masked';
          m.textContent = buf;
          frag.appendChild(m);
        } else {
          frag.appendChild(document.createTextNode(buf));
        }
        buf = '';
      }
      for (var i = 0; i < v.length; i++) {
        var ch = v.charAt(i);
        if (ch === OPEN) { flush(); inside = true; }
        else if (ch === CLOSE) { flush(); inside = false; }
        else buf += ch;
      }
      flush();
      node.replaceWith(frag);
    });
    // 属性（リンク先など）に紛れた目印文字は取り除く
    root.querySelectorAll('*').forEach(function (el) {
      Array.prototype.forEach.call(el.attributes, function (a) {
        // marked は URL 中の目印文字を %EE%80%80 / %EE%80%81 に変換する
        var c = Mask.stripMarks(a.value).replace(/%EE%80%8[01]/gi, '');
        if (c !== a.value) el.setAttribute(a.name, c);
      });
    });
  }

  /* ----------- DOM の後処理 ----------- */

  function enhance(root) {
    // 見出しに GitHub 互換の id を付ける（ページ内リンク #slug の飛び先）
    // 記号だけの見出しは slug が空になるので、slug には現れない「.」で始まる連番を代わりに使う（目次から飛べるように）
    var slugger = Slug.createSlugger();
    var noSlug = 0;
    var headings = [];
    root.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(function (h) {
      var s = slugger(Mask.stripMarks(h.textContent)) || '.' + (++noSlug);
      h.id = ANCHOR_PREFIX + s;
      var text = h.textContent.replace(/\s+/g, ' ').trim();
      if (text) headings.push({ level: Number(h.tagName.charAt(1)), text: text, slug: s });
    });

    // 目次を文頭に置く。中のリンクは下のリンク処理でページ内リンクになる
    var toc = buildToc(headings);
    if (toc) root.insertBefore(toc, root.firstChild);

    // リンク: http(s)/mailto は別タブで開き referrer を送らない。#〜 はページ内リンク。それ以外は無効化
    root.querySelectorAll('a').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (PAGE_HREF.test(href)) {
        a.removeAttribute('target');
        a.classList.add('page-link');
      } else if (SAFE_HREF.test(href)) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer nofollow');
      } else {
        a.removeAttribute('href');
        a.removeAttribute('target');
      }
    });

    // 画像: data: のみ許可。外部画像は取得せずプレースホルダに（閲覧しただけで外部へ送信されるのを防ぐ）
    root.querySelectorAll('img').forEach(function (img) {
      var src = img.getAttribute('src') || '';
      if (!/^data:image\//i.test(src)) {
        var ph = document.createElement('span');
        ph.className = 'img-blocked';
        ph.textContent = '[画像を表示しません: ' + (img.getAttribute('alt') || src.slice(0, 60)) + ']';
        img.replaceWith(ph);
      }
    });

    // チェックボックス以外の input は除去、タスクリストにクラス付与
    root.querySelectorAll('input').forEach(function (inp) {
      if (inp.type !== 'checkbox') { inp.remove(); return; }
      inp.disabled = true;
      var li = inp.closest('li');
      if (li) {
        li.classList.add('task-item');
        if (li.parentElement) li.parentElement.classList.add('contains-task-list');
      }
    });

    root.querySelectorAll('pre').forEach(wrapCode);
    root.querySelectorAll('table').forEach(wrapTable);
  }

  /* ----------- 目次 ----------- */

  var TOC_MIN = 2; // 見出しがこれより少ない文書には目次を付けない

  function tocList(nodes) {
    var ul = document.createElement('ul');
    nodes.forEach(function (n) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.setAttribute('href', '#' + n.slug);
      a.textContent = n.text; // Mask 中の目印文字もそのまま入れる（後段の highlightMasked がマーカーにする）
      li.appendChild(a);
      if (n.children.length) li.appendChild(tocList(n.children));
      ul.appendChild(li);
    });
    return ul;
  }

  // headings: 文書順の [{ level, text, slug }]。開閉の状態は描画し直しても引き継ぐ
  function buildToc(headings) {
    if (headings.length < TOC_MIN) return null;
    var nav = document.createElement('nav');
    nav.className = 'toc';
    nav.setAttribute('aria-label', '目次');
    var details = document.createElement('details');
    details.open = state.tocOpen;
    details.addEventListener('toggle', function () { state.tocOpen = details.open; });
    var summary = document.createElement('summary');
    summary.textContent = '目次';
    details.appendChild(summary);
    details.appendChild(tocList(Toc.tree(headings)));
    nav.appendChild(details);
    return nav;
  }

  var LANG_ALIAS = {
    jsonc: 'json', json5: 'json', tsx: 'typescript', jsx: 'javascript', toml: 'ini', vue: 'xml',
    docker: 'dockerfile', tf: 'plaintext', hcl: 'plaintext', text: '', txt: '', plain: '', output: ''
  };

  function button(label, kind, aria) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'copy';
    b.dataset.copy = kind;
    b.textContent = label;
    b.dataset.label = label;
    if (aria) b.setAttribute('aria-label', aria);
    return b;
  }

  function makeHead(labelText, buttons) {
    var head = document.createElement('div');
    head.className = 'block-head';
    var l = document.createElement('span');
    l.className = 'lang';
    l.textContent = labelText;
    var actions = document.createElement('span');
    actions.className = 'actions';
    buttons.forEach(function (b) { actions.appendChild(b); });
    head.appendChild(l);
    head.appendChild(actions);
    return head;
  }

  function wrapCode(pre) {
    var code = pre.querySelector('code');
    if (!code) return;
    var m = /(?:^|\s)language-([^\s]+)/.exec(code.className || '');
    var lang = m ? m[1].toLowerCase() : '';
    var hl = Object.prototype.hasOwnProperty.call(LANG_ALIAS, lang) ? LANG_ALIAS[lang] : lang;
    var hljs = window.hljs;
    if (hl && hljs && hljs.getLanguage(hl)) {
      try {
        code.innerHTML = hljs.highlight(code.textContent, { language: hl, ignoreIllegals: true }).value;
        code.classList.add('hljs');
      } catch (e) { /* ハイライト失敗時は素のまま */ }
    }
    pre.tabIndex = 0; // キーボードでフォーカスでき、フォーカス時にコピーボタンも出る
    var wrap = document.createElement('div');
    wrap.className = 'block code-block';
    wrap.appendChild(makeHead(lang || 'code', [button('コピー', 'code', 'コードをコピー')]));
    pre.replaceWith(wrap);
    wrap.appendChild(pre);
  }

  function wrapTable(table) {
    var wrap = document.createElement('div');
    wrap.className = 'block table-block';
    wrap.appendChild(makeHead('table', [
      button('コピー', 'tsv', '表をタブ区切りでコピー（Excel / スプレッドシート向け）'),
      button('Markdown', 'md', '表をMarkdownでコピー'),
      button('テキスト', 'text', '表を罫線テキストでコピー（テキストメール向け）')
    ]));
    var scroll = document.createElement('div');
    scroll.className = 'table-scroll';
    scroll.tabIndex = 0;
    table.replaceWith(wrap);
    wrap.appendChild(scroll);
    scroll.appendChild(table);
  }

  /* ======================= コピー ======================= */

  function cellText(c) { return c.textContent.replace(/[\t\r\n]+/g, ' ').trim(); }

  function tableToTsv(table) {
    return Array.prototype.map.call(table.rows, function (tr) {
      return Array.prototype.map.call(tr.cells, cellText).join('\t');
    }).join('\n');
  }

  function tableToRuledText(table) {
    return TableText.render(Array.prototype.map.call(table.rows, function (tr) {
      return Array.prototype.map.call(tr.cells, function (c) { return c.textContent; });
    }));
  }

  function inlineToMd(node) {
    var out = '';
    node.childNodes.forEach(function (n) {
      if (n.nodeType === 3) { out += n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      var inner = inlineToMd(n);
      switch (n.tagName) {
        case 'CODE': out += '`' + n.textContent + '`'; break;
        case 'STRONG': case 'B': out += '**' + inner + '**'; break;
        case 'EM': case 'I': out += '*' + inner + '*'; break;
        case 'DEL': out += '~~' + inner + '~~'; break;
        case 'BR': out += '<br>'; break;
        case 'A': out += n.getAttribute('href') ? '[' + inner + '](' + n.getAttribute('href') + ')' : inner; break;
        default: out += inner;
      }
    });
    return out;
  }

  function tableToMarkdown(table) {
    var rows = Array.prototype.map.call(table.rows, function (tr) {
      return Array.prototype.map.call(tr.cells, function (c) {
        return inlineToMd(c).replace(/\|/g, '\\|').replace(/\s*[\r\n]+\s*/g, '<br>').trim();
      });
    });
    if (!rows.length) return '';
    var aligns = Array.prototype.map.call(table.rows[0].cells, function (c) {
      var a = c.getAttribute('align');
      return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---';
    });
    var line = function (cells) { return '| ' + cells.join(' | ') + ' |'; };
    var out = [line(rows[0]), line(aligns)];
    rows.slice(1).forEach(function (r) { out.push(line(r)); });
    return out.join('\n');
  }

  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.className = 'sr-copy';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* noop */ }
      ta.remove();
      ok ? resolve() : reject(new Error('copy failed'));
    });
  }

  // Clipboard API が使えない／許可されない環境（埋め込みビューなど）では execCommand にフォールバックする
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }

  els.preview.addEventListener('click', function (ev) {
    var btn = ev.target.closest && ev.target.closest('button[data-copy]');
    if (!btn) return;
    var block = btn.closest('.block');
    var text = '';
    if (btn.dataset.copy === 'code') {
      text = block.querySelector('pre').textContent.replace(/\n$/, '');
    } else {
      var table = block.querySelector('table');
      text = btn.dataset.copy === 'md' ? tableToMarkdown(table)
        : btn.dataset.copy === 'text' ? tableToRuledText(table)
        : tableToTsv(table);
    }
    copyText(text).then(function () { flash(btn, 'コピーしました', 'done'); },
                        function () { flash(btn, '失敗しました', 'fail'); });
  });

  /* ======================= ページ内リンク ======================= */

  // #slug → プレビュー内の要素。見出しの自動 id（接頭辞つき）→ 見出し文そのままの指定 → 本文中の id / name 属性 の順に探す
  function findAnchor(hash) {
    var name = hash.slice(1);
    try { name = decodeURIComponent(name); } catch (e) { /* 不正な %xx はそのまま */ }
    var body = els.preview;
    var byId = function (id) {
      var el = document.getElementById(id);
      return el && body.contains(el) ? el : null;
    };
    var hit = byId(ANCHOR_PREFIX + name) || byId(ANCHOR_PREFIX + Slug.slug(name));
    if (hit) return hit;
    var all = body.querySelectorAll('[id], a[name]');
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === name || all[i].getAttribute('name') === name) return all[i];
    }
    return null;
  }

  // ブラウザの「戻る／進む」でリンク前後の位置へ移動できるよう、履歴にはスクロール位置（数値）だけを積む。
  // URL（#slug）は変えない: 見出し文＝入力内容の一部をブラウザ履歴に残さないため。
  // タブをまたいで戻れるよう、どのタブの位置か（連番）も一緒に積む。
  function scrollPos() { return { mdoTab: activeTab.id, mdoTop: els.preview.scrollTop, mdoWinY: window.scrollY }; }
  function restorePos(s) {
    els.preview.scrollTop = s.mdoTop;
    window.scrollTo(0, s.mdoWinY);
  }

  var hitTimer = 0;
  els.preview.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a.page-link');
    if (!a || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    var target = findAnchor(a.getAttribute('href'));
    if (!target) {
      els.status.textContent = 'リンク先が見つかりません: ' + a.getAttribute('href');
      return;
    }
    history.replaceState(scrollPos(), '');
    target.scrollIntoView({ block: 'start' });
    history.pushState(scrollPos(), '');
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
    var prev = els.preview.querySelector('.anchor-hit');
    if (prev) prev.classList.remove('anchor-hit');
    clearTimeout(hitTimer);
    target.classList.add('anchor-hit');
    hitTimer = setTimeout(function () { target.classList.remove('anchor-hit'); }, 1600);
  });

  window.addEventListener('popstate', function (ev) {
    var s = ev.state;
    if (!s || typeof s.mdoTop !== 'number') return;
    var tab = tabById(s.mdoTab);
    if (!tab) return; // そのタブは閉じられている
    activateTab(tab);
    restorePos(s);
  });

  function flash(btn, msg, cls) {
    clearTimeout(btn._t);
    btn.textContent = msg;
    btn.classList.add(cls);
    btn._t = setTimeout(function () {
      btn.textContent = btn.dataset.label;
      btn.classList.remove('done', 'fail');
    }, 1500);
  }

  /* ======================= タブ ======================= */

  // 1 タブ = 1 文書。内容はこの配列（メモリ）にしか置かない。リロード・閉じると全て消える。
  //   name: ファイルから開いたときのファイル名（無ければ本文から名前を作る）
  //   title: タブに出す名前のキャッシュ（null なら作り直す）
  var tabs = [];
  var activeTab = null;
  var tabSeq = 0;

  function createTab() {
    var tab = { id: ++tabSeq, name: '', text: '', scrollTop: 0, title: null };
    tabs.push(tab);
    return tab;
  }

  function tabById(id) {
    for (var i = 0; i < tabs.length; i++) if (tabs[i].id === Number(id)) return tabs[i];
    return null;
  }

  // タブ名は画面共有でも見える場所なので、Mask 中は本文と同じルールで置換してから作る
  // （置換後に切り詰めるので、語句が途中で切れて一部だけ残ることもない）
  function tabTitle(tab) {
    if (tab.title === null) {
      var masked = state.mode === 'mask';
      var m = function (s) { return masked ? Mask.apply(s, state.rules).text : s; };
      tab.title = tab.name ? m(tab.name) : TabTitle.fromText(m(tab.text));
    }
    return tab.title || (tab.text.trim() ? '無題' : '新しいタブ');
  }
  function resetTabTitles() { tabs.forEach(function (tab) { tab.title = null; }); }

  function renderTabs() {
    var hadFocus = els.tabList.contains(document.activeElement);
    var nodes = tabs.map(function (tab) {
      var on = tab === activeTab;
      var title = tabTitle(tab);
      var wrap = document.createElement('div');
      wrap.className = on ? 'tab is-active' : 'tab';
      wrap.setAttribute('role', 'presentation');
      wrap.dataset.tab = tab.id;

      var label = document.createElement('button');
      label.type = 'button';
      label.className = 'tab-label';
      label.setAttribute('role', 'tab');
      label.setAttribute('aria-selected', String(on));
      label.setAttribute('aria-controls', 'preview');
      label.tabIndex = on ? 0 : -1; // 矢印キーで移動する（Tab キーで止まるのは表示中のタブだけ）
      label.textContent = title;
      label.title = title;

      var close = document.createElement('button');
      close.type = 'button';
      close.className = 'tab-close';
      close.tabIndex = on ? 0 : -1;
      close.textContent = '×';
      close.title = '閉じる';
      close.setAttribute('aria-label', '「' + title + '」を閉じる');

      wrap.appendChild(label);
      wrap.appendChild(close);
      return wrap;
    });
    els.tabList.replaceChildren.apply(els.tabList, nodes);
    // 作り直しでフォーカスが外れるので、タブ列を操作していた場合は表示中のタブへ戻す
    if (hadFocus) els.tabList.querySelector('.is-active .tab-label').focus();
  }

  // 表示中のタブの「いま」を控える（貼り付け欄の未反映の入力と、スクロール位置）
  function saveActive() {
    if (activeTab.text !== els.src.value) { activeTab.text = els.src.value; activeTab.title = null; }
    activeTab.scrollTop = els.preview.scrollTop;
  }

  function showTab(tab) {
    activeTab = tab;
    els.src.value = tab.text;
    render();
    els.preview.scrollTop = tab.scrollTop;
    els.tabList.querySelector('.is-active').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function activateTab(tab) {
    if (tab === activeTab) return;
    saveActive();
    showTab(tab);
  }

  // 最後の 1 枚を閉じたら、空のタブを 1 枚残す
  function closeTab(tab) {
    var i = tabs.indexOf(tab);
    if (i < 0) return;
    tabs.splice(i, 1);
    if (!tabs.length) createTab();
    if (tab === activeTab) showTab(tabs[Math.min(i, tabs.length - 1)]);
    else renderTabs();
  }

  // 読み込んだ内容を開く。表示中のタブが空ならそこへ、内容があれば新しいタブへ（前の表示を消さない）
  function openText(text, name) {
    saveActive();
    var tab = activeTab.text.trim() ? createTab() : activeTab;
    tab.name = name || '';
    tab.text = text;
    tab.title = null;
    tab.scrollTop = 0;
    showTab(tab);
  }

  function tabOfEvent(ev) {
    var wrap = ev.target.closest && ev.target.closest('.tab');
    return wrap ? tabById(wrap.dataset.tab) : null;
  }

  els.tabList.addEventListener('click', function (ev) {
    var tab = tabOfEvent(ev);
    if (!tab) return;
    if (ev.target.closest('.tab-close')) closeTab(tab);
    else activateTab(tab);
  });

  // 中クリックで閉じる（ブラウザのタブと同じ）
  els.tabList.addEventListener('mousedown', function (ev) {
    if (ev.button === 1 && tabOfEvent(ev)) ev.preventDefault(); // 自動スクロールを始めさせない
  });
  els.tabList.addEventListener('auxclick', function (ev) {
    var tab = tabOfEvent(ev);
    if (ev.button === 1 && tab) { ev.preventDefault(); closeTab(tab); }
  });

  // ← → / Home / End で切り替え、Delete で閉じる
  els.tabList.addEventListener('keydown', function (ev) {
    var tab = tabOfEvent(ev);
    if (!tab || !ev.target.closest('.tab-label') || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var i = tabs.indexOf(tab);
    var to = ev.key === 'ArrowRight' ? (i + 1) % tabs.length
      : ev.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length
      : ev.key === 'Home' ? 0
      : ev.key === 'End' ? tabs.length - 1
      : -1;
    if (to >= 0) { ev.preventDefault(); activateTab(tabs[to]); }
    else if (ev.key === 'Delete') { ev.preventDefault(); closeTab(tab); }
  });

  els.btnNewTab.addEventListener('click', function () { activateTab(createTab()); });

  /* ======================= 入力 ======================= */

  els.src.addEventListener('input', scheduleRender);

  var MAX_BYTES = 5 * 1024 * 1024;

  // 複数ファイルは 1 ファイル 1 タブで、渡された順に開く
  function loadFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    var ok = files.filter(function (f) { return f.size <= MAX_BYTES; });
    var skipped = files.length - ok.length;
    Promise.all(ok.map(function (f) { return f.text(); })).then(function (texts) {
      texts.forEach(function (text, i) { openText(text, ok[i].name); });
      if (skipped) {
        els.status.textContent = files.length === 1 ? 'ファイルが大きすぎます（5MBまで）'
          : '大きすぎるファイル ' + skipped + ' 件は読み込みませんでした（5MBまで）';
      }
    }, function () { els.status.textContent = 'ファイルを読み込めませんでした'; });
  }

  els.file.addEventListener('change', function () {
    loadFiles(els.file.files);
    els.file.value = ''; // 選択履歴を残さない
  });

  var dragDepth = 0;
  window.addEventListener('dragenter', function (e) {
    if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) {
      dragDepth++; document.body.classList.add('is-dragging');
    }
  });
  window.addEventListener('dragleave', function () {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) document.body.classList.remove('is-dragging');
  });
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('is-dragging');
    if (e.dataTransfer && e.dataTransfer.files) loadFiles(e.dataTransfer.files);
  });

  // 「クリア」は表示中のタブを空にする（タブ自体は残す。タブごと消すのは ×）
  els.btnClear.addEventListener('click', function () {
    activeTab.name = '';
    activeTab.title = null;
    activeTab.scrollTop = 0;
    els.src.value = '';
    render();
  });

  function setSrcOpen(open) {
    els.src.hidden = !open;
    els.inputPane.classList.toggle('open', open);
    els.btnToggleSrc.setAttribute('aria-expanded', String(open));
    els.btnToggleSrc.textContent = open ? '▲ 貼り付け欄を閉じる' : '▼ 貼り付け欄を開く';
    if (open) els.src.focus();
  }
  els.btnToggleSrc.addEventListener('click', function () { setSrcOpen(els.src.hidden); });

  // 「クリップボードから貼り付け」: 読み取り許可が得られない環境では、貼り付け欄を開いて手動貼り付けに誘導する
  els.btnPaste.addEventListener('click', function () {
    var p = navigator.clipboard && navigator.clipboard.readText ? navigator.clipboard.readText() : Promise.reject();
    p.then(function (t) {
      if (!t) { els.status.textContent = 'クリップボードが空です'; return; }
      openText(t);
    }, function () {
      // 手動貼り付けでも表示中の内容を壊さないよう、内容があれば空のタブを用意してから欄を開く
      if (els.src.value.trim()) activateTab(createTab());
      setSrcOpen(true);
      els.status.textContent = '自動で読み取れませんでした。貼り付け欄に ⌘V / Ctrl+V で貼り付けてください';
    });
  });

  // 入力欄以外にフォーカスがある状態での貼り付け（⌘V / Ctrl+V）をそのまま取り込む
  document.addEventListener('paste', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return;
    var text = e.clipboardData && e.clipboardData.getData('text/plain');
    if (text) { e.preventDefault(); openText(text); }
  });

  /* ======================= モード / テーマ ======================= */

  function setMode(mode) {
    state.mode = mode;
    document.body.dataset.mode = mode;
    els.modeRaw.setAttribute('aria-pressed', String(mode === 'raw'));
    els.modeMask.setAttribute('aria-pressed', String(mode === 'mask'));
    resetTabTitles();
    render();
  }
  els.modeRaw.addEventListener('click', function () { setMode('raw'); });
  els.modeMask.addEventListener('click', function () { setMode('mask'); });

  var THEMES = ['auto', 'light', 'dark'];
  var THEME_LABEL = { auto: '自動', light: 'ライト', dark: 'ダーク' };
  els.btnTheme.addEventListener('click', function () {
    state.theme = THEMES[(THEMES.indexOf(state.theme) + 1) % THEMES.length];
    if (state.theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', state.theme);
    els.btnTheme.textContent = THEME_LABEL[state.theme];
  });

  /* ======================= マスク設定 ======================= */

  function info(msg, kind) {
    els.rulesInfo.textContent = msg;
    els.rulesInfo.className = 'dlg-info' + (kind ? ' ' + kind : '');
  }

  function reparseRules() {
    var p = Mask.parseRules(els.rulesSrc.value);
    state.rules = p.rules;
    state.ruleErrors = p.errors;
    els.rulesCount.textContent = String(p.rules.length);
    if (p.errors.length) {
      info('有効 ' + p.rules.length + ' 件 / 解釈できない行: ' + p.errors.map(function (e) { return e.line; }).join(', ') + ' 行目', 'err');
    } else {
      info('有効 ' + p.rules.length + ' 件');
    }
    if (state.mode === 'mask') { resetTabTitles(); scheduleRender(); }
  }

  els.rulesSrc.addEventListener('input', reparseRules);
  els.btnRules.addEventListener('click', function () {
    if (typeof els.dialog.showModal === 'function') els.dialog.showModal();
    else els.dialog.setAttribute('open', '');
    els.rulesSrc.focus();
  });
  els.dialog.addEventListener('close', function () { els.pass.value = ''; });

  els.rulesClear.addEventListener('click', function () {
    els.rulesSrc.value = '';
    reparseRules();
  });

  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  els.saveEnc.addEventListener('click', function () {
    var pass = els.pass.value;
    if (!els.rulesSrc.value.trim()) { info('保存する定義がありません', 'err'); return; }
    if (pass.length < 8) { info('パスフレーズは8文字以上にしてください', 'err'); return; }
    Vault.encrypt(els.rulesSrc.value, pass).then(function (json) {
      download('markdown-overview-rules.enc.json', json, 'application/json');
      info('暗号化して保存しました（パスフレーズは忘れると復元できません）', 'ok');
    }, function (e) { info(e.message, 'err'); });
  });

  els.savePlain.addEventListener('click', function () {
    if (!els.rulesSrc.value.trim()) { info('保存する定義がありません', 'err'); return; }
    download('markdown-overview-rules.txt', els.rulesSrc.value, 'text/plain');
    info('平文で保存しました。取り扱いにご注意ください', 'ok');
  });

  els.rulesFile.addEventListener('change', function () {
    var f = els.rulesFile.files[0];
    els.rulesFile.value = '';
    if (!f) return;
    if (f.size > 1024 * 1024) { info('ファイルが大きすぎます', 'err'); return; }
    f.text().then(function (text) {
      if (Vault.isEncrypted(text)) {
        if (!els.pass.value) { info('暗号化ファイルです。パスフレーズを入力してから、もう一度選択してください', 'err'); return; }
        return Vault.decrypt(text, els.pass.value).then(function (plain) {
          els.rulesSrc.value = plain;
          reparseRules();
          info('復号して読み込みました（有効 ' + state.rules.length + ' 件）', 'ok');
        });
      }
      els.rulesSrc.value = text;
      reparseRules();
    }).catch(function (e) { info(e.message || '読み込みに失敗しました', 'err'); });
  });

  /* ======================= 初期化 ======================= */

  // ブラウザのフォーム復元で入力が残ることがあるため、起動時に必ず空にする
  els.src.value = '';
  els.rulesSrc.value = '';
  activeTab = createTab();
  renderTabs();
  reparseRules();
  document.body.dataset.mode = 'raw';
})();
