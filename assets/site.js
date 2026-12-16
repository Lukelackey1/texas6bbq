/* Texas 6 BBQ site script.
   The page ships with complete built-in content, so it is readable instantly and still works if the
   database is unreachable. When the database answers, its text, prices, photos and Facebook posts
   replace the built-in versions. */
(function () {
  'use strict';
  var CFG = window.T6_CONFIG || {};
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };

  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  // Admin text supports **bold** and line breaks, nothing else.
  var rich = function (s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>'); };
  var money = function (n) {
    n = Number(n);
    return '$' + (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  };
  var has = function (v) { return v !== null && v !== undefined && v !== ''; };

  var state = {
    phone: '(979) 627-3285',
    menu: [
      { category: 'meat', name: 'Whole Brisket', whole_price: 200, whole_note: '12–16 lb' },
      { category: 'meat', name: 'Whole Turkey', whole_price: 75, whole_note: '16–20 lb bird' },
      { category: 'meat', name: 'Pork Tenderloin', whole_price: 80, whole_note: '7–9 lb' },
      { category: 'meat', name: 'Turkey Breast', whole_price: 60, whole_note: '3 lb' },
      { category: 'side', name: 'Mac-n-Cheese', whole_price: 36, whole_note: 'half pan' }
    ]  };
  var digits = function () { return state.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); };

  /* ---------- Views: home and #estimate ---------- */
  var home = $('home'), est = $('estimateView');
  function route() {
    var isEst = location.hash === '#estimate';
    home.hidden = isEst; est.hidden = !isEst;
    if (isEst) window.scrollTo(0, 0);
    else if (location.hash) { var t = $(location.hash.slice(1)); if (t) setTimeout(function () { t.scrollIntoView(); }, 0); }
    if (!isEst && reel.place) reel.place();
  }
  addEventListener('hashchange', route);

  /* ---------- Photo reel (same mechanics as lukelackey.com) ---------- */
  var reel = { place: null, abort: null, timer: null };
  function initReel(start, opts) {
    opts = opts || {};
    var el = $('reel'), track = $('reelTrack');
    if (reel.abort) reel.abort.abort();
    if (reel.timer) clearInterval(reel.timer);
    var ac = new AbortController(); reel.abort = ac;
    var on = function (t, ev, fn, o) { t.addEventListener(ev, fn, Object.assign({ signal: ac.signal }, o || {})); };

    var slides = [].slice.call(track.querySelectorAll('.reel-item:not([data-copy])'));
    var count = slides.length;
    var dotsWrap = el.querySelector('.reel-dots');
    dotsWrap.innerHTML = '';
    if (!count) return;
    var pos = count + Math.max(0, Math.min(count - 1, start || 0));
    var dots = slides.map(function (s, i) {
      var b = document.createElement('button'); b.className = 'reel-dot'; b.type = 'button';
      var cap = s.querySelector('figcaption');
      b.setAttribute('aria-label', 'Photo ' + (i + 1) + (cap ? ': ' + cap.textContent : ''));
      on(b, 'click', function () { jumpToIndex(i); });
      dotsWrap.appendChild(b); return b;
    });
    var copy = function (s) {
      var c = s.cloneNode(true); c.setAttribute('aria-hidden', 'true');
      var im = c.querySelector('img'); if (im) { im.alt = ''; im.loading = 'eager'; }
      var v = c.querySelector('video'); if (v) v.removeAttribute('aria-label');
      c.setAttribute('data-copy', ''); c.classList.remove('is-current', 'is-prev', 'is-next'); return c;
    };
    var frames = [];
    slides.forEach(function (s) { frames.push(copy(s)); });
    slides.forEach(function (s) { frames.push(s); });
    slides.forEach(function (s) { frames.push(copy(s)); });
    track.innerHTML = ''; frames.forEach(function (f) { track.appendChild(f); });

    var centreFor = function (i) { var f = frames[i], vp = track.parentNode; return vp.clientWidth / 2 - (f.offsetLeft - frames[0].offsetLeft + f.offsetWidth / 2); };
    var paint = function () {
      var idx = pos % count;
      frames.forEach(function (f, i) { f.classList.toggle('is-current', i === pos); f.classList.toggle('is-prev', i === pos - 1); f.classList.toggle('is-next', i === pos + 1); });
      dots.forEach(function (d, i) { d.setAttribute('aria-selected', String(i === idx)); });
      $('rcNow').textContent = idx + 1; $('rcAll').textContent = count;
      slides.forEach(function (s, i) { s.setAttribute('aria-hidden', String(i !== idx)); });
      frames.forEach(function (f, i) {
        var v = f.querySelector('video'); if (!v) return;
        if (i === pos && !reduceMotion) { var pl = v.play(); if (pl && pl.catch) pl.catch(function () {}); }
        else if (!v.paused) v.pause();
      });
    };
    var place = function (animate) { track.classList.toggle('animate', animate === true && !reduceMotion); track.style.transform = 'translateX(' + centreFor(pos) + 'px)'; };
    reel.place = function () { place(false); };
    var show = function (n, a) { pos = n; place(a); paint(); };
    var snap = function () { if (pos >= count && pos < count * 2) return; pos = count + (pos % count); track.classList.add('instant'); place(false); paint(); void track.offsetWidth; track.classList.remove('instant'); };
    on(track, 'transitionend', function (e) { if (e.target === track && e.propertyName === 'transform') snap(); });
    var stop = function () { if (reel.timer) { clearInterval(reel.timer); reel.timer = null; } };
    var start = function () { stop(); if (!reduceMotion && count > 1 && !opts.still) reel.timer = setInterval(function () { show(pos + 1, true); }, 6000); };
    var jump = function (to) { show(to, true); if (reduceMotion) snap(); start(); };
    var jumpToIndex = function (i) { var here = pos % count, step = i - here; if (step > count / 2) step -= count; if (step < -count / 2) step += count; jump(pos + step); };
    on(track, 'click', function (e) { var c = e.target.closest('.reel-item'); if (!c) return; var at = frames.indexOf(c); if (at !== -1 && at !== pos) jump(at); });
    on(el.querySelector('.reel-nav.next'), 'click', function () { jump(pos + 1); });
    on(el.querySelector('.reel-nav.prev'), 'click', function () { jump(pos - 1); });
    on(el, 'mouseenter', stop); on(el, 'mouseleave', start);
    on(el, 'focusin', stop); on(el, 'focusout', start);
    on(document, 'visibilitychange', function () { document.hidden ? stop() : start(); });
    var rt = null; on(window, 'resize', function () { clearTimeout(rt); rt = setTimeout(function () { place(false); }, 120); });
    var tx = null;
    on(el, 'touchstart', function (e) { tx = e.changedTouches[0].clientX; }, { passive: true });
    on(el, 'touchend', function (e) { if (tx === null) return; var dx = e.changedTouches[0].clientX - tx; tx = null; if (Math.abs(dx) > 45) jump(pos + (dx < 0 ? 1 : -1)); }, { passive: true });
    track.querySelectorAll('img').forEach(function (img) { if (!img.complete) on(img, 'load', function () { place(false); }); });
    track.querySelectorAll('video').forEach(function (v) { on(v, 'loadedmetadata', function () { place(false); }); });
    on(window, 'load', function () { slides.forEach(function (s) { var im = s.querySelector('img'); if (im) im.loading = 'eager'; }); place(false); });
    show(pos, false); start();
  }

  function slideHTML(m, i) {
    var w = m.width || 1200, h = m.height || 900;
    var lazy = i > 1 ? ' loading="lazy"' : '';
    var cap = m.caption ? '<figcaption class="reel-cap">' + esc(m.caption) + '</figcaption>' : '';
    if (m.kind === 'video') {
      var tall = h > w ? ' tall' : '';
      return '<figure class="reel-item" data-id="' + esc(m.id || '') + '"><video class="' + tall + '" src="' + esc(m.url) + '"' + (m.poster_url ? ' poster="' + esc(m.poster_url) + '"' : '') +
        ' width="' + w + '" height="' + h + '" style="aspect-ratio:' + w + '/' + h + '" muted loop playsinline preload="metadata" aria-label="' + esc(m.alt || m.caption) + '"></video>' + cap + '</figure>';
    }
    return '<figure class="reel-item" data-id="' + esc(m.id || '') + '"><img src="' + esc(m.url) + '" width="' + w + '" height="' + h + '" alt="' + esc(m.alt || m.caption) + '"' + lazy + '>' + cap + '</figure>';
  }

  /* ---------- Menu tables ---------- */
  function renderMenu() {
    var meats = state.menu.filter(function (m) { return m.category === 'meat'; });
    var sides = state.menu.filter(function (m) { return m.category === 'side'; });
    var specials = state.menu.filter(function (m) { return m.category === 'special'; });
    $('specialCard').hidden = !specials.length;
    $('special').classList.toggle('solo', !specials.length);
    // With no half or per-lb prices, the meats table drops its third column.
    var twoCol = !meats.some(function (m) { return has(m.half_price) || has(m.lb_price); });
    $('meatsBody').closest('table').classList.toggle('two-col', twoCol);
    $('thWhole').textContent = twoCol ? 'Price' : 'Whole';
    $('specialBody').innerHTML = specials.map(function (m) {
      return '<tr><td>' + esc(m.name) + (m.whole_note ? '<small>' + esc(m.whole_note) + '</small>' : '') + '</td><td class="p r">' + (has(m.whole_price) ? money(m.whole_price) : '—') + '</td></tr>';
    }).join('');
    $('meatsBody').innerHTML = meats.map(function (m) {
      var whole = has(m.whole_price) ? money(m.whole_price) + (m.whole_note ? '<small>' + esc(m.whole_note) + '</small>' : '') : '—';
      var second = '—';
      if (has(m.half_price)) {
        var note = m.half_note || (has(m.lb_price) ? 'half, or ' + money(m.lb_price) + '/lb' : 'half');
        second = money(m.half_price) + '<small>' + esc(note) + '</small>';
      } else if (has(m.lb_price)) {
        second = money(m.lb_price) + '<small>per lb</small>';
      }
      return '<tr><td>' + esc(m.name) + '</td><td class="p">' + whole + '</td><td class="p">' + second + '</td></tr>';
    }).join('');
    // Steps with nothing in them disappear; the rest renumber.
    $('stepMeats').hidden = !meats.length; $('stepSides').hidden = !sides.length;
    var vis = [].slice.call(document.querySelectorAll('.steps .stepblk')).filter(function (b) { return !b.hidden; });
    vis.forEach(function (b, i) { b.querySelector('.stepno').textContent = i + 1; });
    document.querySelector('.steps').classList.toggle('solo', vis.length < 2);
    $('sidesBody').innerHTML = sides.map(function (m) {
      return '<tr><td>' + esc(m.name) + (m.whole_note ? '<small>' + esc(m.whole_note) + '</small>' : '') + '</td><td class="p r">' + (has(m.whole_price) ? money(m.whole_price) : '—') + '</td></tr>';
    }).join('');
  }

  /* ---------- Estimate ---------- */
  var q = {};
  function estimateItems() {
    var meats = [], sides = [], specials = [];
    state.menu.forEach(function (m) {
      if (m.category === 'special') { if (has(m.whole_price)) specials.push([m.name, m.whole_note || '', Number(m.whole_price)]); return; }
      if (m.category === 'side') { if (has(m.whole_price)) sides.push([m.name, m.whole_note || '', Number(m.whole_price)]); return; }
      if (has(m.whole_price)) meats.push([m.name + (has(m.half_price) || has(m.lb_price) ? ', whole' : ''), m.whole_note || '', Number(m.whole_price)]);
      if (has(m.half_price)) meats.push([m.name + ', half', m.half_note || '', Number(m.half_price)]);
      if (has(m.lb_price)) meats.push([m.name, 'per lb', Number(m.lb_price)]);
    });
    return [['Holiday special', specials], ['Meats', meats], ['Sides · half-size foil pans', sides]];
  }
  function renderEstimate() {
    var html = ''; var prev = q; q = {};
    estimateItems().forEach(function (g) {
      if (!g[1].length) return;
      html += '<div class="egrp">' + esc(g[0]) + '</div>';
      g[1].forEach(function (it) {
        var id = (it[0] + it[1]).replace(/\W+/g, '').toLowerCase();
        var n = prev[id] ? prev[id].n : 0;
        q[id] = { it: it, n: n };
        html += '<div class="erow' + (n ? ' on' : '') + '" id="r_' + id + '"><div><span class="nm">' + esc(it[0]) + '</span><span class="pr">' + money(it[2]) + (it[1] ? ' · ' + esc(it[1]) : '') +
          '</span></div><div class="step"><button type="button" data-d="-1" data-k="' + id + '" aria-label="Remove one ' + esc(it[0]) + '">−</button><output id="q_' + id + '">' + n +
          '</output><button type="button" data-d="1" data-k="' + id + '" aria-label="Add one ' + esc(it[0]) + '">+</button></div></div>';
      });
    });
    $('elist').innerHTML = html;
    buildEstimate();
  }
  function buildEstimate() {
    var t = 0, L = [];
    Object.keys(q).forEach(function (k) { var o = q[k]; if (!o.n) return; var sub = o.n * o.it[2]; t += sub; L.push(o.n + ' × ' + o.it[0] + (o.it[1] ? ' (' + o.it[1] + ')' : '') + ' — ' + money(sub)); });
    $('eTotal').textContent = money(t);
    var n = $('eName').value.trim(), d = $('eDate').value ? new Date($('eDate').value + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '';
    var s = 'Hi Casey! ' + (n ? 'This is ' + n + '. ' : '') + 'Here’s what I’d like from Texas 6 BBQ' + (d ? ' for ' + d : '') + ':\n' + (L.length ? L.join('\n') : '(nothing picked yet)') + '\nEstimate: ' + money(t);
    $('ePreview').textContent = s;
    $('eSms').href = 'sms:+1' + digits() + '?&body=' + encodeURIComponent(s);
    return s;
  }
  $('elist').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-k]'); if (!b) return;
    var o = q[b.dataset.k]; o.n = Math.max(0, Math.min(50, o.n + Number(b.dataset.d)));
    $('q_' + b.dataset.k).textContent = o.n; $('r_' + b.dataset.k).classList.toggle('on', o.n > 0); buildEstimate();
  });
  ['eName', 'eDate'].forEach(function (id) { $(id).addEventListener('input', buildEstimate); });
  $('eCopy').addEventListener('click', function () {
    var s = buildEstimate();
    var ok = function () { $('eToast').textContent = 'Copied. Paste it into a text to Casey at ' + state.phone + '.'; };
    var fb = function () { var r = document.createRange(); r.selectNodeContents($('ePreview')); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); $('eToast').textContent = 'Selected. Use your device’s copy.'; };
    try { navigator.clipboard.writeText(s).then(ok, fb); } catch (e) { fb(); }
  });

  /* ---------- Facebook ---------- */
  function renderPosts(posts) {
    var grid = $('fbPosts'), embed = $('fbEmbed');
    posts = (posts || []).filter(function (p) { return p.message || p.image_url; }).slice(0, 6);
    if (!posts.length) { grid.hidden = true; embed.hidden = false; $('fbMore').hidden = true; return; }
    grid.innerHTML = posts.map(function (p) {
      var date = new Date(p.created_time).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      return '<a class="fb-card" href="' + esc(p.permalink_url || state.fbUrl || '#') + '" target="_blank" rel="noopener">' +
        (p.image_url ? '<img src="' + esc(p.image_url) + '" alt="" loading="lazy">' : '') +
        '<div class="fb-body"><time datetime="' + esc(p.created_time) + '">' + date + '</time>' + (p.message ? '<p>' + esc(p.message) + '</p>' : '') + '</div></a>';
    }).join('');
    grid.hidden = false; embed.hidden = true; $('fbMore').hidden = false;
  }

  /* ---------- Sections added from edit mode ---------- */
  // Each section has a label, heading, story and a layout. Some layouts also carry items
  // ({ photo, title, text }), and any section can hold blocks (text, heading, photo, button, quote,
  // divider) under its layout. Drafts only reach the page in edit mode. With edit=true, empty parts
  // still render so they can be typed into, and .xs-tools / .xs-itools / .xb-tools slots are left for the editor.
  var LAYOUTS = ['split', 'text', 'callout', 'cards', 'gallery', 'quote', 'faq', 'family', 'darksplit', 'special', 'steps', 'strip', 'collage'];
  var SLOTS = ['start', 'menu', 'about', 'owners', 'reviews', 'facebook'];
  var FB_URL = 'https://www.facebook.com/profile.php?id=100092064403815';
  function linkHref(link) {
    if (link === 'call') return 'tel:+1' + digits();
    if (link === 'text') return 'sms:+1' + digits();
    if (link === 'estimate') return '#estimate';
    if (link === 'menu') return '#menu';
    if (link === 'reviews') return '#reviews';
    if (link === 'facebook') return state.fbUrl || FB_URL;
    return /^https?:\/\//i.test(link || '') ? link : '#';
  }
  function img(src, alt, edit) {
    return src ? '<img src="' + esc(src) + '" alt="' + esc(alt || '') + '" loading="lazy">' : (edit ? '<div class="xs-ph">No photo</div>' : '');
  }
  function blocksHTML(x, edit) {
    var bl = Array.isArray(x.blocks) ? x.blocks : [];
    if (!bl.length && !edit) return '';
    return '<div class="wrap xs-bwrap"><div class="xs-blocks">' + bl.map(function (b, k) {
      var t = b.type, h;
      if (t === 'heading') h = '<h3 class="xb-h" data-bf="text">' + esc(b.text) + '</h3>';
      else if (t === 'photo') {
        if (!b.photo && !edit) return '';
        h = '<figure class="xb-photo">' + img(b.photo, b.caption, edit) + (edit || b.caption ? '<figcaption data-bf="caption">' + esc(b.caption) + '</figcaption>' : '') + '</figure>';
      } else if (t === 'button') {
        var ext = /^https?:/i.test(b.link || '');
        h = '<a class="btn red" href="' + esc(linkHref(b.link)) + '"' + (ext || b.link === 'facebook' ? ' target="_blank" rel="noopener"' : '') + '><span data-bf="text">' + esc(b.text) + '</span></a>';
      } else if (t === 'quote') h = '<blockquote class="xb-q"><p data-bf="text">' + esc(b.text) + '</p>' + (edit || b.cite ? '<cite class="label" data-bf="cite">' + esc(b.cite) + '</cite>' : '') + '</blockquote>';
      else if (t === 'divider') h = '<hr class="xb-hr">';
      else { if (!b.text && !edit) return ''; h = '<div class="xb-text" data-bf="text">' + rich(b.text) + '</div>'; }
      return '<div class="xb xb-' + esc(t) + '" data-bi="' + k + '">' + h + (edit ? '<div class="xb-tools"></div>' : '') + '</div>';
    }).join('') + '</div>' + (edit ? '<div class="xb-add"></div>' : '') + '</div>';
  }
  function sectionHTML(x, i, edit) {
    var L = LAYOUTS.indexOf(x.layout) < 0 ? 'split' : x.layout;
    var items = Array.isArray(x.items) ? x.items : [];
    var tools = edit ? '<div class="xs-tools"></div>' : '';
    var itools = edit ? '<div class="xs-itools"></div>' : '';
    var label = edit || x.label ? '<span class="label eyebrow" data-sf="label">' + esc(x.label) + '</span>' : '';
    var body = edit || x.body ? '<div class="xs-body" data-sf="body">' + rich(x.body) + '</div>' : '';
    var copy = label + '<h2 class="h2" data-sf="heading">' + esc(x.heading) + '</h2>' + body;
    var it = function (k) { return items[k] || {}; };
    var cls = 'xsec xs-' + L + (i % 2 ? ' alt' : ''), inner;
    var callBtns = '<div class="btns"><a class="btn red" href="tel:+1' + digits() + '">Call Casey</a><a class="btn line" href="sms:+1' + digits() + '">Text Casey</a></div>';
    if (L === 'split') {
      if (!x.photo_url) cls += ' no-pic';
      inner = '<div class="xs-copy">' + copy + tools + '</div>' + (x.photo_url ? '<figure class="xs-pic">' + img(x.photo_url, x.heading) + '</figure>' : '');
    } else if (L === 'callout') {
      cls += ' on-dark';
      inner = '<div class="xs-copy">' + copy + callBtns + tools + '</div>';
    } else if (L === 'cards') {
      inner = '<div class="xs-copy">' + copy + tools + '</div><div class="xs-grid">' + items.map(function (c, k) {
        return '<article class="xs-card" data-ci="' + k + '">' + img(c.photo, c.title, edit) + '<div class="xs-cbody">' +
          (edit || c.title ? '<h3 data-cf="title">' + esc(c.title) + '</h3>' : '') + (edit || c.text ? '<p data-cf="text">' + rich(c.text) + '</p>' : '') + itools + '</div></article>';
      }).join('') + '</div>';
    } else if (L === 'gallery') {
      inner = '<div class="xs-copy">' + copy + tools + '</div><div class="xs-gal">' + items.map(function (c, k) {
        if (!c.photo && !edit) return '';
        return '<figure class="xs-gi" data-ci="' + k + '">' + img(c.photo, c.title, edit) + (edit || c.title ? '<figcaption data-cf="title">' + esc(c.title) + '</figcaption>' : '') + itools + '</figure>';
      }).join('') + '</div>';
    } else if (L === 'quote') {
      inner = '<div class="xs-copy">' + label + '<blockquote class="xs-q" data-sf="heading">' + esc(x.heading) + '</blockquote>' + body + tools + '</div>';
    } else if (L === 'faq') {
      inner = '<div class="xs-copy">' + copy + tools + '</div><div class="xs-faq">' + items.map(function (c, k) {
        return '<div class="xs-qa" data-ci="' + k + '"><h3 data-cf="title">' + esc(c.title) + '</h3>' + (edit || c.text ? '<p data-cf="text">' + rich(c.text) + '</p>' : '') + itools + '</div>';
      }).join('') + '</div>';
    } else if (L === 'family') {
      // Like "Meet the family": two overlapping photos beside the story.
      var a = it(0), b = it(1);
      var pics = [a, b].map(function (c, k) { return (c.photo || edit) ? '<figure class="' + (k ? 'op-b' : 'op-a') + '" data-ci="' + k + '">' + img(c.photo, x.heading, edit) + itools + '</figure>' : ''; }).join('');
      inner = '<div class="own-pics">' + pics + '</div><div class="own-copy xs-copy">' + copy + tools + '</div>';
    } else if (L === 'darksplit') {
      // Like the dark review + about band: a quote with a photo on one side, the story on the other.
      var q = it(0); cls += ' duo on-dark';
      inner = '<div class="quote" data-ci="0"><div class="stars" aria-hidden="true">★★★★★</div><p data-cf="title">' + esc(q.title) + '</p>' +
        (edit || q.text ? '<cite class="label" data-cf="text">' + esc(q.text) + '</cite>' : '') +
        (q.photo || edit ? '<figure class="pit-pic">' + img(q.photo, x.heading, edit) + '</figure>' : '') + itools + '</div>' +
        '<div class="about xs-copy">' + label + '<h2 class="h2" style="margin-bottom:18px" data-sf="heading">' + esc(x.heading) + '</h2>' + body + tools + '</div>';
    } else if (L === 'special') {
      // Like the holiday special: a dark card with a red top edge, words and buttons, optional photo.
      inner = '<div class="special' + (x.photo_url ? '' : ' solo') + '"><div class="special-copy">' + (edit || x.label ? '<span class="label special-tag" data-sf="label">' + esc(x.label) + '</span>' : '') +
        '<h3 data-sf="heading">' + esc(x.heading) + '</h3>' + (edit || x.body ? '<p data-sf="body">' + rich(x.body) + '</p>' : '') +
        '<div class="btns"><a class="btn red" href="tel:+1' + digits() + '">Call Casey</a><a class="btn line" href="#estimate">Get an estimate</a></div>' + tools + '</div>' +
        (x.photo_url ? '<figure class="xs-pic">' + img(x.photo_url, x.heading) + '</figure>' : '') + '</div>';
    } else if (L === 'steps') {
      // Like "How to order": big outlined numbers beside each step.
      inner = '<div class="xs-copy">' + copy + tools + '</div><div class="steps">' + items.map(function (c, k) {
        return '<div class="stepblk" data-ci="' + k + '"><div class="stepno" aria-hidden="true">' + (k + 1) + '</div><div><h3 data-cf="title">' + esc(c.title) + '</h3>' +
          (edit || c.text ? '<p class="why" data-cf="text">' + rich(c.text) + '</p>' : '') + itools + '</div></div>';
      }).join('') + '</div>';
    } else if (L === 'strip') {
      // Like the red banner under the photos: short phrases in a red band.
      cls += ' strip';
      inner = '<div class="xs-phrases">' + items.map(function (c, k) { return '<span data-ci="' + k + '"><span data-cf="title">' + esc(c.title) + '</span>' + itools + '</span>'; }).join('') + '</div>' + tools;
    } else if (L === 'collage') {
      // Like the Facebook card: words and a button beside a three-photo collage.
      cls += ' fb on-dark';
      inner = '<div class="fb-follow"><div class="fbf-copy xs-copy">' + label + '<h3 data-sf="heading">' + esc(x.heading) + '</h3>' + (edit || x.body ? '<p data-sf="body">' + rich(x.body) + '</p>' : '') + tools + '</div>' +
        '<div class="fbf-pics">' + [0, 1, 2].map(function (k) { var c = it(k); return (c.photo || edit) ? '<figure data-ci="' + k + '">' + img(c.photo, '', edit) + itools + '</figure>' : ''; }).join('') + '</div></div>';
    } else {
      inner = '<div class="xs-copy">' + copy + tools + '</div>';
    }
    return '<section class="' + cls + '" id="s-' + esc(String(x.id).slice(0, 8)) + '" data-sid="' + esc(x.id) + '"><div class="wrap">' + inner + '</div>' + blocksHTML(x, edit) + '</section>';
  }
  // Sections sit in slots after the built-in sections; place says which, sort orders them within it.
  function bySlot(list) {
    var out = {}; SLOTS.forEach(function (s) { out[s] = []; });
    (list || []).forEach(function (x) { (out[SLOTS.indexOf(x.place) < 0 ? 'owners' : x.place]).push(x); });
    SLOTS.forEach(function (s) { out[s].sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); }); });
    return out;
  }
  function renderSections(list) {
    var g = bySlot(list), n = 0;
    SLOTS.forEach(function (s) {
      document.querySelector('.xs-slot[data-after="' + s + '"]').innerHTML = g[s].map(function (x) { return sectionHTML(x, n++); }).join('');
    });
  }

  /* ---------- Page layout: order of the built-in sections, and which are hidden ---------- */
  // site_text page_layout = {"order":[...ids],"hidden":[...ids]}. Each section moves together with the
  // slot of added sections right after it. Hidden ones stay on the page in edit mode, dimmed.
  var PAGE = ['menu', 'about', 'owners', 'reviews', 'facebook'];
  state.layout = { order: PAGE.slice(), hidden: [] };
  function parseLayout(v) {
    var o; try { o = JSON.parse(v || '{}'); } catch (e) { o = {}; }
    var order = (Array.isArray(o.order) ? o.order : []).filter(function (id, i, a) { return PAGE.indexOf(id) > -1 && a.indexOf(id) === i; });
    PAGE.forEach(function (id) { if (order.indexOf(id) < 0) order.push(id); });
    return { order: order, hidden: (Array.isArray(o.hidden) ? o.hidden : []).filter(function (id) { return PAGE.indexOf(id) > -1; }) };
  }
  function isOff(id) { return state.layout.hidden.indexOf(id) > -1; }
  function applyLayout(lay) {
    if (lay) state.layout = lay;
    var main = document.querySelector('#home main'), ed = document.body.classList.contains('editing');
    state.layout.order.forEach(function (id) {
      var sec = $(id), slot = document.querySelector('.xs-slot[data-after="' + id + '"]');
      if (!sec) return;
      main.appendChild(sec); if (slot) main.appendChild(slot);
      if (id !== 'reviews') sec.hidden = !ed && isOff(id);
      sec.classList.toggle('e-sec-off', ed && isOff(id));
    });
    // Nav follows the page order; Contact stays last.
    var ul = document.querySelector('nav.nav ul'), lis = [].slice.call(ul.children), contact = lis.filter(function (li) { return li.querySelector('a[href="#contact"]'); })[0];
    var target = function (li) { var h = (li.querySelector('a') || {}).getAttribute ? li.querySelector('a').getAttribute('href').slice(1) : ''; return h; };
    lis.filter(function (li) { return state.layout.order.indexOf(target(li)) > -1; })
      .sort(function (a, b) { return state.layout.order.indexOf(target(a)) - state.layout.order.indexOf(target(b)); })
      .forEach(function (li) { ul.insertBefore(li, contact || null); if (li.id !== 'navReviews') li.hidden = !ed && isOff(target(li)); });
    rvShow();
  }
  function slotOrder() { return [].map.call(document.querySelectorAll('#home main .xs-slot'), function (s) { return s.getAttribute('data-after'); }); }

  /* ---------- Reviews ---------- */
  function reviewHTML(r) {
    var n = Math.max(1, Math.min(5, Number(r.stars) || 5));
    return '<figure class="rv-card" data-rid="' + esc(r.id) + '"><div class="stars" aria-label="' + n + ' out of 5 stars">' + '★★★★★'.slice(0, n) + '<span style="opacity:.25">' + '★★★★★'.slice(n) + '</span></div>' +
      '<blockquote data-rf="body">' + rich(r.body) + '</blockquote>' +
      '<figcaption><span data-rf="name">' + esc(r.name) + '</span>' + (r.event ? ' · <span data-rf="event">' + esc(r.event) + '</span>' : '') + '</figcaption></figure>';
  }
  // Approved reviews sit in a carousel that moves on by itself every few seconds. It pauses while
  // someone is hovering, touching or using the keyboard on it, and when they prefer less motion.
  var rv = { timer: 0, idle: 0 };
  function rvStep() { var c = $('rvList').children; return c.length > 1 ? c[1].offsetLeft - c[0].offsetLeft : ($('rvList').clientWidth || 1); }
  function rvPages() { var g = $('rvList'), n = g.children.length, per = Math.max(1, Math.round(g.clientWidth / rvStep())); return Math.max(1, n - per + 1); }
  function rvIndex() { return Math.round($('rvList').scrollLeft / rvStep()); }
  function rvGo(i) { var n = rvPages(); i = ((i % n) + n) % n; $('rvList').scrollTo({ left: i * rvStep() }); }
  function rvDots() {
    var n = rvPages(), d = $('rvDots'), cur = Math.min(rvIndex(), n - 1);
    if (d.children.length !== n) d.innerHTML = Array.apply(null, Array(n)).map(function (_, i) { return '<button type="button" aria-label="Show review ' + (i + 1) + '"></button>'; }).join('');
    [].forEach.call(d.children, function (b, i) { b.setAttribute('aria-current', i === cur ? 'true' : 'false'); });
    document.querySelector('.rv-nav').hidden = n < 2;
  }
  function rvPause(ms) { rv.idle = Date.now() + (ms || 8000); }
  function rvTick() {
    if (document.hidden || Date.now() < rv.idle || document.body.classList.contains('editing')) return;
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (rvPages() > 1) rvGo(rvIndex() + 1);
  }
  (function () {
    var car = $('rvCarousel'), g = $('rvList'), raf = 0;
    $('rvPrev').addEventListener('click', function () { rvPause(); rvGo(rvIndex() - 1); });
    $('rvNext').addEventListener('click', function () { rvPause(); rvGo(rvIndex() + 1); });
    $('rvDots').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { rvPause(); rvGo([].indexOf.call(b.parentNode.children, b)); } });
    g.addEventListener('scroll', function () { cancelAnimationFrame(raf); raf = requestAnimationFrame(rvDots); });
    ['mouseenter', 'focusin', 'touchstart'].forEach(function (ev) { car.addEventListener(ev, function () { rvPause(600000); }, { passive: true }); });
    ['mouseleave', 'focusout', 'touchend'].forEach(function (ev) { car.addEventListener(ev, function () { rvPause(); }, { passive: true }); });
    window.addEventListener('resize', rvDots);
    rv.timer = setInterval(rvTick, 6000);
  })();
  // The section only shows once there's something in it: approved reviews, or the form once it's published.
  // In edit mode everything shows so admins can work on drafts.
  function rvShow() {
    var ed = document.body.classList.contains('editing');
    $('rvForm').hidden = !(ed || state.rvForm);
    $('reviews').hidden = $('navReviews').hidden = !(ed || ((state.rvForm || state.rvN) && !isOff('reviews')));
  }
  function renderReviews(list) {
    var g = $('rvList'); list = list || []; state.rvN = list.length; rvShow();
    g.innerHTML = list.map(reviewHTML).join(''); $('rvCarousel').hidden = !list.length;
    g.scrollLeft = 0; if (list.length) rvDots();
  }
  $('rvForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, msg = $('rvMsg'), btn = f.querySelector('button[type="submit"]');
    if (document.body.classList.contains('editing')) return;
    if (f.querySelector('input[name="website"]').value) return; // filled in by a bot
    var row = { name: $('rvName').value.trim(), body: $('rvBody').value.trim(), stars: Number((f.querySelector('input[name="stars"]:checked') || {}).value || 5) };
    if (row.body.length < 3) { msg.textContent = 'Please write a few words about the food.'; return $('rvBody').focus(); }
    if (!row.name) { msg.textContent = 'Please add your first name.'; return $('rvName').focus(); }
    if (!CFG.supabaseUrl) { msg.textContent = 'Reviews can’t be sent right now. Please try again later.'; return; }
    btn.disabled = true; msg.textContent = 'Sending…';
    fetch(CFG.supabaseUrl + '/rest/v1/reviews', {
      method: 'POST',
      headers: { apikey: CFG.supabaseAnonKey, Authorization: 'Bearer ' + CFG.supabaseAnonKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row)
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      [].forEach.call(f.querySelectorAll('.rv-stars,#rvBody,.rv-send'), function (el) { el.hidden = true; });
      $('rvThanks').hidden = false;
    }).catch(function () {
      btn.disabled = false; msg.textContent = 'That didn’t send. Please try again, or text Casey at ' + state.phone + '.';
    });
  });

  /* ---------- Text from the admin portal ---------- */
  function applyText(map) {
    if (Object.prototype.hasOwnProperty.call(map, 'page_layout')) applyLayout(parseLayout(map.page_layout));
    if (Object.prototype.hasOwnProperty.call(map, 'reviews_form_live')) { state.rvForm = String(map.reviews_form_live).trim() === '1'; rvShow(); }
    if (Object.prototype.hasOwnProperty.call(map, 'special_heading')) $('special').hidden = !String(map.special_heading).trim();
    document.querySelectorAll('[data-edit]').forEach(function (el) {
      var k = el.getAttribute('data-edit');
      if (Object.prototype.hasOwnProperty.call(map, k)) el.innerHTML = rich(map[k]);
    });
    document.querySelectorAll('img[data-img]').forEach(function (img) {
      var k = img.getAttribute('data-img'); if (!Object.prototype.hasOwnProperty.call(map, k)) return;
      var fig = img.closest('[data-photo]');
      if (map[k]) { if (img.getAttribute('src') !== map[k]) { img.removeAttribute('width'); img.removeAttribute('height'); img.src = map[k]; } if (fig) fig.hidden = false; }
      else if (fig) fig.hidden = true;
    });
    if (map.phone) {
      state.phone = map.phone;
      document.querySelectorAll('[data-bind="phone"]').forEach(function (el) { el.textContent = map.phone; });
      document.querySelectorAll('a[href^="tel:"]').forEach(function (a) { a.href = 'tel:+1' + digits(); });
      document.querySelectorAll('a[href^="sms:"]').forEach(function (a) { a.href = 'sms:+1' + digits(); });
    }
    ['email', 'owner_names'].forEach(function (k) {
      if (map[k]) document.querySelectorAll('[data-bind="' + k + '"]').forEach(function (el) { el.textContent = map[k]; });
    });
    if (map.facebook_url) {
      state.fbUrl = map.facebook_url;
      document.querySelectorAll('a[href*="facebook.com"]').forEach(function (a) { a.href = map.facebook_url; });
    }
  }

  /* ---------- Load from the database ---------- */
  function get(path) {
    var ctl = new AbortController(); var to = setTimeout(function () { ctl.abort(); }, 6000);
    return fetch(CFG.supabaseUrl + '/rest/v1/' + path, {
      headers: { apikey: CFG.supabaseAnonKey, Authorization: 'Bearer ' + CFG.supabaseAnonKey },
      signal: ctl.signal
    }).then(function (r) { clearTimeout(to); if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function load() {
    if (!CFG.supabaseUrl || !CFG.supabaseAnonKey) return;
    get('site_text?select=key,value').then(function (rows) {
      var map = {}; rows.forEach(function (r) { map[r.key] = r.value; }); applyText(map); buildEstimate();
    }).catch(function () {});
    get('menu_items?select=*&active=eq.true&order=category.asc,sort.asc').then(function (rows) {
      state.menu = rows; renderMenu(); renderEstimate();
    }).catch(function () {});
    get('media?select=*&active=eq.true&order=sort.asc,created_at.asc').then(function (rows) {
      if (!rows.length) return;
      $('reelTrack').innerHTML = rows.map(slideHTML).join('');
      initReel();
    }).catch(function () {});
    get('sections?select=*&status=eq.live&order=sort.asc,created_at.asc').then(renderSections).catch(function () {});
    get('reviews?select=id,name,event,body,stars,created_at&status=eq.approved&order=created_at.desc&limit=24').then(renderReviews).catch(function () {});
    get('fb_posts?select=*&hidden=eq.false&order=created_time.desc&limit=6').then(renderPosts).catch(function () {});
  }

  // Hooks for the visual editor (assets/editor.js), which only loads for signed-in admins.
  window.T6 = {
    state: state, esc: esc, rich: rich, money: money,
    renderMenu: renderMenu, renderEstimate: renderEstimate, buildEstimate: buildEstimate,
    initReel: initReel, slideHTML: slideHTML, applyText: applyText, renderPosts: renderPosts,
    sectionHTML: sectionHTML, reviewHTML: reviewHTML, rvShow: rvShow, applyLayout: applyLayout, slotOrder: slotOrder, PAGE: PAGE, digits: digits, SLOTS: SLOTS, bySlot: bySlot,
    currentSlide: function () { var c = document.querySelector('#reelTrack .reel-item.is-current'); var all = [].slice.call(document.querySelectorAll('#reelTrack .reel-item:not([data-copy])')); var id = c && c.getAttribute('data-id'); return Math.max(0, all.findIndex(function (f) { return f.getAttribute('data-id') === id; })); }
  };

  var editMode = /[?&]edit\b/.test(location.search);
  renderMenu();
  renderEstimate();
  initReel();
  route();
  if (editMode) {
    ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js', 'assets/editor.js?v=' + Date.now()].reduce(function (p, src) {
      return p.then(function () { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.body.appendChild(s); }); });
    }, Promise.resolve()).catch(function () { load(); });
  } else {
    load();
    // Signed-in admins get a small shortcut into edit mode.
    try {
      if (Object.keys(localStorage).some(function (k) { return /^sb-.*-auth-token$/.test(k); })) {
        var a = document.createElement('a'); a.href = '?edit'; a.className = 'edit-pill'; a.textContent = 'Edit this page';
        document.body.appendChild(a);
      }
    } catch (e) {}
  }
})();
