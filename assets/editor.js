/* Texas 6 BBQ visual editor. Loads only on ?edit for signed-in admins.
   Everything on the page becomes editable in place and saves itself when you tap away. */
(function () {
  'use strict';
  var CFG = window.T6_CONFIG, T6 = window.T6;
  var $ = function (id) { return document.getElementById(id); };
  var esc = T6.esc;
  var sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey);
  var uuid = function () { return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2); };

  /* ---------- Styles for edit mode ---------- */
  var css = document.createElement('style');
  css.textContent = [
    'body.editing{padding-bottom:calc(78px + env(safe-area-inset-bottom,0px))}',
    '.e-on [data-edit],.e-on [data-bind],.e-on .e-f{outline:1.5px dashed rgba(200,48,44,.55);outline-offset:3px;border-radius:2px;cursor:text;min-width:1ch;display:inline-block}',
    '.e-on p[data-edit],.e-on h2[data-edit],.e-on h3[data-edit]{display:block}',
    '.e-on [data-edit]:hover,.e-on [data-bind]:hover,.e-on .e-f:hover{outline-color:#c8302c;background:rgba(200,48,44,.06)}',
    '.e-on [contenteditable]:focus{outline:2px solid #c8302c;background:rgba(200,48,44,.08)}',
    '.e-on [data-ph]:empty::before{content:attr(data-ph);opacity:.45;font-style:italic}',
    '.e-bar{position:fixed;left:0;right:0;bottom:0;z-index:60;background:#0f0d0d;color:#f6f1ea;border-top:3px solid #c8302c;padding:10px max(14px,env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) max(14px,env(safe-area-inset-left,0px));display:flex;align-items:center;justify-content:space-between;gap:10px;font-family:"Archivo",Arial,sans-serif;box-shadow:0 -10px 30px rgba(0,0,0,.3)}',
    '.e-bar .e-state{display:grid;line-height:1.25;min-width:0}',
    '.e-bar .e-state b{font-family:"Archivo Narrow",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;font-size:.74rem;color:#e0544b}',
    '.e-bar .e-state span{font-size:.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.e-bar .e-btns{display:flex;gap:8px;flex:none}',
    '.e-btn{appearance:none;border:1.5px solid rgba(246,241,234,.3);background:transparent;color:#f6f1ea;font-family:"Archivo Narrow",Arial,sans-serif;font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:.76rem;padding:10px 12px;border-radius:4px;cursor:pointer;text-decoration:none;white-space:nowrap;min-height:40px;display:inline-flex;align-items:center;gap:6px}',
    '.e-btn.red{background:#a8201f;border-color:#a8201f}',
    '.e-btn .e-badge{background:#c8302c;color:#fff;border-radius:999px;padding:1px 7px;font-size:.7rem;letter-spacing:0}',
    '.e-tip{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:61;background:#f6f1ea;color:#151212;border-radius:6px;padding:14px 16px;max-width:min(420px,calc(100vw - 28px));box-shadow:0 12px 34px rgba(0,0,0,.35);font-family:"Archivo",Arial,sans-serif;font-size:.95rem;display:grid;gap:10px}',
    '.e-tip button{justify-self:end}',
    '.e-toast{position:fixed;left:50%;transform:translateX(-50%);top:calc(70px + env(safe-area-inset-top,0px));z-index:62;background:#151212;color:#f6f1ea;padding:10px 16px;border-radius:4px;font-family:"Archivo",Arial,sans-serif;font-weight:600;font-size:.92rem;box-shadow:0 10px 30px rgba(0,0,0,.3);max-width:calc(100vw - 28px)}',
    '.e-toast.err{background:#a8201f}',
    '.e-tools{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}',
    '.e-mini{appearance:none;border:1.5px solid rgba(21,18,18,.18);background:#fffdf9;color:#151212;font-family:"Archivo Narrow",Arial,sans-serif;font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:.7rem;padding:6px 9px;border-radius:4px;cursor:pointer;min-height:32px}',
    '.e-mini:disabled{opacity:.35;cursor:default}',
    '.e-mini.danger{color:#a8201f;border-color:rgba(168,32,31,.35)}',
    '.e-mini.armed{background:#a8201f;color:#fff}',
    '.on-dark .e-mini,.reel .e-mini,.special .e-mini{background:#1d1918;color:#f6f1ea;border-color:rgba(246,241,234,.25)}',
    '.e-add{margin-top:10px}',
    '.e-hidden{opacity:.5}',
    '[data-photo]{position:relative}',
    '.e-phbar{position:absolute;left:10px;top:10px;display:flex;gap:6px;flex-wrap:wrap;z-index:3}',
    '.e-phbar .e-mini{background:rgba(15,13,13,.85);color:#f6f1ea;border-color:rgba(246,241,234,.3)}',
    '.e-phbar label.e-mini{display:inline-flex;align-items:center;cursor:pointer}',
    '.e-phbar .e-tag{background:#fffdf9;margin-left:0;align-self:center}',
    '[data-photo].e-hidden img{opacity:.3}',
    '[data-photo].e-uploading img{opacity:.4}',
    '.e-tag{display:inline-block;font-family:"Archivo Narrow",Arial,sans-serif;font-weight:700;letter-spacing:.1em;text-transform:uppercase;font-size:.66rem;padding:3px 7px;border-radius:999px;border:1px solid currentColor;color:#a8201f;margin-left:6px;vertical-align:middle}',
    '.reel .e-tag,.special .e-tag{color:#e0544b}',
    '.e-lbl{font-family:"Archivo Narrow",Arial,sans-serif;font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:.66rem;opacity:.6;margin-right:4px}',
    '.e-second{display:grid;gap:4px;justify-items:end}',
    '.e-mbar{display:none;gap:6px;flex-wrap:wrap;padding:0 12px 12px}',
    '.reel-item.is-current .e-mbar{display:flex}',
    '.reel-item.e-hidden{opacity:1}.reel-item.e-hidden img,.reel-item.e-hidden video{opacity:.4}',
    '.e-addmedia{display:inline-flex}',
    '.e-note{font-size:.9rem;opacity:.75;margin-top:14px}',
    '.e-on .mtable.two-col td:nth-child(3),.e-on .mtable.two-col th:nth-child(3){display:table-cell}',
    '.e-on .mtable small.e-f{display:block;width:max-content;margin-top:4px}',
    '.e-on .mtable td.p .e-num{min-width:2ch}',
    '.mtable tr.e-toolrow td{border-top:0;padding-top:0}',
    '.mtable tr.e-toolrow .e-tools{margin-top:0}',
    '.mtable tr.e-hid{display:none}',
    '.mtable.show-hidden tr.e-hid{display:table-row}',
    '.e-hidtoggle{margin:10px 0 0 6px}',
    '.xsec.e-draft{outline:3px dashed #c8302c;outline-offset:-10px}',
    '.rv-form.e-draft{outline:3px dashed #c8302c;outline-offset:4px}',
    '.xs-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:18px}',
    '.xs-tools label.e-mini{display:inline-flex;align-items:center;cursor:pointer}',
    '.e-on .rv-card [data-rf]{outline:1.5px dashed rgba(200,48,44,.55);outline-offset:2px;border-radius:2px;cursor:text;min-width:3ch;display:inline-block}',
    '.e-on .rv-card blockquote[data-rf]{display:block}',
    '.rv-card.e-pending{border-color:#c8302c;border-style:dashed}',
    '.rv-card.e-off{opacity:.55}',
    '.rv-card select{padding:4px 6px;font-size:.8rem}',
    '.rv-form.e-locked button[type=submit]{opacity:.4;pointer-events:none}'
  ].join('\n');
  document.head.appendChild(css);

  var toastTimer;
  function toast(msg, err) {
    var t = document.querySelector('.e-toast') || document.body.appendChild(Object.assign(document.createElement('div'), { className: 'e-toast', role: 'status' }));
    t.textContent = msg; t.classList.toggle('err', !!err); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, err ? 6000 : 2200);
  }
  function armed(btn, label) {
    if (btn.classList.contains('armed')) return true;
    var orig = btn.textContent; btn.classList.add('armed'); btn.textContent = label || 'Tap again';
    setTimeout(function () { btn.classList.remove('armed'); btn.textContent = orig; }, 4000);
    return false;
  }

  /* ---------- Save status ---------- */
  var pending = 0, failed = false;
  function setStatus() {
    var s = document.querySelector('.e-state span'); if (!s) return;
    s.textContent = pending ? 'Saving…' : failed ? 'A change didn’t save. Check your connection and try again.' : 'Tap anything outlined to edit. Saves itself.';
  }
  async function save(promise, okMsg) {
    pending++; setStatus();
    try {
      var r = await promise; if (r && r.error) throw r.error;
      failed = false; if (okMsg) toast(okMsg);
      return r;
    } catch (err) { failed = true; toast('Couldn’t save: ' + (err.message || err), true); throw err; }
    finally { pending--; setStatus(); }
  }

  /* ---------- Boot ---------- */
  var text = {}, menu = [], media = [], sections = [], reviews = [];
  (async function boot() {
    var s = await sb.auth.getSession();
    if (!s.data.session) { location.replace('admin/?next=edit'); return; }
    var ok = await sb.rpc('is_admin');
    if (ok.data !== true) { location.replace('admin/?next=edit'); return; }
    var r = await Promise.all([
      sb.from('site_text').select('key,value'),
      sb.from('menu_items').select('*').order('category').order('sort'),
      sb.from('media').select('*').order('sort').order('created_at'),
      sb.from('price_suggestions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      sb.from('sections').select('*').order('sort').order('created_at'),
      sb.from('reviews').select('*').order('created_at', { ascending: false })
    ]);
    sections = (r[4].data || []).map(function (x) { x.items = Array.isArray(x.items) ? x.items : []; x.layout = x.layout || 'split'; x.place = x.place || 'owners'; x.blocks = Array.isArray(x.blocks) ? x.blocks : []; return x; }); reviews = r[5].data || [];
    (r[0].data || []).forEach(function (t) { text[t.key] = t.value; });
    menu = r[1].data || []; media = r[2].data || [];
    T6.applyText(text);
    document.body.classList.add('editing', 'e-on');
    buildBar(r[3].count || 0);
    wireText();
    renderMenu();
    renderMedia(0);
    decorateBanner();
    decoratePhotos();
    renderSections();
    renderReviews();
    T6.applyLayout(); renderBuiltinTools();
    var waiting = reviews.filter(function (x) { return x.status === 'pending' && x.source === 'site'; }).length;
    if (waiting) setTimeout(function () { toast(waiting + ' new review' + (waiting === 1 ? '' : 's') + ' waiting. Tap “Review inbox” under Reviews to approve.'); }, 800);
    var fb = document.querySelector('#facebook .wrap');
    if (fb) fb.insertAdjacentHTML('beforeend', '<p class="e-note">Facebook posts, flyer price reading and the admin password are under Settings.</p>');
    try { if (!localStorage.getItem('t6EditTip')) showTip(); } catch (e) { showTip(); }
  })();

  function buildBar(suggestions) {
    var bar = document.createElement('div'); bar.className = 'e-bar';
    bar.innerHTML = '<div class="e-state"><b>Editing the site</b><span></span></div><div class="e-btns">' +
      '<a class="e-btn" href="admin/#settings">Settings' + (suggestions ? ' <span class="e-badge" title="New prices to review">' + suggestions + '</span>' : '') + '</a>' +
      '<a class="e-btn red" href="./">Done</a></div>';
    document.body.appendChild(bar); setStatus();
  }
  function showTip() {
    var tip = document.createElement('div'); tip.className = 'e-tip';
    tip.innerHTML = '<div><b>You’re editing the live site.</b><br>Tap any outlined text or price and type. Changes save when you tap away. Use the buttons under a photo to move, hide or delete it.</div><button class="e-btn red" type="button">Got it</button>';
    document.body.appendChild(tip);
    tip.querySelector('button').addEventListener('click', function () { tip.remove(); try { localStorage.setItem('t6EditTip', '1'); } catch (e) {} });
  }

  /* ---------- Text ---------- */
  function readText(el) {
    var c = el.cloneNode(true);
    c.querySelectorAll('b,strong').forEach(function (b) { b.replaceWith('**' + b.textContent + '**'); });
    c.querySelectorAll('br').forEach(function (b) { b.replaceWith('\n'); });
    c.querySelectorAll('div,p').forEach(function (d) { d.replaceWith('\n' + d.textContent); });
    return c.textContent.replace(/ /g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }
  function editable(el, multiline) {
    el.setAttribute('contenteditable', 'true'); el.setAttribute('spellcheck', 'true');
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); if (multiline) document.execCommand('insertLineBreak'); else el.blur(); }
      if (e.key === 'Escape') el.blur();
    });
    el.addEventListener('paste', function (e) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain')); });
    // Links and buttons around editable text shouldn't fire while editing.
    el.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); }, true);
  }
  function wireText() {
    document.querySelectorAll('[data-edit]').forEach(function (el) {
      var key = el.getAttribute('data-edit');
      editable(el, el.hasAttribute('data-multiline'));
      el.addEventListener('blur', function () {
        var v = readText(el);
        if (v === (text[key] || '').trim()) return;
        if (key === 'special_heading' && !v) { el.innerHTML = T6.rich(text[key]); return toast('Use “Hide banner” to remove the banner.', true); }
        text[key] = v; el.innerHTML = T6.rich(v);
        save(sb.from('site_text').update({ value: v }).eq('key', key), 'Saved.');
      });
    });
    document.querySelectorAll('[data-bind]').forEach(function (el) {
      var key = el.getAttribute('data-bind');
      editable(el, false);
      el.addEventListener('blur', function () {
        var v = el.textContent.trim();
        if (!v || v === text[key]) { el.textContent = text[key] || el.textContent; return; }
        text[key] = v; var patch = {}; patch[key] = v; T6.applyText(patch);
        save(sb.from('site_text').update({ value: v }).eq('key', key), key === 'phone' ? 'Saved. Call and text buttons use the new number.' : 'Saved.');
      });
    });
  }

  /* ---------- Section photos (pit, family) ---------- */
  function decoratePhotos() {
    document.querySelectorAll('[data-photo]').forEach(function (fig) {
      var key = fig.getAttribute('data-photo'), img = fig.querySelector('img[data-img]');
      var last = text[key] || img.getAttribute('src');
      var bar = document.createElement('div'); bar.className = 'e-phbar'; fig.appendChild(bar);
      var paint = function () {
        var off = !text[key];
        fig.hidden = false; fig.classList.toggle('e-hidden', off);
        bar.innerHTML = '<label class="e-mini">' + (off ? 'Add a photo' : 'Replace photo') + '<input type="file" accept="image/*" hidden></label>' +
          (off ? (last ? '<button class="e-mini" type="button" data-ph="restore">Put it back</button>' : '') + '<span class="e-tag">Hidden on the live site</span>'
               : '<button class="e-mini danger" type="button" data-ph="remove">Remove</button>');
      };
      bar.addEventListener('change', async function (e) {
        var file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
        fig.classList.add('e-uploading'); toast('Uploading…');
        try {
          var ph = await preparePhoto(file), path = 'site/' + key + '-' + uuid() + '.' + ph.ext;
          var up = await sb.storage.from('media').upload(path, ph.blob, { contentType: ph.type, upsert: true }); if (up.error) throw up.error;
          var url = sb.storage.from('media').getPublicUrl(path).data.publicUrl;
          await save(sb.from('site_text').update({ value: url }).eq('key', key), 'Photo replaced.');
          text[key] = last = url; img.removeAttribute('width'); img.removeAttribute('height'); img.src = url; paint();
        } catch (err) { toast('Couldn’t replace the photo: ' + (err.message || err), true); }
        fig.classList.remove('e-uploading');
      });
      bar.addEventListener('click', async function (e) {
        var b = e.target.closest('button'); if (!b) return;
        if (b.dataset.ph === 'remove') {
          if (!armed(b, 'Tap to remove')) return;
          last = text[key]; text[key] = '';
          await save(sb.from('site_text').update({ value: '' }).eq('key', key), 'Photo removed from the site.'); paint();
        } else if (b.dataset.ph === 'restore') {
          text[key] = last; img.src = last;
          await save(sb.from('site_text').update({ value: last }).eq('key', key), 'Photo is back.'); paint();
        }
      });
      paint();
    });
  }

  /* ---------- Holiday banner ---------- */
  function decorateBanner() {
    var sp = $('special'); if (!sp) return;
    sp.hidden = false;
    var copy = sp.querySelector('.special-copy');
    var tools = document.createElement('div'); tools.className = 'e-tools';
    copy.appendChild(tools);
    var paint = function () {
      var off = !String(text.special_heading || '').trim();
      sp.classList.toggle('e-hidden', off);
      tools.innerHTML = (off ? '<span class="e-tag">Hidden on the live site</span>' : '') +
        '<button class="e-mini" type="button">' + (off ? 'Show banner' : 'Hide banner') + '</button>';
      if (off) sp.querySelector('[data-edit="special_heading"]').textContent = 'Holiday special';
    };
    tools.addEventListener('click', function (e) {
      if (!e.target.closest('button')) return;
      var off = !String(text.special_heading || '').trim();
      var v = off ? (readText(sp.querySelector('[data-edit="special_heading"]')) || 'Holiday special') : '';
      text.special_heading = v;
      save(sb.from('site_text').update({ value: v }).eq('key', 'special_heading'), off ? 'Banner showing on the site.' : 'Banner hidden from the site.');
      paint();
    });
    paint();
  }

  /* ---------- Menu ---------- */
  var has = function (v) { return v !== null && v !== undefined && v !== ''; };
  var shown = function (v) { return has(v) ? String(Number(v)) : ''; };
  function priceSpan(m, f, ph) { return '$<span class="e-f e-num" data-f="' + f + '" data-ph="' + ph + '">' + shown(m[f]) + '</span>'; }
  function noteSpan(m, f, ph) { return '<small class="e-f" data-f="' + f + '" data-ph="' + ph + '">' + esc(m[f] || '') + '</small>'; }
  function tools(m, i, n, cols) {
    return '<tr class="e-toolrow' + (m.active ? '' : ' e-hidden e-hid') + '" data-id="' + m.id + '"><td colspan="' + cols + '"><div class="e-tools"><button class="e-mini" type="button" data-act="up"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move up">↑</button>' +
      '<button class="e-mini" type="button" data-act="down"' + (i === n - 1 ? ' disabled' : '') + ' aria-label="Move down">↓</button>' +
      '<button class="e-mini" type="button" data-act="toggle">' + (m.active ? 'Hide' : 'Show') + '</button>' +
      '<button class="e-mini danger" type="button" data-act="delete">Delete</button></div></td></tr>';
  }
  function publish() {
    // The estimate builder and the rest of the page use only what's switched on.
    T6.state.menu = menu.filter(function (m) { return m.active && m.category !== 'special'; });
    T6.renderEstimate();
  }
  function renderMenu() {
    var meats = menu.filter(function (m) { return m.category === 'meat'; });
    var sides = menu.filter(function (m) { return m.category === 'side'; });
    $('meatsBody').closest('table').classList.remove('two-col');
    $('thWhole').textContent = 'Whole';
    $('meatsBody').innerHTML = meats.map(function (m, i) {
      return '<tr data-id="' + m.id + '" class="' + (m.active ? '' : 'e-hidden e-hid') + '"><td><span class="e-f" data-f="name" data-ph="Name">' + esc(m.name) + '</span>' + (m.active ? '' : '<span class="e-tag">Hidden</span>') + '</td>' +
        '<td class="p">' + priceSpan(m, 'whole_price', '—') + noteSpan(m, 'whole_note', 'size') + '</td>' +
        '<td class="p"><div class="e-second"><span><span class="e-lbl">Half</span>' + priceSpan(m, 'half_price', '—') + '</span>' + noteSpan(m, 'half_note', 'half size') +
        '<span><span class="e-lbl">Per lb</span>' + priceSpan(m, 'lb_price', '—') + '</span></div></td></tr>' + tools(m, i, meats.length, 3);
    }).join('') || '<tr><td colspan="3" class="e-note">No meats yet.</td></tr>';
    $('sidesBody').innerHTML = sides.map(function (m, i) {
      return '<tr data-id="' + m.id + '" class="' + (m.active ? '' : 'e-hidden e-hid') + '"><td><span class="e-f" data-f="name" data-ph="Name">' + esc(m.name) + '</span>' + (m.active ? '' : '<span class="e-tag">Hidden</span>') + noteSpan(m, 'whole_note', 'size or note') + '</td>' +
        '<td class="p r">' + priceSpan(m, 'whole_price', '—') + '</td></tr>' + tools(m, i, sides.length, 2);
    }).join('') || '<tr><td colspan="2" class="e-note">No sides yet.</td></tr>';
    ['meatsBody', 'sidesBody'].forEach(function (id) {
      var card = $(id).closest('.menu-card');
      if (!card.parentNode.querySelector('.e-add[data-add="' + (id === 'meatsBody' ? 'meat' : 'side') + '"]')) {
        card.insertAdjacentHTML('afterend', '<button class="e-mini e-add" type="button" data-add="' + (id === 'meatsBody' ? 'meat' : 'side') + '">+ Add a ' + (id === 'meatsBody' ? 'meat' : 'side') + '</button>');
      }
    });
    [['meatsBody', meats], ['sidesBody', sides]].forEach(function (pair) {
      var table = $(pair[0]).closest('table'), card = table.closest('.menu-card');
      var nHid = pair[1].filter(function (m) { return !m.active; }).length;
      var btn = card.parentNode.querySelector('.e-hidtoggle[data-for="' + pair[0] + '"]');
      if (!btn) { card.insertAdjacentHTML('afterend', '<button class="e-mini e-hidtoggle" type="button" data-for="' + pair[0] + '"></button>'); btn = card.nextElementSibling; }
      btn.hidden = !nHid;
      btn.textContent = table.classList.contains('show-hidden') ? 'Hide the ' + nHid + ' hidden items' : 'Show ' + nHid + ' hidden item' + (nHid === 1 ? '' : 's');
    });
    document.querySelectorAll('.steps .stepblk').forEach(function (b, i) { b.hidden = false; b.querySelector('.stepno').textContent = i + 1; });
    document.querySelector('.steps').classList.remove('solo');
    document.querySelectorAll('#meatsBody .e-f, #sidesBody .e-f').forEach(function (el) { editable(el, false); });
    publish();
  }
  var menuArea = document.querySelector('#menu');
  menuArea.addEventListener('focusout', function (e) {
    var el = e.target; if (!el.classList || !el.classList.contains('e-f')) return;
    var tr = el.closest('tr[data-id]'); if (!tr) return;
    var m = menu.find(function (x) { return x.id === tr.getAttribute('data-id'); }); if (!m) return;
    var f = el.getAttribute('data-f'), raw = el.textContent.trim(), v;
    if (el.classList.contains('e-num')) {
      raw = raw.replace(/[$,\s]/g, '');
      v = raw === '' ? null : Number(raw);
      if (raw !== '' && !isFinite(v)) { el.textContent = shown(m[f]); return toast('Prices need to be a number, like 75.', true); }
      if (has(m[f]) && v !== null && Number(m[f]) === v) { el.textContent = shown(v); return; }
      if (!has(m[f]) && v === null) return;
      el.textContent = shown(v);
    } else {
      v = raw;
      if (f === 'name' && !v) { el.textContent = m.name; return toast('Every item needs a name.', true); }
      if ((m[f] || '') === v) return;
    }
    m[f] = v; var patch = {}; patch[f] = v;
    save(sb.from('menu_items').update(patch).eq('id', m.id), 'Saved.').then(publish);
  });
  menuArea.addEventListener('click', async function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('e-hidtoggle')) {
      $(b.dataset.for).closest('table').classList.toggle('show-hidden'); renderMenu(); return;
    }
    if (b.dataset.add) {
      var cat = b.dataset.add, same = menu.filter(function (m) { return m.category === cat; });
      var row = { id: uuid(), category: cat, name: cat === 'meat' ? 'New meat' : 'New side', whole_price: null, whole_note: '', half_price: null, half_note: '', lb_price: null, active: true, sort: same.length ? Math.max.apply(null, same.map(function (m) { return m.sort || 0; })) + 1 : 0 };
      await save(sb.from('menu_items').insert(row));
      menu.push(row); renderMenu();
      var nm = document.querySelector('tr[data-id="' + row.id + '"] [data-f="name"]');
      if (nm) { nm.focus(); document.execCommand('selectAll', false, null); }
      return toast('Added. Type its name and price.');
    }
    var act = b.dataset.act; if (!act) return;
    var tr = b.closest('tr[data-id]'), m = menu.find(function (x) { return x.id === tr.getAttribute('data-id'); });
    if (act === 'toggle') {
      if (m.active) $((m.category === 'meat' ? 'meats' : 'sides') + 'Body').closest('table').classList.add('show-hidden');
      m.active = !m.active; await save(sb.from('menu_items').update({ active: m.active }).eq('id', m.id), m.active ? 'Showing on the site.' : 'Hidden from the site.'); renderMenu();
    } else if (act === 'delete') {
      if (!armed(b, 'Tap to delete')) return;
      await save(sb.from('menu_items').delete().eq('id', m.id), 'Deleted.');
      menu = menu.filter(function (x) { return x !== m; }); renderMenu();
    } else if (act === 'up' || act === 'down') {
      var list = menu.filter(function (x) { return x.category === m.category; });
      var i = list.indexOf(m), j = i + (act === 'up' ? -1 : 1); if (j < 0 || j >= list.length) return;
      list.splice(i, 1); list.splice(j, 0, m);
      list.forEach(function (x, k) { x.sort = k; });
      menu = menu.filter(function (x) { return x.category !== m.category; }).concat(list)
        .sort(function (a, c) { return a.category === c.category ? a.sort - c.sort : a.category < c.category ? -1 : 1; });
      await save(Promise.all(list.map(function (x) { return sb.from('menu_items').update({ sort: x.sort }).eq('id', x.id); })).then(function (rs) { return rs.find(function (r) { return r.error; }) || {}; }), 'Order saved.');
      renderMenu();
    }
  });

  /* ---------- Photos & videos ---------- */
  function renderMedia(start) {
    var track = $('reelTrack');
    track.innerHTML = media.map(function (m, i) {
      var html = T6.slideHTML(m, i).replace(' loading="lazy"', '');
      var cap = '<figcaption class="reel-cap"><span class="e-f" data-mf="caption" data-ph="Add a caption">' + esc(m.caption) + '</span>' + (m.active ? '' : '<span class="e-tag">Hidden</span>') + '</figcaption>';
      html = html.replace(/<figcaption class="reel-cap">.*?<\/figcaption>/, '').replace(/<\/figure>$/, cap +
        '<div class="e-mbar"><button class="e-mini" type="button" data-mact="left"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move earlier">←</button>' +
        '<button class="e-mini" type="button" data-mact="right"' + (i === media.length - 1 ? ' disabled' : '') + ' aria-label="Move later">→</button>' +
        (i > 0 ? '<button class="e-mini" type="button" data-mact="first">Make first</button>' : '') +
        '<button class="e-mini" type="button" data-mact="toggle">' + (m.active ? 'Hide' : 'Show') + '</button>' +
        '<button class="e-mini danger" type="button" data-mact="delete">Delete</button></div></figure>');
      return html.replace('<figure class="reel-item"', '<figure class="reel-item' + (m.active ? '' : ' e-hidden') + '"');
    }).join('');
    T6.initReel(start, { still: true });
    track.querySelectorAll('.reel-item:not([data-copy]) [data-mf]').forEach(function (el) { editable(el, false); });
    track.querySelectorAll('.reel-item[data-copy] [data-mf]').forEach(function (el) { el.removeAttribute('contenteditable'); });
    var bar = document.querySelector('.reel-bar');
    if (!bar.querySelector('.e-addmedia')) {
      bar.insertAdjacentHTML('afterbegin', '<label class="e-btn red e-addmedia">+ Add photos or videos<input type="file" accept="image/*,video/*" multiple hidden></label>');
      bar.querySelector('.e-addmedia input').addEventListener('change', function (e) { upload(e.target.files); e.target.value = ''; });
    }
  }
  var track = $('reelTrack');
  track.addEventListener('focusout', function (e) {
    var el = e.target; if (!el.getAttribute || !el.getAttribute('data-mf')) return;
    var id = el.closest('.reel-item').getAttribute('data-id'), m = media.find(function (x) { return x.id === id; }); if (!m) return;
    var v = el.textContent.trim(); if (v === (m.caption || '')) return;
    m.caption = v; if (!m.alt) m.alt = v;
    track.querySelectorAll('.reel-item[data-id="' + id + '"] [data-mf]').forEach(function (c) { if (c !== el) c.textContent = v; });
    save(sb.from('media').update({ caption: v, alt: m.alt }).eq('id', id), 'Caption saved.');
  });
  track.addEventListener('click', async function (e) {
    var b = e.target.closest('button[data-mact]'); if (!b) return;
    e.stopPropagation();
    var id = b.closest('.reel-item').getAttribute('data-id'), i = media.findIndex(function (x) { return x.id === id; }), m = media[i], act = b.dataset.mact;
    if (act === 'toggle') {
      m.active = !m.active; await save(sb.from('media').update({ active: m.active }).eq('id', id), m.active ? 'Showing on the site.' : 'Hidden from the site.'); renderMedia(i);
    } else if (act === 'delete') {
      if (!armed(b, 'Tap to delete')) return;
      await save(sb.from('media').delete().eq('id', id), 'Deleted.');
      if (m.storage_path) sb.storage.from('media').remove([m.storage_path, m.storage_path + '.poster.jpg']);
      media.splice(i, 1); renderMedia(Math.min(i, media.length - 1));
    } else {
      var j = act === 'first' ? 0 : i + (act === 'left' ? -1 : 1);
      media.splice(i, 1); media.splice(j, 0, m);
      media.forEach(function (x, k) { x.sort = k; });
      await save(Promise.all(media.map(function (x) { return sb.from('media').update({ sort: x.sort }).eq('id', x.id); })).then(function (rs) { return rs.find(function (r) { return r.error; }) || {}; }), act === 'first' ? 'Now the first photo.' : 'Moved.');
      renderMedia(j);
    }
  }, true);

  function canvasBlob(c, q) { return new Promise(function (res) { c.toBlob(res, 'image/jpeg', q || 0.84); }); }
  async function preparePhoto(file) {
    try {
      var bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      var k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return { blob: await canvasBlob(c), w: c.width, h: c.height, ext: 'jpg', type: 'image/jpeg' };
    } catch (e) {
      return { blob: file, w: 1200, h: 900, ext: (file.name.split('.').pop() || 'jpg').toLowerCase(), type: file.type || 'image/jpeg' };
    }
  }
  function prepareVideo(file) {
    return new Promise(function (res) {
      var v = document.createElement('video'), done = false;
      var finish = function (o) { if (!done) { done = true; res(o); } };
      v.preload = 'metadata'; v.muted = true; v.playsInline = true; v.src = URL.createObjectURL(file);
      v.onloadedmetadata = function () { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
      v.onseeked = async function () { var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); finish({ w: v.videoWidth, h: v.videoHeight, poster: await canvasBlob(c, 0.8) }); };
      v.onerror = function () { finish({ w: 720, h: 1280, poster: null }); };
      setTimeout(function () { finish({ w: v.videoWidth || 720, h: v.videoHeight || 1280, poster: null }); }, 10000);
    });
  }
  async function upload(files) {
    files = [].slice.call(files); if (!files.length) return;
    var added = 0;
    for (var f = 0; f < files.length; f++) {
      var file = files[f];
      toast('Uploading ' + (f + 1) + ' of ' + files.length + '…');
      try {
        var isVid = /^video\//.test(file.type), id = uuid();
        var rec = { id: id, kind: isVid ? 'video' : 'photo', caption: '', alt: '', sort: media.length, active: true };
        if (isVid) {
          if (file.size > 50 * 1024 * 1024) throw new Error('it’s over 50 MB');
          var info = await prepareVideo(file), ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
          rec.storage_path = 'uploads/' + id + '.' + ext;
          var up = await sb.storage.from('media').upload(rec.storage_path, file, { contentType: file.type, upsert: true }); if (up.error) throw up.error;
          rec.url = sb.storage.from('media').getPublicUrl(rec.storage_path).data.publicUrl; rec.width = info.w; rec.height = info.h;
          if (info.poster) {
            var pp = rec.storage_path + '.poster.jpg', pu = await sb.storage.from('media').upload(pp, info.poster, { contentType: 'image/jpeg', upsert: true });
            if (!pu.error) rec.poster_url = sb.storage.from('media').getPublicUrl(pp).data.publicUrl;
          }
        } else {
          var ph = await preparePhoto(file);
          rec.storage_path = 'uploads/' + id + '.' + ph.ext;
          var u2 = await sb.storage.from('media').upload(rec.storage_path, ph.blob, { contentType: ph.type, upsert: true }); if (u2.error) throw u2.error;
          rec.url = sb.storage.from('media').getPublicUrl(rec.storage_path).data.publicUrl; rec.width = ph.w; rec.height = ph.h;
        }
        var ins = await sb.from('media').insert(rec).select().single(); if (ins.error) throw ins.error;
        media.push(ins.data); added++;
      } catch (err) { toast(file.name + ' wasn’t added: ' + (err.message || err), true); }
    }
    if (added) { renderMedia(media.length - 1); toast(added === 1 ? 'Added at the end. Tap “Add a caption” to label it.' : added + ' added at the end.'); }
  }
  /* ---------- Sections (pick a layout; drafts stay hidden until published) ---------- */
  // Layouts come in two groups: ones copied from sections already on the page, and more general ones.
  // Any section can also hold blocks (text, heading, photo, button, quote, divider) under its layout.
  var LAYOUTS = [
    { id: 'family', group: 'page', name: 'Two photos + story', desc: 'Like “Meet the family”: two overlapping photos beside the words.',
      pv: '<div class="pv pv-family"><div class="ph"><span class="box a"></span><span class="box b"></span></div><div><span class="ln s r"></span><span class="ln h"></span><span class="ln"></span><span class="ln s"></span></div></div>' },
    { id: 'darksplit', group: 'page', name: 'Quote + story, dark', desc: 'Like the dark review and about band: a quote and photo on one side, the story on the other.',
      pv: '<div class="pv pv-dark2"><div><span class="st">★★★★★</span><span class="ln h"></span><span class="ln h s2"></span><span class="box"></span></div><div><span class="ln s r"></span><span class="ln h"></span><span class="ln"></span><span class="ln"></span></div></div>' },
    { id: 'special', group: 'page', name: 'Feature banner', desc: 'Like the holiday special: a dark card with a red top edge, words, and Call and Estimate buttons.',
      pv: '<div class="pv pv-special"><div class="card"><span class="ln s r"></span><span class="ln h"></span><span class="ln"></span><span class="pill"></span></div></div>' },
    { id: 'steps', group: 'page', name: 'Numbered steps', desc: 'Like “How to order”: big outlined numbers beside each step.',
      pv: '<div class="pv pv-steps"><span class="ln h"></span><div class="row"><span class="no">1</span><span class="ln"></span></div><div class="row"><span class="no">2</span><span class="ln"></span></div><div class="row"><span class="no">3</span><span class="ln"></span></div></div>' },
    { id: 'strip', group: 'page', name: 'Red banner', desc: 'Like the red strip under the photos: a few short phrases in a red band.',
      pv: '<div class="pv pv-strip"><div class="band"><span class="ln"></span><span class="ln"></span><span class="ln"></span><span class="ln"></span></div></div>' },
    { id: 'collage', group: 'page', name: 'Story + photo collage', desc: 'Like the Facebook card: words beside a collage of three photos.',
      pv: '<div class="pv pv-collage"><div><span class="ln h"></span><span class="ln"></span><span class="ln s"></span></div><div class="cl"><span class="box big"></span><span class="box"></span><span class="box"></span></div></div>' },
    { id: 'split', group: 'more', name: 'Story + photo', desc: 'Words beside one picture. Good for a story like the food truck.',
      pv: '<div class="pv pv-split"><div><span class="ln s r"></span><span class="ln h"></span><span class="ln"></span><span class="ln"></span><span class="ln s"></span></div><span class="box"></span></div>' },
    { id: 'text', group: 'more', name: 'Text only', desc: 'One centered column of words. Good for a short story or a note.',
      pv: '<div class="pv pv-text"><span class="ln s r"></span><span class="ln h"></span><span class="ln"></span><span class="ln"></span><span class="ln s"></span></div>' },
    { id: 'callout', group: 'more', name: 'Announcement', desc: 'A full-width dark band with Call and Text buttons. Good for news and openings.',
      pv: '<div class="pv pv-callout"><span class="ln s r"></span><span class="ln h"></span><span class="ln s"></span><span class="pill"></span></div>' },
    { id: 'cards', group: 'more', name: 'Cards', desc: 'A row of cards, each with a photo, title and words. Good for truck stops, packages or events.',
      pv: '<div class="pv pv-cards"><span class="ln h"></span><div class="row"><div><span class="box"></span><span class="ln"></span></div><div><span class="box"></span><span class="ln"></span></div><div><span class="box"></span><span class="ln"></span></div></div></div>' },
    { id: 'gallery', group: 'more', name: 'Photo gallery', desc: 'A grid of photos with short captions.',
      pv: '<div class="pv pv-gallery"><span class="ln h"></span><div class="row"><span class="box"></span><span class="box"></span><span class="box"></span><span class="box"></span><span class="box"></span><span class="box"></span></div></div>' },
    { id: 'quote', group: 'more', name: 'Quote', desc: 'One big quote with who said it. Good for a favorite review or a family saying.',
      pv: '<div class="pv pv-quote"><span class="q">“</span><span class="ln h"></span><span class="ln h s2"></span><span class="ln s r"></span></div>' },
    { id: 'faq', group: 'more', name: 'Questions & answers', desc: 'Questions with answers. Good for ordering, pickup and catering questions.',
      pv: '<div class="pv pv-faq"><span class="ln h"></span><span class="ln q1"></span><span class="ln"></span><span class="ln q1"></span><span class="ln"></span></div>' }
  ];
  var layoutName = function (id) { return (LAYOUTS.find(function (l) { return l.id === id; }) || LAYOUTS[6]).name; };
  var SAMPLE = {
    split: { label: 'New section', heading: 'Your heading here', body: 'Tell the story here.' },
    text: { label: 'New section', heading: 'Your heading here', body: 'Tell the story here. Press Enter for a new line.' },
    callout: { label: 'Announcement', heading: 'Big news from Texas 6', body: 'Say what’s happening, when and where.' },
    cards: { label: 'New section', heading: 'Your heading here', body: 'A short intro for the cards below.' },
    gallery: { label: 'Photos', heading: 'Your heading here', body: '' },
    quote: { label: '', heading: 'Type the quote here.', body: 'Who said it' },
    faq: { label: 'Questions', heading: 'Good to know', body: '' },
    family: { label: 'New section', heading: 'Your heading here', body: 'Tell the story here.' },
    darksplit: { label: 'New section', heading: 'Your heading here', body: 'Tell the story here.' },
    special: { label: 'Special', heading: 'Your heading here', body: 'Say what it is, when, and how to order.' },
    steps: { label: 'How it works', heading: 'Your heading here', body: '' },
    strip: { label: '', heading: '', body: '' },
    collage: { label: 'New section', heading: 'Your heading here', body: 'Tell the story here.' }
  };
  // What each layout's items are, and which item controls it gets.
  var ITEMS = {
    cards: { photo: true, move: true, add: '+ Add a card', fresh: function (n) { return { photo: '', title: 'Card ' + n + ' title', text: 'A sentence or two about this.' }; }, start: 3 },
    gallery: { photo: true, move: true, many: true, start: 0 },
    faq: { move: true, vertical: true, add: '+ Add a question', fresh: function () { return { photo: '', title: 'Type a question', text: 'Type the answer here.' }; }, start: 3 },
    steps: { move: true, vertical: true, add: '+ Add a step', fresh: function (n) { return { photo: '', title: 'Step ' + n, text: 'Say what happens in this step.' }; }, start: 3 },
    strip: { move: true, add: '+ Add a phrase', fresh: function () { return { photo: '', title: 'Short phrase', text: '' }; }, start: 4 },
    family: { photo: true, fixed: 2 },
    collage: { photo: true, fixed: 3 },
    darksplit: { photo: true, fixed: 1, first: { photo: '', title: 'Type a quote here.', text: 'Who said it' } }
  };
  function itemsFor(L, old) {
    var c = ITEMS[L]; old = old || [];
    if (!c) return old;
    if (c.fixed) {
      var out = []; for (var n = 0; n < c.fixed; n++) out.push(Object.assign({ photo: '', title: '', text: '' }, n === 0 && c.first ? c.first : {}, old[n] && old[n].photo ? { photo: old[n].photo } : {}, old[n] && old[n].title && c.first ? { title: old[n].title, text: old[n].text } : {}));
      return out;
    }
    if (c.fresh && !old.some(function (it) { return it.title; })) {
      var len = Math.max(c.start, old.length), list = [];
      for (var m = 0; m < len; m++) list.push(Object.assign(c.fresh(m + 1), c.photo && old[m] ? { photo: old[m].photo || '' } : {}));
      return list;
    }
    return old;
  }
  var BLOCKS = [
    { type: 'text', name: 'Text', fresh: { text: 'Type here.' } },
    { type: 'heading', name: 'Heading', fresh: { text: 'A heading' } },
    { type: 'photo', name: 'Photo', fresh: { photo: '', caption: '' } },
    { type: 'button', name: 'Button', fresh: { text: 'Call Casey', link: 'call' } },
    { type: 'quote', name: 'Quote', fresh: { text: 'Type the quote here.', cite: 'Who said it' } },
    { type: 'divider', name: 'Line', fresh: {} }
  ];
  var LINKS = [['call', 'Calls Casey'], ['text', 'Texts Casey'], ['estimate', 'Opens the estimate page'], ['menu', 'Goes to the menu'], ['reviews', 'Goes to reviews'], ['facebook', 'Opens Facebook'], ['url', 'Opens another website…']];

  var secCss = document.createElement('style');
  secCss.textContent = [
    '.e-on .xsec [data-sf],.e-on .xsec [data-cf],.e-on .xsec [data-bf]{outline:1.5px dashed rgba(200,48,44,.55);outline-offset:3px;border-radius:2px;cursor:text;min-width:4ch}',
    '.e-on .xsec span[data-sf],.e-on .xsec span[data-cf],.e-on .xsec cite[data-cf],.e-on .xsec cite[data-bf]{display:inline-block}',
    '.e-on .xsec [data-sf]:focus,.e-on .xsec [data-cf]:focus,.e-on .xsec [data-bf]:focus{outline:2px solid #c8302c;background:rgba(200,48,44,.08)}',
    '.xs-text .xs-tools,.xs-callout .xs-tools,.xs-quote .xs-tools{justify-content:center}',
    '.xs-itools,.xb-tools{display:flex;gap:5px;flex-wrap:wrap;margin-top:8px}',
    '.xs-gi .xs-itools{padding:0 10px 10px}',
    '.own-pics figure .xs-itools,.fbf-pics figure .xs-itools{position:absolute;left:8px;top:0;margin-top:8px}',
    '.fbf-pics figure{position:relative}',
    '.xs-strip .xs-itools{display:inline-flex;margin:0 0 0 6px;vertical-align:middle}',
    '.xs-strip .xs-tools{margin-top:10px}',
    '.xs-itools .e-mini,.xs-tools .e-mini,.xb-tools .e-mini,.xb-add .e-mini{min-height:30px}',
    '.xs-itools label.e-mini,.xb-tools label.e-mini{display:inline-flex;align-items:center;cursor:pointer}',
    '.xb-tools select{font:inherit;font-size:.76rem;padding:4px 6px;border-radius:4px}',
    '.xs-text .xb-tools,.xs-callout .xb-tools,.xs-quote .xb-tools{justify-content:center}',
    '.xb{position:relative;padding:6px;border:1px dashed rgba(200,48,44,.25);border-radius:4px}',
    '.xb-add{margin-top:14px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
    '.xs-text .xb-add,.xs-callout .xb-add,.xs-quote .xb-add{justify-content:center}',
    '.xb-add .e-lbl{opacity:.8}',
    '.e-additem{margin-top:14px}',
    '.e-pick{position:fixed;inset:0;z-index:70;background:rgba(15,13,13,.66);display:grid;place-items:center;padding:16px;overflow:auto}',
    '.e-pick-in{background:#f6f1ea;color:#151212;border-radius:8px;max-width:980px;width:100%;padding:22px;font-family:"Archivo",Arial,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.4);max-height:calc(100vh - 32px);overflow:auto}',
    '.e-pick h2{font-family:"Alfa Slab One",Georgia,serif;font-size:1.6rem;margin:0 0 4px;font-weight:400}',
    '.e-pick h3{font-family:"Archivo Narrow",Arial,sans-serif;font-weight:700;letter-spacing:.14em;text-transform:uppercase;font-size:.8rem;color:#a8201f;margin:18px 0 10px}',
    '.e-pick-in>p{margin:0 0 4px;color:#5e5450}',
    '.e-pick-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}',
    '.e-opt{appearance:none;text-align:left;background:#fffdf9;border:2px solid rgba(21,18,18,.14);border-radius:6px;padding:12px;cursor:pointer;display:grid;gap:8px;align-content:start;font:inherit;color:inherit}',
    '.e-opt:hover,.e-opt:focus-visible{border-color:#a8201f}',
    '.e-opt.cur{border-color:#a8201f;box-shadow:inset 0 0 0 1px #a8201f}',
    '.e-opt b{font-family:"Archivo Narrow",Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;font-size:.82rem}',
    '.e-opt small{color:#5e5450;font-size:.84rem;line-height:1.35}',
    '.e-pick-foot{display:flex;justify-content:flex-end;margin-top:16px}',
    '.e-pick-foot .e-btn{color:#151212;border-color:rgba(21,18,18,.3)}',
    '.pv{height:96px;background:#f4efe7;border:1px solid rgba(21,18,18,.1);border-radius:4px;padding:10px;display:grid;gap:5px;align-content:center;overflow:hidden}',
    '.pv .ln{display:block;height:5px;background:#cdc3b7;border-radius:3px}',
    '.pv .ln.h{height:10px;background:#151212;width:75%}',
    '.pv .ln.s{width:45%}.pv .ln.r{background:#a8201f;height:4px;width:30%}',
    '.pv .box{display:block;background:#d6cabb;border-radius:3px}',
    '.pv-split{grid-template-columns:1.1fr 1fr;gap:10px;align-items:center}.pv-split>div{display:grid;gap:5px}.pv-split .box{height:70px}',
    '.pv-text{justify-items:center}.pv-text .ln{width:80%}.pv-text .ln.h{width:60%}.pv-text .ln.s{width:50%}.pv-text .ln.r{width:25%}',
    '.pv-callout{background:#0f0d0d;border-top:4px solid #a8201f;justify-items:center}.pv-callout .ln{background:#5e5450;width:60%}.pv-callout .ln.h{background:#f6f1ea;width:75%}.pv-callout .ln.r{background:#e0544b;width:25%}.pv-callout .pill,.pv-special .pill{width:34px;height:10px;background:#a8201f;border-radius:2px;margin-top:3px;display:block}',
    '.pv-cards .row{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:4px}.pv-cards .row>div{background:#fffdf9;border:1px solid rgba(21,18,18,.12);border-radius:3px;overflow:hidden;display:grid;gap:4px;padding-bottom:5px}.pv-cards .box{height:30px;border-radius:0}.pv-cards .row .ln{margin:0 5px}',
    '.pv-gallery .row{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:4px}.pv-gallery .box{height:28px}',
    '.pv-quote{justify-items:center}.pv-quote .q{font:400 28px/0.6 "Alfa Slab One",Georgia,serif;color:#a8201f;height:14px}.pv-quote .ln.h{width:85%}.pv-quote .ln.h.s2{width:60%}.pv-quote .ln.r{width:28%;margin-top:4px}',
    '.pv-faq .ln.h{width:55%;margin-bottom:3px}.pv-faq .ln.q1{background:#151212;width:65%;height:6px}.pv-faq .ln{width:90%}',
    '.pv-family{grid-template-columns:1fr 1.1fr;gap:10px;align-items:center}.pv-family>div{display:grid;gap:5px}.pv-family .ph{position:relative;height:72px;display:block}.pv-family .box.a{position:absolute;left:0;top:0;width:62%;height:60px}.pv-family .box.b{position:absolute;right:0;bottom:0;width:44%;height:52px;background:#c4b6a5}',
    '.pv-dark2{background:#1d1918;grid-template-columns:1fr 1fr;gap:10px;align-items:center}.pv-dark2>div{display:grid;gap:4px}.pv-dark2 .st{color:#e0544b;font-size:8px;line-height:1;letter-spacing:1px}.pv-dark2 .ln{background:#5e5450}.pv-dark2 .ln.h{background:#f6f1ea}.pv-dark2 .ln.h.s2{width:55%}.pv-dark2 .box{height:26px;background:#3a3331;margin-top:3px}.pv-dark2 .ln.r{background:#e0544b}',
    '.pv-special{padding:12px}.pv-special .card{background:#0f0d0d;border-top:4px solid #a8201f;border-radius:4px;padding:10px;display:grid;gap:5px}.pv-special .ln{background:#5e5450}.pv-special .ln.h{background:#f6f1ea;width:65%}.pv-special .ln.r{background:#e0544b}',
    '.pv-steps .row{display:grid;grid-template-columns:18px 1fr;gap:6px;align-items:center;border-top:1px solid rgba(21,18,18,.12);padding-top:4px}.pv-steps .no{font:400 15px/1 "Alfa Slab One",Georgia,serif;color:transparent;-webkit-text-stroke:1px #a8201f}.pv-steps .ln.h{width:55%}',
    '.pv-strip{padding:0;align-content:center}.pv-strip .band{background:#a8201f;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:12px 10px}.pv-strip .band .ln{background:rgba(255,255,255,.85);height:5px}',
    '.pv-collage{background:#0f0d0d;grid-template-columns:1fr 1.15fr;gap:8px;align-items:center}.pv-collage>div:first-child{display:grid;gap:5px}.pv-collage .ln{background:#5e5450}.pv-collage .ln.h{background:#f6f1ea}.pv-collage .cl{display:grid;grid-template-columns:1.3fr 1fr;grid-template-rows:1fr 1fr;gap:3px;height:70px}.pv-collage .cl .box{background:#3a3331}.pv-collage .cl .big{grid-row:span 2}',
    '.e-ins{position:relative;height:0;z-index:6}',
    '.e-ins::before{content:"";position:absolute;left:0;right:0;top:-1px;border-top:2px dashed rgba(200,48,44,0);transition:border-color .15s}',
    '.e-ins:hover::before,.e-ins:focus-within::before{border-top-color:rgba(200,48,44,.8)}',
    '.e-ins button{position:absolute;left:50%;top:0;transform:translate(-50%,-50%);appearance:none;border:0;background:#a8201f;color:#fff;font-family:"Archivo Narrow",Arial,sans-serif;font-weight:700;letter-spacing:.1em;text-transform:uppercase;font-size:.74rem;padding:9px 14px;border-radius:999px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.25);opacity:.9;white-space:nowrap}',
    '.e-ins button:hover,.e-ins button:focus-visible{opacity:1;background:#c8302c}'
  ].join('\n');
  document.head.appendChild(secCss);

  function pickLayout(current) {
    return new Promise(function (done) {
      var o = document.createElement('div'); o.className = 'e-pick'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Pick a layout');
      var opt = function (l) { return '<button class="e-opt' + (l.id === current ? ' cur' : '') + '" type="button" data-l="' + l.id + '">' + l.pv + '<b>' + l.name + (l.id === current ? ' · now' : '') + '</b><small>' + l.desc + '</small></button>'; };
      var group = function (g) { return LAYOUTS.filter(function (l) { return l.group === g; }).map(opt).join(''); };
      o.innerHTML = '<div class="e-pick-in"><h2>' + (current ? 'Change the layout' : 'Pick a layout') + '</h2><p>' + (current ? 'Your words stay. Only the way the section is laid out changes.' : 'You can type over everything after, add blocks inside it, and change the layout later.') + '</p>' +
        '<h3>From your page</h3><div class="e-pick-grid">' + group('page') + '</div><h3>More layouts</h3><div class="e-pick-grid">' + group('more') + '</div>' +
        '<div class="e-pick-foot"><button class="e-btn" type="button" data-l="">Cancel</button></div></div>';
      var close = function (v) { o.remove(); document.removeEventListener('keydown', onKey); done(v); };
      var onKey = function (e) { if (e.key === 'Escape') close(null); };
      o.addEventListener('click', function (e) { var b = e.target.closest('[data-l]'); if (b) return close(b.dataset.l || null); if (e.target === o) close(null); });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(o); o.querySelector('.e-opt').focus();
    });
  }

  // Sections live in slots after the built-in sections (T6.SLOTS). Every boundary gets a "+ Add section" button.
  var secArea = document.querySelector('main');
  function SL() { return T6.slotOrder(); }
  function slotEl(s) { return document.querySelector('.xs-slot[data-after="' + s + '"]'); }
  function ins(s, k) { return '<div class="e-ins"><button type="button" data-ins="' + s + ':' + k + '">+ Add section</button></div>'; }
  function flat() { var g = T6.bySlot(sections); return [].concat.apply([], SL().map(function (s) { return g[s]; })); }
  function mini(act, label, extra) { return '<button class="e-mini' + (extra || '') + '" type="button" data-sact="' + act + '">' + label + '</button>'; }
  function arrow(act, label, off, aria) { return '<button class="e-mini" type="button" data-sact="' + act + '"' + (off ? ' disabled' : '') + ' aria-label="' + aria + '">' + label + '</button>'; }
  function photoBtn(has, up) { return '<label class="e-mini">' + (has ? 'Replace photo' : 'Add a photo') + '<input type="file" accept="image/*" data-up="' + up + '" hidden></label>'; }

  function renderSections() {
    var g = T6.bySlot(sections), all = flat(), n0 = 0;
    SL().forEach(function (s) {
      slotEl(s).innerHTML = ins(s, 0) + g[s].map(function (x, k) { return T6.sectionHTML(x, n0++, true) + ins(s, k + 1); }).join('');
    });
    secArea.querySelectorAll('section[data-sid]').forEach(function (el) {
      var x = secOf(el), i = all.indexOf(x), draft = x.status !== 'live', L = x.layout || 'split', c = ITEMS[L] || {};
      el.classList.toggle('e-draft', draft);
      el.querySelector('.xs-tools').innerHTML =
        (draft ? '<span class="e-tag">Draft · only admins see this</span>' + mini('publish', 'Publish to the site') : '<span class="e-tag">Live on the site</span>' + mini('draft', 'Back to draft')) +
        mini('layout', 'Layout: ' + layoutName(L)) +
        arrow('up', '↑', i === 0 && x.place === 'start', 'Move section up') + arrow('down', '↓', i === all.length - 1 && x.place === SL()[SL().length - 1], 'Move section down') +
        (L === 'split' || L === 'special' ? photoBtn(x.photo_url, 'main') + (x.photo_url ? mini('nophoto', 'Remove photo', ' danger') : '') : '') +
        mini('delete', 'Delete section', ' danger');
      var n = (x.items || []).length;
      el.querySelectorAll('[data-ci]').forEach(function (it) {
        var k = +it.getAttribute('data-ci'), item = x.items[k] || {};
        var t = it.querySelector('.xs-itools'); if (!t) return;
        t.innerHTML = (c.photo ? photoBtn(item.photo, 'item') + (item.photo && !c.many ? mini('i-nophoto', 'Remove photo', ' danger') : '') : '') +
          (c.move ? arrow('i-left', c.vertical ? '↑' : '←', k === 0, 'Move earlier') + arrow('i-right', c.vertical ? '↓' : '→', k === n - 1, 'Move later') + mini('i-del', 'Delete', ' danger') : '');
      });
      var grid = el.querySelector('.xs-grid,.xs-gal,.xs-faq,.steps,.xs-phrases');
      if (grid && (c.add || c.many)) grid.insertAdjacentHTML('afterend', c.many
        ? '<div class="e-additem"><label class="e-mini" style="display:inline-flex;align-items:center;cursor:pointer">+ Add photos<input type="file" accept="image/*" multiple data-up="many" hidden></label></div>'
        : '<div class="e-additem">' + mini('additem', c.add) + '</div>');
      // Blocks inside the section
      var bl = x.blocks || [];
      el.querySelectorAll('[data-bi]').forEach(function (bEl) {
        var k = +bEl.getAttribute('data-bi'), b = bl[k];
        bEl.querySelector('.xb-tools').innerHTML = '<span class="e-lbl">' + (BLOCKS.find(function (d) { return d.type === b.type; }) || BLOCKS[0]).name + '</span>' +
          (b.type === 'photo' ? photoBtn(b.photo, 'block') : '') +
          (b.type === 'button' ? '<select data-bact="link" aria-label="What the button does">' + LINKS.map(function (l) { var on = l[0] === b.link || (l[0] === 'url' && /^https?:/i.test(b.link || '')); return '<option value="' + l[0] + '"' + (on ? ' selected' : '') + '>' + (l[0] === 'url' && on ? 'Opens ' + esc(b.link) : l[1]) + '</option>'; }).join('') + '</select>' : '') +
          arrow('b-up', '↑', k === 0, 'Move block up') + arrow('b-down', '↓', k === bl.length - 1, 'Move block down') + mini('b-del', 'Delete', ' danger');
      });
      el.querySelector('.xb-add').innerHTML = '<span class="e-lbl">+ Add a block:</span>' + BLOCKS.map(function (d) { return '<button class="e-mini" type="button" data-sact="addblock" data-type="' + d.type + '">' + d.name + '</button>'; }).join('');
    });
    secArea.querySelectorAll('.xsec [data-sf]').forEach(function (el) {
      var f = el.getAttribute('data-sf');
      el.setAttribute('data-ph', f === 'label' ? 'Small label' : f === 'heading' ? (el.tagName === 'BLOCKQUOTE' ? 'The quote' : 'Heading') : (el.closest('.xs-quote') ? 'Who said it' : 'Tell the story here'));
      editable(el, f === 'body');
    });
    secArea.querySelectorAll('.xsec [data-cf]').forEach(function (el) {
      var f = el.getAttribute('data-cf');
      el.setAttribute('data-ph', f === 'title' ? (el.tagName === 'FIGCAPTION' ? 'Caption' : el.closest('.xs-qa') ? 'Question' : el.closest('.quote') ? 'The quote' : el.closest('.xs-phrases') ? 'Phrase' : 'Title') : (el.closest('.xs-qa') ? 'Answer' : el.closest('.quote') ? 'Who said it' : 'A sentence or two'));
      editable(el, f === 'text' && el.tagName !== 'CITE');
    });
    secArea.querySelectorAll('.xsec [data-bf]').forEach(function (el) {
      var f = el.getAttribute('data-bf');
      el.setAttribute('data-ph', f === 'caption' ? 'Caption' : f === 'cite' ? 'Who said it' : 'Type here');
      editable(el, f === 'text' && el.classList.contains('xb-text'));
    });
  }
  function secOf(el) { var s = el.closest('[data-sid]'); return s && sections.find(function (x) { return x.id === s.getAttribute('data-sid'); }); }
  function itemOf(el) { var c = el.closest('[data-ci]'); return c ? +c.getAttribute('data-ci') : -1; }
  function blockOf(el) { var c = el.closest('[data-bi]'); return c ? +c.getAttribute('data-bi') : -1; }
  function saveField(x, patch, msg) { return save(sb.from('sections').update(patch).eq('id', x.id), msg || (x.status === 'live' ? 'Saved.' : 'Saved to the draft.')); }
  function saveItems(x, msg) { return saveField(x, { items: x.items }, msg); }
  function saveBlocks(x, msg) { return saveField(x, { blocks: x.blocks }, msg); }
  async function uploadPhoto(file, x) {
    var ph = await preparePhoto(file), path = 'site/section-' + x.id + '-' + uuid() + '.' + ph.ext;
    var up = await sb.storage.from('media').upload(path, ph.blob, { contentType: ph.type, upsert: true }); if (up.error) throw up.error;
    return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
  }
  secArea.addEventListener('focusout', function (e) {
    var el = e.target; if (!el.getAttribute || !el.closest('.xsec')) return;
    var x = secOf(el); if (!x) return;
    var f = el.getAttribute('data-sf'), cf = el.getAttribute('data-cf'), bf = el.getAttribute('data-bf'), v, multi;
    if (f) {
      multi = f === 'body'; v = multi ? readText(el) : el.textContent.trim();
      if (v === (x[f] || '')) return;
      x[f] = v; if (multi) el.innerHTML = T6.rich(v);
      var patch = {}; patch[f] = v; saveField(x, patch);
    } else if (cf) {
      var item = x.items[itemOf(el)]; if (!item) return;
      multi = cf === 'text' && el.tagName !== 'CITE'; v = multi ? readText(el) : el.textContent.trim();
      if (v === (item[cf] || '')) return;
      item[cf] = v; if (multi) el.innerHTML = T6.rich(v);
      saveItems(x);
    } else if (bf) {
      var b = x.blocks[blockOf(el)]; if (!b) return;
      multi = el.classList.contains('xb-text'); v = multi ? readText(el) : el.textContent.trim();
      if (v === (b[bf] || '')) return;
      b[bf] = v; if (multi) el.innerHTML = T6.rich(v);
      saveBlocks(x);
    }
  });
  secArea.addEventListener('change', async function (e) {
    var inp = e.target; if (!inp.closest || !inp.closest('.xsec')) return;
    var x = secOf(inp); if (!x) return;
    if (inp.dataset.bact === 'link') {
      var b = x.blocks[blockOf(inp)], v = inp.value;
      if (v === 'url') {
        var u = (prompt('Paste the web address the button should open:', /^https?:/i.test(b.link || '') ? b.link : 'https://') || '').trim();
        if (!/^https?:\/\/\S+\.\S+/i.test(u)) { if (u) toast('That doesn’t look like a web address. Start it with https://', true); renderSections(); return; }
        v = u;
      }
      b.link = v; await saveBlocks(x, 'Button updated.'); renderSections(); return;
    }
    var files = [].slice.call(inp.files || []); if (!files.length) return; inp.value = '';
    try {
      if (inp.dataset.up === 'main') {
        toast('Uploading…'); x.photo_url = await uploadPhoto(files[0], x); await saveField(x, { photo_url: x.photo_url }, 'Photo added.');
      } else if (inp.dataset.up === 'item') {
        toast('Uploading…'); x.items[itemOf(inp)].photo = await uploadPhoto(files[0], x); await saveItems(x, 'Photo added.');
      } else if (inp.dataset.up === 'block') {
        toast('Uploading…'); x.blocks[blockOf(inp)].photo = await uploadPhoto(files[0], x); await saveBlocks(x, 'Photo added.');
      } else if (inp.dataset.up === 'many') {
        for (var f = 0; f < files.length; f++) {
          toast('Uploading ' + (f + 1) + ' of ' + files.length + '…');
          x.items.push({ photo: await uploadPhoto(files[f], x), title: '', text: '' });
        }
        await saveItems(x, files.length === 1 ? 'Photo added. Tap “Caption” to label it.' : files.length + ' photos added.');
      }
    } catch (err) { toast('Couldn’t add the photo: ' + (err.message || err), true); }
    renderSections();
  });
  secArea.addEventListener('click', async function (e) {
    var ib = e.target.closest('button[data-ins]');
    if (ib) return addSection(ib);
    var b = e.target.closest('.xsec button[data-sact]'); if (!b) return;
    var x = secOf(b), act = b.dataset.sact, i = sections.indexOf(x), k = itemOf(b), bk = blockOf(b), c = ITEMS[x.layout] || {};
    if (act === 'publish' || act === 'draft') {
      x.status = act === 'publish' ? 'live' : 'draft';
      await saveField(x, { status: x.status }, act === 'publish' ? 'Published. Everyone can see this section now.' : 'Back to draft. Hidden from the site.');
    } else if (act === 'layout') {
      var L = await pickLayout(x.layout || 'split'); if (!L || L === x.layout) return;
      var patch = { layout: L, items: itemsFor(L, x.items) };
      if ((L === 'split' || L === 'special') && !x.photo_url) { var p = (x.items || []).find(function (it) { return it.photo; }); if (p) patch.photo_url = p.photo; }
      if ((ITEMS[L] || {}).photo && x.photo_url && !patch.items.some(function (it) { return it.photo; }) && patch.items[0]) patch.items[0].photo = x.photo_url;
      if (!x.heading && SAMPLE[L].heading) patch.heading = SAMPLE[L].heading;
      Object.assign(x, patch);
      await saveField(x, patch, 'Layout changed.');
    } else if (act === 'nophoto') {
      x.photo_url = ''; await saveField(x, { photo_url: '' }, 'Photo removed.');
    } else if (act === 'delete') {
      if (!armed(b, 'Tap to delete')) return;
      await save(sb.from('sections').delete().eq('id', x.id), 'Section deleted.');
      sections.splice(i, 1);
    } else if (act === 'up' || act === 'down') {
      // One tap moves past one neighbour, whether that's another added section or a built-in one.
      var g = T6.bySlot(sections), SLOTS = SL(), si = SLOTS.indexOf(x.place), list = g[x.place], k2 = list.indexOf(x), up = act === 'up';
      if (up ? k2 > 0 : k2 < list.length - 1) { list.splice(k2, 1); list.splice(k2 + (up ? -1 : 1), 0, x); }
      else {
        var ns = SLOTS[si + (up ? -1 : 1)]; if (!ns) return;
        list.splice(k2, 1); x.place = ns;
        if (up) g[ns].push(x); else g[ns].unshift(x);
      }
      var touched = [];
      SL().forEach(function (s) { g[s].forEach(function (y, n) { if (y.sort !== n || y === x) { y.sort = n; touched.push(y); } }); });
      await save(Promise.all(touched.map(function (y) { return sb.from('sections').update({ sort: y.sort, place: y.place }).eq('id', y.id); })).then(function (rs) { return rs.find(function (r) { return r.error; }) || {}; }), 'Moved.');
      renderSections();
      var moved = document.querySelector('[data-sid="' + x.id + '"]'); if (moved) moved.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    } else if (act === 'additem') {
      x.items.push(c.fresh(x.items.length + 1)); await saveItems(x, 'Added.');
    } else if (act === 'i-nophoto') {
      x.items[k].photo = ''; await saveItems(x, 'Photo removed.');
    } else if (act === 'i-del') {
      if (!armed(b, 'Tap to delete')) return;
      x.items.splice(k, 1); await saveItems(x, 'Deleted.');
    } else if (act === 'i-left' || act === 'i-right') {
      var m = k + (act === 'i-left' ? -1 : 1); if (m < 0 || m >= x.items.length) return;
      var it = x.items.splice(k, 1)[0]; x.items.splice(m, 0, it); await saveItems(x, 'Moved.');
    } else if (act === 'addblock') {
      var d = BLOCKS.find(function (z) { return z.type === b.dataset.type; });
      x.blocks.push(Object.assign({ type: d.type }, JSON.parse(JSON.stringify(d.fresh))));
      await saveBlocks(x, d.name + ' added.');
      renderSections();
      var nb = document.querySelector('[data-sid="' + x.id + '"] [data-bi="' + (x.blocks.length - 1) + '"]');
      if (nb) { nb.scrollIntoView({ block: 'center' }); var t = nb.querySelector('[data-bf]'); if (t && d.type !== 'photo') { t.focus(); document.execCommand('selectAll', false, null); } }
      return;
    } else if (act === 'b-del') {
      if (!armed(b, 'Tap to delete')) return;
      x.blocks.splice(bk, 1); await saveBlocks(x, 'Block deleted.');
    } else if (act === 'b-up' || act === 'b-down') {
      var bm = bk + (act === 'b-up' ? -1 : 1); if (bm < 0 || bm >= x.blocks.length) return;
      var blk = x.blocks.splice(bk, 1)[0]; x.blocks.splice(bm, 0, blk); await saveBlocks(x, 'Moved.');
    }
    renderSections();
  });
  async function addSection(btn) {
    var at = btn.dataset.ins.split(':'), place = at[0], k = +at[1];
    var L = await pickLayout(null); if (!L) return;
    var list = T6.bySlot(sections)[place];
    var row = Object.assign({ id: uuid(), photo_url: '', status: 'draft', layout: L, place: place, sort: k, items: itemsFor(L, []), blocks: [] }, SAMPLE[L]);
    list.splice(k, 0, row);
    var shift = list.filter(function (y, n) { if (y === row || y.sort === n) return false; y.sort = n; return true; });
    await save(sb.from('sections').insert(row));
    if (shift.length) await save(Promise.all(shift.map(function (y) { return sb.from('sections').update({ sort: y.sort }).eq('id', y.id); })).then(function (rs) { return rs.find(function (r) { return r.error; }) || {}; }));
    sections.push(row); renderSections();
    var h = secArea.querySelector('[data-sid="' + row.id + '"] [data-sf="heading"],[data-sid="' + row.id + '"] [data-cf="title"]');
    if (h) { h.scrollIntoView({ block: 'center' }); h.focus(); document.execCommand('selectAll', false, null); }
    toast('Added as a draft. Type over the words, add blocks, then tap “Publish to the site”.');
  }

  /* ---------- Built-in sections: move up/down and hide (site_text page_layout) ---------- */
  var BUILTIN = { menu: 'Menu', about: 'Dark quote + about', owners: 'Meet the family', reviews: 'Reviews', facebook: 'Facebook' };
  var pageCss = document.createElement('style');
  pageCss.textContent = [
    '.e-on #home main>section{position:relative}',
    '.e-btools{position:absolute;top:10px;right:10px;z-index:7;display:flex;gap:5px;align-items:center;flex-wrap:wrap;justify-content:flex-end;background:rgba(15,13,13,.86);padding:6px 8px;border-radius:6px;max-width:calc(100% - 20px)}',
    '.e-btools b{font-family:"Archivo Narrow",Arial,sans-serif;font-weight:700;letter-spacing:.1em;text-transform:uppercase;font-size:.68rem;color:#f6f1ea;margin-right:4px}',
    '.e-btools .e-tag{color:#ff8a80;margin:0 4px 0 0}',
    '.e-btools .e-mini{min-height:30px;background:#fffdf9;color:#151212}',
    '.e-btools .e-mini:disabled{opacity:.35}',
    '.e-sec-off>:not(.e-btools){opacity:.38}',
    '.e-sec-off{outline:3px dashed #c8302c;outline-offset:-6px}'
  ].join('\n');
  document.head.appendChild(pageCss);
  function layoutNow() { return T6.state.layout; }
  function renderBuiltinTools() {
    var lay = layoutNow();
    lay.order.forEach(function (id, i) {
      var sec = $(id); if (!sec) return;
      var bar = sec.querySelector(':scope>.e-btools');
      if (!bar) { bar = document.createElement('div'); bar.className = 'e-btools'; bar.setAttribute('data-bid', id); sec.insertBefore(bar, sec.firstChild); }
      var off = lay.hidden.indexOf(id) > -1;
      bar.innerHTML = '<b>' + BUILTIN[id] + '</b>' + (off ? '<span class="e-tag">Hidden · only admins see this</span>' : '') +
        '<button class="e-mini" type="button" data-bact="up"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move ' + BUILTIN[id] + ' up">↑</button>' +
        '<button class="e-mini" type="button" data-bact="down"' + (i === lay.order.length - 1 ? ' disabled' : '') + ' aria-label="Move ' + BUILTIN[id] + ' down">↓</button>' +
        '<button class="e-mini" type="button" data-bact="toggle">' + (off ? 'Show section' : 'Hide section') + '</button>';
    });
  }
  document.querySelector('#home main').addEventListener('click', async function (e) {
    var b = e.target.closest('.e-btools button[data-bact]'); if (!b) return;
    var id = b.closest('.e-btools').getAttribute('data-bid'), lay = JSON.parse(JSON.stringify(layoutNow())), act = b.dataset.bact, msg;
    if (act === 'toggle') {
      var off = lay.hidden.indexOf(id) > -1;
      lay.hidden = off ? lay.hidden.filter(function (x) { return x !== id; }) : lay.hidden.concat(id);
      msg = off ? BUILTIN[id] + ' is back on the site.' : BUILTIN[id] + ' is hidden. Tap “Show section” to bring it back.';
    } else {
      var i = lay.order.indexOf(id), j = i + (act === 'up' ? -1 : 1); if (j < 0 || j >= lay.order.length) return;
      lay.order.splice(i, 1); lay.order.splice(j, 0, id); msg = 'Moved.';
    }
    await save(sb.from('site_text').update({ value: JSON.stringify(lay) }).eq('key', 'page_layout'), msg);
    text.page_layout = JSON.stringify(lay);
    T6.applyLayout(lay); renderBuiltinTools(); renderSections();
    if (act !== 'toggle') $(id).scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  /* ---------- Reviews ---------- */
  var rvList = $('rvList'), rvForm = $('rvForm');
  rvForm.classList.add('e-locked');
  $('rvThanks').hidden = false;
  rvForm.insertAdjacentHTML('beforeend', '<p class="e-note">The form is switched off while you edit. The line above is what people see after they send a review.</p>');
  T6.rvShow();
  $('rvCarousel').insertAdjacentHTML('beforebegin', '<div class="e-tools" style="margin:0 0 16px"><button class="e-btn red" type="button" id="eAddRv">+ Add a review</button>' +
    '<a class="e-btn" id="eRvInbox" href="admin/#settings" style="color:#151212;border-color:rgba(21,18,18,.35);background:#fffdf9">Review inbox</a></div>');
  $('eRvInbox').addEventListener('click', function () { try { localStorage.setItem('t6tab', 'reviews'); } catch (e) {} });
  // The public form is a draft until it's published (site_text reviews_form_live).
  var formLive = false;
  rvForm.insertAdjacentHTML('afterbegin', '<div class="e-tools" id="eRvFormBar" style="justify-content:center"></div>');
  function renderFormBar() {
    rvForm.classList.toggle('e-draft', !formLive);
    $('eRvFormBar').innerHTML = formLive
      ? '<span class="e-tag">Form is live on the site</span><button class="e-mini" type="button" id="eRvFormToggle">Back to draft</button>'
      : '<span class="e-tag">Draft · only admins see this form</span><button class="e-mini" type="button" id="eRvFormToggle">Publish the form</button>';
  }
  sb.from('site_text').select('value').eq('key', 'reviews_form_live').then(function (r) { formLive = !!(r.data && r.data[0] && String(r.data[0].value).trim() === '1'); renderFormBar(); });
  renderFormBar();
  rvForm.addEventListener('click', async function (e) {
    if (!e.target.closest('#eRvFormToggle')) return;
    formLive = !formLive;
    await save(sb.from('site_text').update({ value: formLive ? '1' : '0' }).eq('key', 'reviews_form_live'),
      formLive ? 'Published. People can now send reviews from the site.' : 'Back to draft. The form is hidden from the site.');
    T6.state.rvForm = formLive; renderFormBar();
  });
  var order = { pending: 0, approved: 1, hidden: 2 };
  function renderReviews() {
    var list = reviews.slice().sort(function (a, c) { return order[a.status] - order[c.status] || (a.created_at < c.created_at ? 1 : -1); });
    $('rvCarousel').hidden = false; T6.rvShow();
    rvList.innerHTML = list.map(function (r) {
      var html = T6.reviewHTML(Object.assign({}, r, { event: r.event || ' ' }));
      var tag = r.status === 'pending' ? '<span class="e-tag">Waiting for approval</span>' : r.status === 'hidden' ? '<span class="e-tag">Hidden</span>' : '<span class="e-tag">On the site</span>';
      var stars = '<select data-ract="stars" aria-label="Stars">' + [5, 4, 3, 2, 1].map(function (n) { return '<option value="' + n + '"' + (n === r.stars ? ' selected' : '') + '>' + n + ' ★</option>'; }).join('') + '</select>';
      var btns = '<div class="e-tools">' + tag + stars +
        (r.status !== 'approved' ? '<button class="e-mini" type="button" data-ract="approve">' + (r.status === 'pending' ? 'Approve' : 'Show') + '</button>' : '<button class="e-mini" type="button" data-ract="hide">Hide</button>') +
        '<button class="e-mini danger" type="button" data-ract="delete">Delete</button></div>';
      return html.replace('class="rv-card"', 'class="rv-card' + (r.status === 'pending' ? ' e-pending' : r.status === 'hidden' ? ' e-off' : '') + '"').replace(/<\/figure>$/, btns + '</figure>');
    }).join('') || '<p class="e-note">No reviews yet. Ones people send from the form below show up here for you to approve.</p>';
    rvList.querySelectorAll('[data-rf]').forEach(function (el) {
      var f = el.getAttribute('data-rf');
      el.setAttribute('data-ph', f === 'event' ? 'What we cooked for' : f === 'name' ? 'Name' : 'Review');
      if (f === 'event' && !el.textContent.trim()) el.textContent = '';
      editable(el, f === 'body');
    });
  }
  function rvOf(el) { var c = el.closest('[data-rid]'); return c && reviews.find(function (x) { return x.id === c.getAttribute('data-rid'); }); }
  rvList.addEventListener('focusout', function (e) {
    var el = e.target, f = el.getAttribute && el.getAttribute('data-rf'); if (!f) return;
    var r = rvOf(el); if (!r) return;
    var v = f === 'body' ? readText(el) : el.textContent.trim();
    if (v === (r[f] || '')) return;
    if ((f === 'name' || f === 'body') && !v) { el.innerHTML = T6.rich(r[f]); return toast('A review needs a name and some words.', true); }
    r[f] = v; var patch = {}; patch[f] = v;
    save(sb.from('reviews').update(patch).eq('id', r.id), 'Saved.');
  });
  rvList.addEventListener('change', function (e) {
    if (e.target.dataset.ract !== 'stars') return;
    var r = rvOf(e.target); r.stars = Number(e.target.value);
    save(sb.from('reviews').update({ stars: r.stars }).eq('id', r.id), 'Saved.').then(renderReviews);
  });
  rvList.addEventListener('click', async function (e) {
    var b = e.target.closest('button[data-ract]'); if (!b) return;
    var r = rvOf(b), act = b.dataset.ract;
    if (act === 'delete') {
      if (!armed(b, 'Tap to delete')) return;
      await save(sb.from('reviews').delete().eq('id', r.id), 'Review deleted.');
      reviews = reviews.filter(function (x) { return x !== r; });
    } else {
      r.status = act === 'approve' ? 'approved' : 'hidden';
      await save(sb.from('reviews').update({ status: r.status }).eq('id', r.id), act === 'approve' ? 'Approved. It’s on the site now.' : 'Hidden from the site.');
    }
    renderReviews();
  });
  $('eAddRv').addEventListener('click', async function () {
    var row = { id: uuid(), name: 'Customer name', event: '', body: 'Paste or type the review here.', stars: 5, status: 'pending', source: 'admin', created_at: new Date().toISOString() };
    await save(sb.from('reviews').insert(row));
    reviews.unshift(row); renderReviews();
    var el = rvList.querySelector('[data-rid="' + row.id + '"] [data-rf="body"]');
    if (el) { el.focus(); document.execCommand('selectAll', false, null); }
    toast('Type the review and the name, then tap Approve.');
  });
})();
