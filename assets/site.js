/* Korea Kitchen Table — header search, Ingredients filters, kitchen zone switcher, in-app router.
   1) Header search: reads assets/search-index.json (one flat list of ingredients, recipes, tools,
      comparisons and guides) and drops instant results under the box. When the site is opened
      without a web server (the Pickle mini-app, or a folder opened from disk) it falls back to
      the same JSON inlined in index.html as <script id="kkt-search-index" type="application/json">.
      Swap that one JSON for an API feed and the box keeps working.
   2) Ingredients listing: storage tabs + category chips filter the cards by data-storage/data-cat,
      with a "Show more" pager (data-page-size). Without JS every card simply stays visible.
   3) Home hero: three zone buttons (1 Kitchen · 2 Ingredients · 3 Fridge) swap the photo and show
      a short caption panel below the hero.
   4) On the static multi-page site every link is a real page load. When the folder is opened
      without a web server of its own (for example inside the Pickle mini-app, which serves one
      page and blocks network requests), the bundled <template data-route="..."> copy of each page
      is rendered on click and the address hash records the route (e.g. #/en/ingredients/@doenjang).
*/
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- 0. paths for the search index ---------------- */
  var scriptEl = document.currentScript;
  if (!scriptEl) {
    var allScripts = document.getElementsByTagName('script');
    scriptEl = allScripts[allScripts.length - 1];
  }
  var scriptSrc = (scriptEl && scriptEl.src) ? scriptEl.src : '';
  var indexUrl = scriptSrc ? scriptSrc.replace(/site\.js(\?.*)?$/, 'search-index.json') : 'assets/search-index.json';
  var rootBase = indexUrl.replace(/assets\/search-index\.json(\?.*)?$/, '');

  /* ---------------- 1. Kitchen zone switcher ---------------- */
  function initKitchen(root) {
    var hero = (root || document).querySelector('#kitchen');
    if (!hero) return;
    var img = hero.querySelector('#kitchen-img');
    var tag = hero.querySelector('#hero-zone-tag');
    var buttons = Array.prototype.slice.call(hero.querySelectorAll('.zone-btn[data-zone]'));
    var panels = Array.prototype.slice.call(hero.querySelectorAll('.zone-cap'));
    if (!img || !buttons.length) return;

    var baseSrc = img.getAttribute('data-base-src') || 'assets/master_kitchen.jpg';
    var baseAlt = img.getAttribute('data-base-alt') || img.getAttribute('alt') || '';
    var baseTag = buttons[0].getAttribute('data-tag') || '';
    var current = '';
    var fadeTimer = null;

    function swapImage(src, alt) {
      if (img.getAttribute('src') === src) { img.setAttribute('alt', alt); return; }
      if (reduce) { img.setAttribute('src', src); img.setAttribute('alt', alt); return; }
      window.clearTimeout(fadeTimer);
      img.classList.add('is-fading');
      fadeTimer = window.setTimeout(function () {
        img.setAttribute('src', src);
        img.setAttribute('alt', alt);
        var done = function () { img.classList.remove('is-fading'); };
        if (img.complete) { done(); } else {
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        }
      }, 180);
    }

    function render(zone) {
      current = zone;
      buttons.forEach(function (b) {
        b.setAttribute('aria-pressed', zone === b.getAttribute('data-zone') ? 'true' : 'false');
      });
      panels.forEach(function (c) {
        if (c.getAttribute('data-zone') === (zone || 'full')) c.removeAttribute('hidden');
        else c.setAttribute('hidden', '');
      });
      if (!zone) {
        hero.classList.remove('has-zone');
        swapImage(baseSrc, baseAlt);
        if (tag) tag.textContent = baseTag;
        return;
      }
      var btn = buttons.filter(function (b) { return b.getAttribute('data-zone') === zone; })[0];
      if (!btn) return;
      hero.classList.add('has-zone');
      swapImage(btn.getAttribute('data-img'), btn.getAttribute('data-alt'));
      if (tag) tag.textContent = btn.getAttribute('data-tag') || '';
      var active = hero.querySelector('.zone-cap:not([hidden])');
      if (active && window.innerWidth <= 780 && window.requestAnimationFrame) {
        window.requestAnimationFrame(function () {
          var r = active.getBoundingClientRect();
          if (r.bottom > window.innerHeight - 8 || r.top < 0) {
            active.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
          }
        });
      }
    }

    buttons.forEach(function (b) {
      b.addEventListener('click', function () {
        var zone = b.getAttribute('data-zone');
        if (zone === current) { render(''); return; }
        render(zone);
      });
    });

    window.addEventListener('load', function () {
      if (reduce) return;
      buttons.forEach(function (b) {
        var s = b.getAttribute('data-img');
        if (s) { var pre = new Image(); pre.src = s; }
      });
    });
  }

  initKitchen(document);

  /* ---------------- 2. Header site search ---------------- */
  var searchItems = null;
  var searchPromise = null;

  function inlineSearchItems() {
    var el = document.getElementById('kkt-search-index');
    if (!el) return null;
    try {
      var d = JSON.parse(el.textContent);
      return (d && d.items) ? d.items : [];
    } catch (e) { return null; }
  }

  function loadSearchIndex() {
    if (searchItems) return Promise.resolve(searchItems);
    if (searchPromise) return searchPromise;
    var inline = inlineSearchItems();
    // Mini-app / opened from disk: use the inlined JSON straight away (fetch is blocked there).
    if (inline && (routerOn || window.location.protocol === 'file:')) {
      searchItems = inline;
      return Promise.resolve(searchItems);
    }
    searchPromise = Promise.resolve().then(function () {
      return fetch(indexUrl, { cache: 'no-store' });
    }).then(function (r) {
      if (!r.ok) throw new Error('search index ' + r.status);
      return r.json();
    }).then(function (d) {
      searchItems = (d && d.items) ? d.items : [];
      return searchItems;
    }).catch(function () {
      searchItems = inline || [];
      return searchItems;
    });
    return searchPromise;
  }

  function initSearch(root) {
    var wrap = (root || document).querySelector('[data-search]');
    if (!wrap || wrap.getAttribute('data-bound')) return;
    wrap.setAttribute('data-bound', '1');
    var input = wrap.querySelector('[data-search-input]');
    var panel = wrap.querySelector('[data-search-panel]');
    var statusEl = wrap.querySelector('[data-search-status]');
    var list = wrap.querySelector('[data-search-results]');
    if (!input || !panel || !list) return;
    var timer = null;

    function labels() {
      var en = (document.documentElement.lang || 'en').indexOf('en') === 0;
      return en
        ? { kinds: { ingredient: 'Ingredient', recipe: 'Recipe', tool: 'Kitchen tool', compare: 'Compare', guide: 'Guide' }, n: ' results', none: 'No results for ' }
        : { kinds: { ingredient: '식재료', recipe: '레시피', tool: '주방도구', compare: '비교', guide: '가이드' }, n: '개 결과', none: '검색 결과가 없어요: ' };
    }

    function norm(s) { return (s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

    function close() {
      panel.hidden = true;
      input.setAttribute('aria-expanded', 'false');
    }

    function run() {
      var raw = input.value;
      var q = norm(raw);
      if (!q) { close(); list.innerHTML = ''; return; }
      var lang = (document.documentElement.lang || 'en').indexOf('en') === 0 ? 'en' : 'ko';
      var L = labels();
      loadSearchIndex().then(function (items) {
        if (norm(input.value) !== q) return;
        var toks = q.split(' ').filter(Boolean);
        var hits = [];
        items.forEach(function (it) {
          if (it.lang !== lang) return;
          var hay = norm(it.title + ' ' + it.alt + ' ' + it.desc + ' ' + it.kw);
          for (var i = 0; i < toks.length; i++) { if (hay.indexOf(toks[i]) < 0) return; }
          var t = norm(it.title + ' ' + it.alt);
          var score = t.indexOf(q) === 0 ? 0 : (t.indexOf(q) >= 0 ? 1 : (norm(it.kw).indexOf(q) >= 0 ? 2 : 3));
          hits.push({ it: it, s: score });
        });
        hits.sort(function (a, b) { return a.s - b.s; });
        var shown = hits.slice(0, 8);
        statusEl.textContent = hits.length ? (hits.length + L.n) : (L.none + '“' + raw.trim() + '”');
        list.innerHTML = '';
        shown.forEach(function (h) {
          var it = h.it;
          var a = document.createElement('a');
          a.className = 'search-result';
          a.setAttribute('role', 'option');
          a.href = routerOn ? ('#' + it.route) : (rootBase + it.path);
          var k = document.createElement('span'); k.className = 'sr-kind'; k.textContent = L.kinds[it.kind] || it.kind;
          var t = document.createElement('span'); t.className = 'sr-title';
          t.textContent = it.title + (it.alt && it.alt !== it.title ? ' · ' + it.alt : '');
          var d = document.createElement('span'); d.className = 'sr-desc'; d.textContent = it.desc || '';
          a.appendChild(k); a.appendChild(t); a.appendChild(d);
          list.appendChild(a);
        });
        panel.hidden = false;
        input.setAttribute('aria-expanded', 'true');
      });
    }

    input.addEventListener('input', function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(run, 110);
    });
    input.addEventListener('focus', function () {
      loadSearchIndex();
      if (input.value.trim()) run();
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { close(); input.value = ''; return; }
      if (e.key === 'Enter') {
        var first = list.querySelector('a.search-result');
        if (first) { e.preventDefault(); first.click(); }
      }
      if (e.key === 'ArrowDown') {
        var f = list.querySelector('a.search-result');
        if (f) { e.preventDefault(); f.focus(); }
      }
    });
    list.addEventListener('keydown', function (e) {
      var items = Array.prototype.slice.call(list.querySelectorAll('a.search-result'));
      var idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); if (items[idx + 1]) items[idx + 1].focus(); else input.focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); if (idx > 0) items[idx - 1].focus(); else input.focus(); }
      if (e.key === 'Escape') { close(); input.focus(); }
    });
    document.addEventListener('click', function (e) {
      if (!wrap.contains(e.target)) close();
    });
  }

  initSearch(document);

  /* ---------------- 2b. Ingredients listing filter + show-more ---------------- */
  function initIngFilter(root) {
    var box = (root || document).querySelector('[data-ing-filter]');
    if (!box || box.getAttribute('data-bound')) return;
    box.setAttribute('data-bound', '1');
    var grid = (root || document).querySelector('[data-ing-grid]');
    if (!grid) return;
    var cards = Array.prototype.slice.call(grid.querySelectorAll('[data-storage]'));
    var pageSize = parseInt(grid.getAttribute('data-page-size') || '12', 10) || 12;
    var moreWrap = (root || document).querySelector('[data-ing-more]');
    var moreBtn = moreWrap ? moreWrap.querySelector('[data-ing-more-btn]') : null;
    var countEl = box.querySelector('[data-filter-count]');
    var emptyEl = (root || document).querySelector('[data-ing-empty]');
    var tpl = box.getAttribute('data-count-tpl') || '{shown}/{total}';
    var moreFmt = box.getAttribute('data-more-fmt') || '{n} more';
    var state = { storage: 'all', cat: 'all', shown: pageSize };

    function matches(c) {
      return (state.storage === 'all' || c.getAttribute('data-storage') === state.storage) &&
             (state.cat === 'all' || c.getAttribute('data-cat') === state.cat);
    }
    function apply() {
      var matched = 0, visible = 0;
      cards.forEach(function (c) {
        if (!matches(c)) { c.hidden = true; return; }
        matched++;
        if (visible < state.shown) { visible++; c.hidden = false; } else { c.hidden = true; }
      });
      if (countEl) countEl.textContent = tpl.replace('{shown}', visible).replace('{total}', cards.length);
      if (emptyEl) emptyEl.hidden = matched !== 0;
      if (moreWrap) moreWrap.hidden = matched <= visible;
      if (moreBtn) moreBtn.textContent = moreFmt.replace('{n}', matched - visible);
    }
    function setGroup(attr, key, btn) {
      Array.prototype.forEach.call(box.querySelectorAll('button[' + attr + ']'), function (x) {
        var on = x === btn;
        x.classList.toggle('is-active', on);
        x.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      state[key] = btn.getAttribute(attr);
      state.shown = pageSize;
      apply();
    }
    box.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      if (b.hasAttribute('data-storage-filter')) setGroup('data-storage-filter', 'storage', b);
      else if (b.hasAttribute('data-cat-filter')) setGroup('data-cat-filter', 'cat', b);
    });
    if (moreBtn) moreBtn.addEventListener('click', function () { state.shown += pageSize; apply(); });
    apply();
  }

  initIngFilter(document);

  /* ---------------- 3. In-app router (only when sibling pages cannot be fetched) ---------------- */
  var templates = {};
  var pathMap = {};
  Array.prototype.forEach.call(document.querySelectorAll('template[data-route]'), function (t) {
    var r = t.getAttribute('data-route');
    templates[r] = t;
    var p = t.getAttribute('data-path');
    if (p) pathMap[p] = r;
  });
  if (!Object.keys(templates).length) return;

  var routerOn = false;
  var view = null;

  function parseHash() {
    var h = window.location.hash || '';
    if (h.indexOf('#/') !== 0) return null;
    var body = h.slice(1).split('@');
    return { route: body[0], anchor: body[1] || '' };
  }

  function scrollToAnchor(anchor) {
    var el = null;
    try { el = view.querySelector('#' + window.CSS.escape(anchor)); } catch (e) { el = document.getElementById(anchor); }
    if (el) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  function applyRoute(route, anchor) {
    var tpl = templates[route] || templates['/'];
    view.innerHTML = tpl.innerHTML;
    var lang = tpl.getAttribute('data-lang') || 'en';
    document.documentElement.lang = lang;
    if (tpl.getAttribute('data-title')) document.title = tpl.getAttribute('data-title');
    var md = document.querySelector('meta[name="description"]');
    if (md && tpl.getAttribute('data-desc')) md.setAttribute('content', tpl.getAttribute('data-desc'));
    initKitchen(view);
    initSearch(view);
    initIngFilter(view);
    if (anchor) {
      window.setTimeout(function () { scrollToAnchor(anchor); }, 60);
      return;
    }
    window.scrollTo(0, 0);
  }

  function renderFromHash() {
    if (!routerOn) return;
    var p = parseHash();
    if (!p) return;
    applyRoute(p.route, p.anchor);
  }

  function resolveRelative(href) {
    try {
      var base = window.location.href.split('#')[0].split('?')[0];
      var u = new URL(href, base);
      var dir = base.substring(0, base.lastIndexOf('/') + 1);
      if (u.href.indexOf(dir) !== 0) return null;
      var relPath = u.href.slice(dir.length).split('#')[0].split('?')[0];
      var route = pathMap[relPath];
      if (!route) return null;
      return { route: route, anchor: u.hash ? decodeURIComponent(u.hash.slice(1)) : '' };
    } catch (e) { return null; }
  }

  function go(href) {
    if (window.location.hash === href) renderFromHash();
    else window.location.hash = href;
  }

  function enableRouter() {
    if (routerOn) return;
    routerOn = true;
    view = document.createElement('div');
    view.id = 'router-view';
    Array.prototype.slice.call(document.body.children).forEach(function (el) {
      if (el.tagName === 'SCRIPT' || el.tagName === 'TEMPLATE') return;
      view.appendChild(el);
    });
    document.body.insertBefore(view, document.body.firstChild);

    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || a.getAttribute('target') === '_blank') return;
      var href = a.getAttribute('href') || '';
      if (href.indexOf('#/') === 0) { e.preventDefault(); go(href); return; }
      if (href.charAt(0) === '#' || /^(https?:|mailto:|tel:|data:)/i.test(href)) return;
      var rel = resolveRelative(href);
      if (rel) {
        e.preventDefault();
        go('#' + rel.route + (rel.anchor ? '@' + rel.anchor : ''));
      }
    });
    window.addEventListener('hashchange', renderFromHash);

    var p = parseHash();
    applyRoute(p ? p.route : '/', p ? p.anchor : '');
  }

  function probe() {
    var settled = false;
    function enable() { if (settled) return; settled = true; enableRouter(); }
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') { enable(); return; }
    var timer = window.setTimeout(enable, 1500);
    try {
      fetch('en/ingredients/index.html', { method: 'HEAD', cache: 'no-store' })
        .then(function (r) { window.clearTimeout(timer); if (!r.ok) enable(); else settled = true; })
        .catch(function () { window.clearTimeout(timer); enable(); });
    } catch (e) { window.clearTimeout(timer); enable(); }
  }
  probe();
})();
