/* Мұғалім бөлімі: оқушы дауыстарын жіберу, мұғалімнің тыңдауы және пікір жазуы */
(function () {
  'use strict';
  var C = window.TCFG || {};
  function url(path) { return C.db + '/' + C.root + '/' + path + '.json'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function jget(path) { return fetch(url(path)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function jput(path, v) { return fetch(url(path), { method: 'PUT', body: JSON.stringify(v) }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function jdel(path) { return fetch(url(path), { method: 'DELETE' }).then(function (r) { if (!r.ok) throw new Error(r.status); }); }
  function sha(str) {
    if (!window.crypto || !crypto.subtle) return Promise.reject(new Error('nocrypto'));
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    });
  }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ештеңе */ } }
  function fmtDate(t) { var d = new Date(t), p = function (n) { return (n < 10 ? '0' : '') + n; }; return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function blobToB64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result).split(',')[1] || ''); };
      fr.onerror = rej; fr.readAsDataURL(blob);
    });
  }
  function b64ToUrl(b64, mime) {
    var bin = atob(b64), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([u], { type: mime || 'audio/webm' }));
  }

  var LOCK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10.5" width="16" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.4" fill="currentColor"/></svg>';

  /* ---------- оң жақтағы құлып батырмасы ---------- */
  function lockBtn() { return '<a class="tlock" href="#/teacher" aria-label="Мұғалімге">' + LOCK + '<span>Мұғалімге</span></a>'; }

  /* ---------- оқушы жағы ---------- */
  function sendCardHtml(p, st) {
    var name = lsGet('ak_name', '');
    return '<div class="tsend"><h3>👩‍🏫 Мұғалімге жіберу</h3>' +
      '<p class="muted">Жазбаңыз ұнаса, мұғалімге жіберіңіз. Мұғалім тыңдап, пікір жазады.</p>' +
      '<input id="tname" class="tin" type="text" maxlength="40" placeholder="Атың-жөнің (мысалы: Айдана, 6-сынып)" value="' + esc(name) + '">' +
      '<div class="row"><button class="btn" data-tsend="' + esc(p.id) + '">📤 Мұғалімге жіберу</button></div>' +
      (st && st.sendMsg ? '<div class="note ' + (st.sendBad ? 'warn' : '') + '">' + st.sendMsg + '</div>' : '') + '</div>';
  }

  function send(pid, ptitle, blob, st, rerender) {
    var nameEl = document.getElementById('tname'), name = (nameEl && nameEl.value || '').trim();
    if (!name) { st.sendMsg = 'Алдымен атың-жөніңді жаз.'; st.sendBad = true; return rerender(); }
    if (!blob) { st.sendMsg = 'Алдымен дауысыңды жазып алыңыз.'; st.sendBad = true; return rerender(); }
    if (blob.size > 3000000) { st.sendMsg = 'Жазба тым үлкен. Қысқарақ жазып көріңіз.'; st.sendBad = true; return rerender(); }
    lsSet('ak_name', name);
    st.sendMsg = 'Жіберіліп жатыр…'; st.sendBad = false; rerender();
    var id = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    blobToB64(blob).then(function (b64) {
      return jput('audio/' + id, { a: b64, m: blob.type || 'audio/webm' });
    }).then(function () {
      return jput('meta/' + id, { n: name, p: pid, t: ptitle, ts: Date.now(), s: blob.size });
    }).then(function () {
      var my = lsGet('ak_myrecs', []); my.push({ id: id, p: pid }); lsSet('ak_myrecs', my.slice(-60));
      st.sendMsg = '✅ Жіберілді! Мұғалім тыңдап, пікір жазғанда осы жерден көресің.'; st.sendBad = false; rerender();
    }).catch(function () {
      st.sendMsg = 'Жіберілмеді. Интернетті тексеріп, қайта көріңіз. Егер қайталанса, мұғалімге айтыңыз.'; st.sendBad = true; rerender();
    });
  }

  function fbHtml(pid) { return '<div class="tfb" id="tfb" data-pid="' + esc(pid) + '"></div>'; }
  function loadFb(pid) {
    var box = document.getElementById('tfb');
    if (!box) return;
    var mine = lsGet('ak_myrecs', []).filter(function (x) { return x.p === pid; });
    if (!mine.length) { box.innerHTML = ''; return; }
    Promise.all(mine.map(function (x) { return jget('fb/' + x.id).catch(function () { return null; }).then(function (f) { return f && f.x ? f : null; }); })).then(function (list) {
      var h = '';
      list.forEach(function (f) { if (f) h += '<div class="fbitem"><b>👩‍🏫 Мұғалімнің пікірі</b> <small>' + fmtDate(f.ts) + '</small><p>' + esc(f.x) + '</p></div>'; });
      var b = document.getElementById('tfb'); if (b) b.innerHTML = h ? '<div class="card"><h2>💬 Мұғалімнен хабар</h2>' + h + '</div>' : '';
    });
  }

  /* ---------- мұғалім беті ---------- */
  function isIn() { try { return sessionStorage.getItem('ak_teacher') === '1'; } catch (e) { return false; } }

  function loginHtml(msg) {
    return '<div class="wrap"><div class="card tpage"><h2>' + LOCK + ' Мұғалімге арналған бөлім</h2>' +
      '<p class="muted">Кіру үшін парольді енгізіңіз.</p>' +
      '<input id="tpass" class="tin" type="password" placeholder="Пароль" autocomplete="current-password">' +
      '<div class="row"><button class="btn" data-tlogin="1">Кіру</button><a class="btn alt" href="#/">← Басты бет</a></div>' +
      (msg ? '<div class="note warn">' + msg + '</div>' : '') + '</div></div>';
  }
  function pageHtml() {
    return isIn() ? '<div class="wrap"><div class="card tpage"><h2>' + LOCK + ' Оқушылардың жазбалары</h2>' +
      '<div class="row"><button class="btn alt" data-trefresh="1">🔄 Жаңарту</button><button class="btn alt" data-tlogout="1">Шығу</button><a class="btn alt" href="#/">← Басты бет</a></div>' +
      '<div id="tlist" class="tlist"><p class="muted">Жүктелуде…</p></div></div></div>' : loginHtml('');
  }

  function loadList() {
    var box = document.getElementById('tlist'); if (!box) return;
    Promise.all([jget('meta'), jget('fb')]).then(function (r) {
      var meta = r[0] || {}, fb = r[1] || {}, ids = Object.keys(meta).sort(function (a, b) { return meta[b].ts - meta[a].ts; });
      if (!ids.length) { box.innerHTML = '<p class="muted">Әзірге жазба жоқ.</p>'; return; }
      box.innerHTML = ids.map(function (id) {
        var m = meta[id], f = fb[id] || {};
        return '<div class="titem" data-id="' + id + '"><div class="th"><b>' + esc(m.n) + '</b><span>' + esc(m.t) + ' · ' + fmtDate(m.ts) + '</span></div>' +
          '<div class="tplay"><button class="btn alt" data-tplay="' + id + '">▶ Тыңдау</button></div>' +
          '<textarea class="tin" rows="3" placeholder="Оқушыға пікір жазыңыз…" data-tfbtext="' + id + '">' + esc(f.x || '') + '</textarea>' +
          '<div class="row"><button class="btn" data-tsave="' + id + '">💾 Пікірді сақтау</button><button class="btn alt" data-tdel="' + id + '">🗑 Жою</button><span class="tst" data-tst="' + id + '"></span></div></div>';
      }).join('');
    }).catch(function () {
      box.innerHTML = '<div class="note warn">Деректерді жүктей алмадым. Интернетті тексеріңіз.</div>';
    });
  }
  function st(id, t) { var e = document.querySelector('[data-tst="' + id + '"]'); if (e) e.textContent = t; }

  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-tsend],[data-tlogin],[data-tlogout],[data-trefresh],[data-tplay],[data-tsave],[data-tdel]');
    if (!el) return;
    var a = window.AK || {};
    if (el.hasAttribute('data-tsend')) {
      var pid = el.getAttribute('data-tsend'), p = a.poem && a.poem(pid);
      send(pid, p ? p.title : pid, a.blob && a.blob(), a.state(), a.rerender);
    } else if (el.hasAttribute('data-tlogin')) {
      var v = (document.getElementById('tpass') || {}).value || '';
      sha(v).then(function (h) {
        if (h === C.pass) { try { sessionStorage.setItem('ak_teacher', '1'); } catch (x) { /* ештеңе */ } var m = document.querySelector('.main'); render(); }
        else { var app = document.getElementById('tapp'); if (app) app.innerHTML = loginHtml('Пароль дұрыс емес.'); }
      }).catch(function () { var app = document.getElementById('tapp'); if (app) app.innerHTML = loginHtml('Бұл браузерде кіру мүмкін емес. Chrome немесе Safari қолданыңыз.'); });
    } else if (el.hasAttribute('data-tlogout')) { try { sessionStorage.removeItem('ak_teacher'); } catch (x) { /* ештеңе */ } location.hash = '#/';
    } else if (el.hasAttribute('data-trefresh')) loadList();
    else if (el.hasAttribute('data-tplay')) {
      var id = el.getAttribute('data-tplay'), host = el.parentNode;
      el.textContent = 'Жүктелуде…';
      jget('audio/' + id).then(function (d) {
        if (!d || !d.a) throw new Error('empty');
        host.innerHTML = '<audio controls autoplay src="' + b64ToUrl(d.a, d.m) + '"></audio>';
      }).catch(function () { el.textContent = '▶ Тыңдау'; st(id, 'Аудио табылмады'); });
    } else if (el.hasAttribute('data-tsave')) {
      var sid = el.getAttribute('data-tsave'), ta = document.querySelector('[data-tfbtext="' + sid + '"]');
      st(sid, 'Сақталып жатыр…');
      (ta && ta.value.trim() ? jput('fb/' + sid, { x: ta.value.trim(), ts: Date.now() }) : jdel('fb/' + sid))
        .then(function () { st(sid, '✅ Сақталды'); }).catch(function () { st(sid, 'Сақталмады'); });
    } else if (el.hasAttribute('data-tdel')) {
      var did = el.getAttribute('data-tdel');
      if (!confirm('Бұл жазбаны жоясыз ба?')) return;
      Promise.all([jdel('meta/' + did), jdel('audio/' + did), jdel('fb/' + did)]).then(loadList).catch(function () { st(did, 'Жойылмады'); });
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'tpass') { var b = document.querySelector('[data-tlogin]'); if (b) b.click(); }
  });

  function render() {
    var app = document.getElementById('tapp'); if (!app) return;
    app.innerHTML = isIn() ? pageHtml() : loginHtml('');
    if (isIn()) loadList();
  }
  function init() { render(); }
  function pageShell() { return '<div id="tapp"></div>'; }

  window.Teacher = { lockBtn: lockBtn, sendCardHtml: sendCardHtml, fbHtml: fbHtml, loadFb: loadFb, pageShell: pageShell, init: init };
})();
