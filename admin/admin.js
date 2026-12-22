/* Proford website manager (no dependencies) */
(function () {
  'use strict';

  // ---------- helpers ----------
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') el.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] === true) el.setAttribute(k, '');
      else if (attrs[k] !== false && attrs[k] != null) el.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function api(method, url, body, isForm) {
    var opts = { method: method, credentials: 'same-origin', headers: { 'X-Requested-With': 'proford-admin' } };
    if (body && !isForm) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    if (isForm) opts.body = body;
    return fetch('/admin/api' + url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && url !== '/login') showLogin();
        if (!r.ok) throw new Error(j.error || 'Something went wrong.');
        return j;
      });
    });
  }
  var toastTimer;
  function toast(msg, err) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (err ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast' + (err ? ' err' : ''); }, 3200);
  }
  function get(obj, path) { return path.split('.').reduce(function (o, k) { return o == null ? o : o[k]; }, obj); }
  function set(obj, path, val) {
    var ks = path.split('.'), last = ks.pop();
    ks.reduce(function (o, k) { return (o[k] = o[k] || {}); }, obj)[last] = val;
  }

  // ---------- state ----------
  var content = null, dirty = false, current = 'company', leadsCache = [];
  function markDirty() {
    if (TABS[current] && TABS[current].noSave) return;
    dirty = true;
    $('#save').disabled = false;
    $('#save-state').textContent = 'Unsaved changes';
    $('#save-state').className = 'save-state dirty';
  }
  function markClean(text) {
    dirty = false;
    $('#save').disabled = true;
    $('#save-state').textContent = text || '';
    $('#save-state').className = 'save-state';
  }
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // ---------- field builders ----------
  // Every builder reads/writes into `obj` at `key` and calls markDirty on change.
  function fieldWrap(label, help, control) {
    return h('div', { class: 'field' }, [h('label', { text: label }), help ? h('div', { class: 'help', text: help }) : null, control]);
  }
  function text(obj, key, label, help, opts) {
    opts = opts || {};
    var input = h(opts.multiline ? 'textarea' : 'input', { type: opts.multiline ? null : (opts.type || 'text'), rows: opts.rows || (opts.multiline ? 4 : null) });
    input.value = get(obj, key) == null ? '' : get(obj, key);
    input.addEventListener('input', function () { set(obj, key, input.value); markDirty(); if (opts.onInput) opts.onInput(input.value); });
    return fieldWrap(label, help, input);
  }
  function check(obj, key, label) {
    var input = h('input', { type: 'checkbox' });
    input.checked = get(obj, key) !== false;
    input.addEventListener('change', function () { set(obj, key, input.checked); markDirty(); });
    return h('label', { class: 'check' }, [input, label]);
  }
  function image(obj, key, label, help, onChange) {
    var img = h('img', { src: get(obj, key) || '', alt: '' });
    var name = h('small', { text: get(obj, key) || 'No image' });
    var file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif', hidden: true });
    var btn = h('button', { type: 'button', class: 'btn small', text: 'Upload new image', onclick: function () { file.click(); } });
    file.addEventListener('change', function () {
      if (!file.files[0]) return;
      var fd = new FormData();
      fd.append('image', file.files[0]);
      btn.disabled = true; btn.textContent = 'Uploading...';
      api('POST', '/upload', fd, true).then(function (r) {
        set(obj, key, r.url); img.src = r.url; name.textContent = r.url; markDirty();
        if (onChange) onChange(r.url);
        toast('Image uploaded. Click "Save changes" to publish it.');
      }).catch(function (e) { toast(e.message, true); })
        .then(function () { btn.disabled = false; btn.textContent = 'Upload new image'; file.value = ''; });
    });
    return fieldWrap(label, help, h('div', { class: 'img-pick' }, [img, h('div', { class: 'img-actions' }, [btn, name, file])]));
  }
  function iconBtn(label, symbol, fn, cls) {
    return h('button', { type: 'button', class: 'icon-btn' + (cls ? ' ' + cls : ''), title: label, 'aria-label': label, text: symbol, onclick: fn });
  }
  function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return false; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; return true; }

  // A list of plain text lines (phones, checklist items, ...)
  function stringList(obj, key, label, help, addLabel, multiline) {
    if (!Array.isArray(get(obj, key))) set(obj, key, []);
    var arr = get(obj, key);
    var box = h('div', { class: 'list' });
    function draw() {
      box.innerHTML = '';
      arr.forEach(function (v, i) {
        var input = h(multiline ? 'textarea' : 'input', { type: multiline ? null : 'text', rows: multiline ? 3 : null });
        input.value = v;
        input.addEventListener('input', function () { arr[i] = input.value; markDirty(); });
        box.appendChild(h('div', { class: 'list-row' }, [input,
          iconBtn('Move up', '\u2191', function () { if (move(arr, i, -1)) { markDirty(); draw(); } }),
          iconBtn('Move down', '\u2193', function () { if (move(arr, i, 1)) { markDirty(); draw(); } }),
          iconBtn('Remove', '\u00d7', function () { arr.splice(i, 1); markDirty(); draw(); }, 'del')]));
      });
    }
    draw();
    var add = h('button', { type: 'button', class: 'btn small add', text: '+ ' + addLabel, onclick: function () { arr.push(''); markDirty(); draw(); box.lastChild.firstChild.focus(); } });
    return h('div', { class: 'field' }, [h('div', { class: 'lbl', text: label }), help ? h('div', { class: 'help', text: help }) : null, box, add]);
  }

  // A list of small objects, each edited with a few text fields
  function objectList(obj, key, label, fields, addLabel, blank) {
    var arr = get(obj, key);
    var box = h('div');
    function draw() {
      box.innerHTML = '';
      arr.forEach(function (item, i) {
        var row = h('div', { class: 'list-row', style: 'margin-bottom:10px' });
        var cols = h('div', { class: 'grid2', style: 'flex:1' });
        fields.forEach(function (f) { cols.appendChild(text(item, f.key, f.label, f.help, { multiline: f.multiline, rows: 2 })); });
        row.appendChild(cols);
        row.appendChild(h('div', { style: 'display:grid;gap:4px;padding-top:24px' }, [
          iconBtn('Move up', '\u2191', function () { if (move(arr, i, -1)) { markDirty(); draw(); } }),
          iconBtn('Move down', '\u2193', function () { if (move(arr, i, 1)) { markDirty(); draw(); } }),
          iconBtn('Remove', '\u00d7', function () { arr.splice(i, 1); markDirty(); draw(); }, 'del')]));
        box.appendChild(row);
      });
    }
    draw();
    return h('div', { class: 'field' }, [h('div', { class: 'lbl', text: label }), box,
      h('button', { type: 'button', class: 'btn small add', text: '+ ' + addLabel, onclick: function () { arr.push(JSON.parse(JSON.stringify(blank))); markDirty(); draw(); } })]);
  }
  function card(title, kids) { return h('div', { class: 'card' }, [title ? h('h3', { text: title }) : null].concat(kids)); }
  function grid(kids) { return h('div', { class: 'grid2' }, kids); }

  // ---------- tabs ----------
  var TABS = {
    company: { label: 'Company details', intro: 'Name, phone numbers, email and address. These appear in the top bar, contact section and footer.', render: function (c) {
      var co = c.company;
      return [
        card('Business name', [grid([text(co, 'nameBold', 'Name (bold part)', 'Shown in the logo text, e.g. "Proford"'), text(co, 'nameLight', 'Name (light part)', 'e.g. "Enterprise LLC"')]),
          text(co, 'legalName', 'Full company name', 'Used in the address, copyright line and page titles'),
          image(co, 'logo', 'Logo emblem', 'A square PNG with a transparent background works best.')]),
        card('Contact details', [stringList(co, 'phones', 'Phone numbers', 'Each number becomes a tap-to-call link.', 'Add phone number'),
          grid([text(co, 'email', 'Email address', null, { type: 'email' }), text(co, 'website', 'Website address', 'Shown as written, e.g. www.profordusa.com')]),
          stringList(co, 'addressLines', 'Office address', 'One line per row.', 'Add address line')]),
        card('Footer', [text(co, 'footerBlurb', 'Short description under the logo', null, { multiline: true, rows: 2 }),
          grid([text(c.footer, 'creditText', 'Credit text'), text(c.footer, 'creditName', 'Credit link name')]),
          text(c.footer, 'creditUrl', 'Credit link address', null, { type: 'url' })]),
        card('Search engines (Google)', [text(c.seo, 'title', 'Page title', 'Shown in the browser tab and Google results. Keep it under about 65 characters.'),
          text(c.seo, 'description', 'Page description', 'Shown under the title in Google results. About 150 characters.', { multiline: true, rows: 3 }),
          image(c.seo, 'shareImage', 'Share image', 'Shown when the site link is shared on social media or WhatsApp.')])
      ];
    } },
    home: { label: 'Home banner', intro: 'The large photo section at the top of the page.', render: function (c) {
      var x = c.hero;
      return [
        card(null, [text(x, 'eyebrow', 'Small line above the headline'),
          text(x, 'title', 'Headline', 'Press Enter to start a new line.', { multiline: true, rows: 2 }),
          text(x, 'lead', 'Intro paragraph', null, { multiline: true }),
          grid([text(x, 'primaryButton', 'Main button text'), text(x, 'secondaryButton', 'Second button text')]),
          image(x, 'image', 'Background photo', 'Use a wide landscape photo, at least 1600 pixels wide.')]),
        card('Highlight numbers', [objectList(x, 'facts', 'Shown along the bottom of the banner', [
          { key: 'value', label: 'Number', help: 'Type {services} to show the number of services automatically.' }, { key: 'label', label: 'Text' }], 'Add highlight', { value: '', label: '' })])
      ];
    } },
    about: { label: 'About us', intro: 'Company story, the CEO card and company values.', render: function (c) {
      var a = c.about;
      return [
        card('Company story', [text(a, 'eyebrow', 'Section label'), text(a, 'heading', 'Heading'),
          stringList(a, 'paragraphs', 'Paragraphs', null, 'Add paragraph', true),
          stringList(a, 'checklist', 'Checklist points', null, 'Add point')]),
        card('CEO', [grid([text(a.ceo, 'name', 'Name'), text(a.ceo, 'title', 'Job title')]),
          image(a.ceo, 'photo', 'Photo', 'A square photo works best.'),
          text(a.ceo, 'bio', 'Short bio', null, { multiline: true }),
          text(a.ceo, 'quote', 'Quote', 'Leave empty to hide the quote.', { multiline: true, rows: 2 })]),
        card('Our values', [objectList(a, 'values', 'Four short boxes under the CEO card', [{ key: 'title', label: 'Title' }, { key: 'text', label: 'Text', multiline: true }], 'Add value', { title: '', text: '' })]),
        card('Photo band below About', [text(c.band, 'quote', 'Big line'), text(c.band, 'sub', 'Small line'), image(c.band, 'image', 'Background photo')])
      ];
    } },
    services: { label: 'Services', intro: 'Add, edit, hide or reorder services. Each service automatically gets its own card, a "Read more" pop-up, a "Get a Free Quote" button, a choice in the contact form and a line in the footer.', render: function (c) {
      var s = c.services, items = s.items;
      var list = h('div');
      function blank() { return { title: 'New service', image: '/images/hero-estate.jpg', imageAlt: '', summary: '', details: '', includes: [], visible: true }; }
      function draw(openIndex) {
        list.innerHTML = '';
        items.forEach(function (it, i) {
          var thumb = h('img', { class: 'thumb', src: it.image || '', alt: '' });
          var title = h('span', { class: 'title', text: it.title || 'Untitled service' });
          var tag = h('span', { class: 'tag', text: it.visible === false ? 'Hidden' : 'Live' });
          var body = h('div', { class: 'item-body' }, [
            text(it, 'title', 'Service name', 'Also used in the contact form and footer.', { onInput: function (v) { title.textContent = v || 'Untitled service'; } }),
            text(it, 'summary', 'Short description (on the card)', null, { multiline: true, rows: 3 }),
            text(it, 'details', 'Longer description (in "Read more")', null, { multiline: true, rows: 3 }),
            stringList(it, 'includes', 'What\u2019s included (in "Read more")', null, 'Add item'),
            image(it, 'image', 'Photo', 'A landscape photo works best.', function (u) { thumb.src = u; }),
            text(it, 'imageAlt', 'Photo description', 'For screen readers and Google, e.g. "Crew pressure washing a driveway".'),
            check(it, 'visible', 'Show this service on the website'),
            h('div', { style: 'display:flex;justify-content:flex-end;margin-bottom:10px' }, [h('button', { type: 'button', class: 'btn small danger', text: 'Delete service', onclick: function () {
              if (!confirm('Delete "' + (it.title || 'this service') + '"? It is removed from the website when you click Save changes.')) return;
              items.splice(i, 1); markDirty(); draw();
            } })])
          ]);
          body.querySelector('input[type=checkbox]').addEventListener('change', function (e) { tag.textContent = e.target.checked ? 'Live' : 'Hidden'; });
          var el = h('div', { class: 'item' + (i === openIndex ? '' : ' collapsed') }, [
            h('div', { class: 'item-head', onclick: function (e) { if (!e.target.closest('button')) el.classList.toggle('collapsed'); } }, [
              thumb, title, tag,
              iconBtn('Move up', '\u2191', function () { if (move(items, i, -1)) { markDirty(); draw(); } }),
              iconBtn('Move down', '\u2193', function () { if (move(items, i, 1)) { markDirty(); draw(); } })]),
            body]);
          list.appendChild(el);
        });
      }
      draw();
      return [
        card('Section heading', [text(s, 'eyebrow', 'Section label'), text(s, 'heading', 'Heading'), text(s, 'intro', 'Intro text', null, { multiline: true, rows: 2 })]),
        card('Services', [h('p', { class: 'help', style: 'margin-top:-6px;color:#667085', text: 'Click a service to open it.' }), list,
          h('button', { type: 'button', class: 'btn primary add', text: '+ Add a new service', onclick: function () { items.push(blank()); markDirty(); draw(items.length - 1); list.lastChild.scrollIntoView({ behavior: 'smooth', block: 'center' }); list.lastChild.querySelector('input').select(); } })]),
        card('How it works', [text(c.process, 'heading', 'Heading'), objectList(c.process, 'steps', 'Steps', [{ key: 'title', label: 'Step' }, { key: 'text', label: 'Text', multiline: true }], 'Add step', { title: '', text: '' })])
      ];
    } },
    offer: { label: 'Special offer', intro: 'The photo band with the new-customer offer.', render: function (c) {
      var o = c.offer;
      return [card(null, [check(o, 'show', 'Show the offer band'), text(o, 'eyebrow', 'Small line'), text(o, 'heading', 'Headline'), text(o, 'text', 'Text'), text(o, 'button', 'Button text'), image(o, 'image', 'Background photo')])];
    } },
    contact: { label: 'Contact & form', intro: 'Contact section text and where form requests are emailed. The "Service needed" choices are built from your Services list automatically.', render: function (c) {
      var x = c.contact;
      return [
        card('Contact section', [text(x, 'eyebrow', 'Section label'), text(x, 'heading', 'Heading'), text(x, 'text', 'Intro text', null, { multiline: true, rows: 2 }),
          check(x, 'showMap', 'Show the Google map'), text(x, 'mapAddress', 'Map address')]),
        card('Contact form', [text(x, 'formHeading', 'Form heading'),
          text(x, 'formEmail', 'Send form requests to this email', 'After changing it, send one test request and click "Activate Form" in the email FormSubmit sends. Every request is also saved under Form requests.', { type: 'email' }),
          text(x, 'otherOption', 'Extra choice at the end of the service list', 'Leave empty to hide it.'),
          text(x, 'successMessage', 'Thank-you message'), text(x, 'note', 'Small print under the button')])
      ];
    } },
    leads: { label: 'Form requests', noSave: true, intro: 'Every request sent through the contact form, newest first.', render: function () {
      var wrap = h('div'), listEl = h('div');
      var search = h('input', { type: 'text', placeholder: 'Search name, email, service...' });
      var filter = h('select', {}, [h('option', { value: '', text: 'All' }), h('option', { value: 'new', text: 'New' }), h('option', { value: 'contacted', text: 'Contacted' }), h('option', { value: 'done', text: 'Done' })]);
      function draw() {
        var q = search.value.toLowerCase(), f = filter.value;
        var shown = leadsCache.filter(function (l) {
          return (!f || l.status === f) && (!q || [l.name, l.email, l.phone, l.service, l.message].join(' ').toLowerCase().indexOf(q) > -1);
        });
        listEl.innerHTML = '';
        if (!shown.length) listEl.appendChild(h('p', { class: 'empty', text: leadsCache.length ? 'No requests match.' : 'No form requests yet.' }));
        shown.forEach(function (l) {
          var status = h('select', {}, ['new', 'contacted', 'done'].map(function (s) { return h('option', { value: s, text: s[0].toUpperCase() + s.slice(1), selected: l.status === s }); }));
          var el = h('div', { class: 'lead status-' + l.status }, [
            h('div', { class: 'lead-top' }, [h('div', {}, [h('h4', { text: l.name }), h('div', { class: 'meta', text: (l.service || 'No service chosen') })]),
              h('div', { class: 'meta', text: new Date(l.date).toLocaleString() })]),
            h('p', { class: 'msg', text: l.message }),
            h('div', { class: 'lead-actions' }, [
              h('a', { class: 'btn small', href: 'mailto:' + l.email, text: l.email }),
              l.phone ? h('a', { class: 'btn small', href: 'tel:' + l.phone.replace(/[^\d+]/g, ''), text: l.phone }) : null,
              status,
              h('button', { type: 'button', class: 'btn small danger', text: 'Delete', onclick: function () {
                if (!confirm('Delete this request from ' + l.name + '?')) return;
                api('DELETE', '/leads/' + l.id).then(function () { leadsCache = leadsCache.filter(function (x) { return x.id !== l.id; }); draw(); updateCount(); });
              } })])
          ]);
          status.addEventListener('change', function () {
            api('PATCH', '/leads/' + l.id, { status: status.value }).then(function () { l.status = status.value; el.className = 'lead status-' + l.status; updateCount(); toast('Saved'); })
              .catch(function (e) { toast(e.message, true); });
          });
          listEl.appendChild(el);
        });
      }
      search.addEventListener('input', draw); filter.addEventListener('change', draw);
      wrap.appendChild(h('div', { class: 'leads-tools' }, [search, filter, h('a', { class: 'btn small', href: '/admin/api/leads.csv', text: 'Download as spreadsheet (CSV)' })]));
      wrap.appendChild(listEl);
      listEl.appendChild(h('p', { class: 'empty', text: 'Loading...' }));
      loadLeads().then(draw);
      return [wrap];
    } },
    account: { label: 'Login & password', noSave: true, intro: 'Change the username or password used to log in here.', render: function () {
      var f = { user: '', current: '', next: '', again: '' };
      var box = card(null, [text(f, 'user', 'New username (optional)', 'Leave empty to keep the current one.'),
        text(f, 'current', 'Current password', null, { type: 'password' }),
        grid([text(f, 'next', 'New password', 'At least 10 characters.', { type: 'password' }), text(f, 'again', 'Repeat new password', null, { type: 'password' })]),
        h('button', { type: 'button', class: 'btn primary', text: 'Change password', onclick: function () {
          if (f.next !== f.again) return toast('The new passwords do not match.', true);
          api('POST', '/password', { user: f.user, current: f.current, next: f.next }).then(function () { toast('Password changed. Please log in again.'); setTimeout(showLogin, 1200); })
            .catch(function (e) { toast(e.message, true); });
        } })]);
      return [box];
    } }
  };

  function loadLeads() { return api('GET', '/leads').then(function (l) { leadsCache = l; updateCount(); }).catch(function () {}); }
  function updateCount() {
    var n = leadsCache.filter(function (l) { return l.status === 'new'; }).length;
    var b = $('#tabs [data-tab=leads] .count');
    b.textContent = n; b.hidden = !n;
  }

  function buildTabs() {
    var nav = $('#tabs');
    nav.innerHTML = '';
    Object.keys(TABS).forEach(function (k) {
      nav.appendChild(h('button', { type: 'button', 'data-tab': k, onclick: function () { show(k); } }, [TABS[k].label, k === 'leads' ? h('span', { class: 'count', hidden: true }) : null]));
    });
  }
  function show(k) {
    current = k;
    var t = TABS[k];
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === k); });
    $('#tab-title').textContent = t.label;
    $('#save').hidden = !!t.noSave;
    $('#save-state').hidden = !!t.noSave;
    var panel = $('#panel');
    panel.innerHTML = '';
    panel.appendChild(h('p', { class: 'intro', text: t.intro }));
    t.render(content).forEach(function (el) { panel.appendChild(el); });
    $('#app').classList.remove('nav-open');
    window.scrollTo(0, 0);
  }

  function save() {
    var btn = $('#save');
    btn.disabled = true; btn.textContent = 'Saving...';
    // tidy: drop empty list entries
    var c = content;
    ['phones', 'addressLines'].forEach(function (k) { c.company[k] = c.company[k].filter(function (v) { return String(v).trim(); }); });
    ['paragraphs', 'checklist'].forEach(function (k) { c.about[k] = c.about[k].filter(function (v) { return String(v).trim(); }); });
    c.services.items.forEach(function (s) { s.includes = (s.includes || []).filter(function (v) { return String(v).trim(); }); s.title = String(s.title || '').trim() || 'Untitled service'; });
    api('PUT', '/content', c).then(function () {
      markClean('Saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
      toast('Saved. The website is updated.');
    }).catch(function (e) { toast(e.message, true); btn.disabled = false; })
      .then(function () { btn.textContent = 'Save changes'; });
  }

  // ---------- login / boot ----------
  function showLogin() {
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#login-form [name=user]').focus();
  }
  function boot() {
    api('GET', '/content').then(function (c) {
      content = c;
      $('#login').hidden = true;
      $('#app').hidden = false;
      buildTabs();
      show(current);
      markClean();
      loadLeads();
    }).catch(function () {});
  }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, err = $('.login-error');
    err.textContent = '';
    api('POST', '/login', { user: f.user.value, password: f.password.value }).then(function () { f.password.value = ''; boot(); })
      .catch(function (x) { err.textContent = x.message; });
  });
  $('#logout').addEventListener('click', function () {
    if (dirty && !confirm('You have unsaved changes. Log out anyway?')) return;
    dirty = false;
    api('POST', '/logout').then(showLogin);
  });
  $('#save').addEventListener('click', save);
  $('#menu-btn').addEventListener('click', function () { $('#app').classList.toggle('nav-open'); });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (dirty) save(); }
  });

  api('GET', '/session').then(function (s) { if (s.authed) boot(); else showLogin(); }).catch(showLogin);
})();
