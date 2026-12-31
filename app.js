/* SMART eRPH — shell aplikasi: log masuk, navigasi, penghala */
(function () {
  'use strict';
  var ERPH = window.ERPH, $ = UI.$, esc = UI.esc, cfg = window.ERPH_CONFIG;
  ERPH.pages = ERPH.pages || {};
  ERPH.S = null;

  var NAV = [
    { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
    { id: 'jadual', label: 'Jadual Waktu', icon: 'calendar' },
    { id: 'rph', label: 'Pengisian RPH', icon: 'edit', guru: true },
    { id: 'pbd', label: 'Rekod Perkembangan Murid', icon: 'clipboard', guru: true },
    { id: 'minggu', label: 'RPH Mengikut Minggu', icon: 'table' },
    { id: 'pengesahan', label: 'Pengesahan Pentadbir', icon: 'shield', role: 'sahkan' },
    { id: 'relief', label: 'Pengurusan Guru Relief', labelGuru: 'Tugas Relief Saya', icon: 'users' },
    { id: 'laporan', label: 'Laporan', icon: 'chart', role: 'reviewer' },
    { id: 'profil', label: 'Profil Saya', icon: 'user' },
    { id: 'tetapan', label: 'Tetapan', icon: 'settings', role: 'admin' }
  ];

  ERPH.isAdmin = function () { return ERPH.S && ERPH.S.user.peranan === 'admin'; };
  ERPH.isReviewer = function () { return ERPH.S && /^(admin|gb|penyelia)$/.test(ERPH.S.user.peranan); };
  /** Melihat semua guru: admin dan Guru Besar. */
  ERPH.lihatSemua = function () { return ERPH.S && !!ERPH.S.user.lihat_semua; };
  /** Mengesahkan RPH: Guru Besar dan GPK, bukan admin sistem. */
  ERPH.bolehSahkan = function () { return ERPH.S && !!ERPH.S.user.boleh_sahkan; };
  /** Akaun admin yang hanya mengurus sistem (tidak mengajar). */
  ERPH.sistem = function () { return ERPH.S && !!ERPH.S.user.sistem; };
  function bolehBuka(n) { return !(n.guru && ERPH.sistem()) && (!n.role || (n.role === 'admin' ? ERPH.isAdmin() : n.role === 'sahkan' ? ERPH.bolehSahkan() : ERPH.isReviewer())); }
  /** Guru aktif, atau (bagi penyemak) guru yang disekat/berpindah yang rekodnya masih ada. */
  ERPH.guruById = function (emel) { return ERPH.S.guru.concat(ERPH.S.guruLama).filter(function (x) { return x.emel === emel; })[0] || null; };
  ERPH.guruNama = function (emel) { var g = ERPH.guruById(emel); return g ? g.nama : emel; };
  ERPH.guruTidakAktif = function (emel) { return ERPH.S.guruLama.some(function (x) { return x.emel === emel; }); };
  /** <option> bagi guru aktif, kemudian guru tidak aktif dalam kumpulan berasingan. */
  ERPH.guruOptions = function (aktif, sel, saya) {
    function o(g) { return '<option value="' + esc(g.emel) + '"' + (g.emel === sel ? ' selected' : '') + '>' + esc(g.nama) + (saya && g.emel === ERPH.S.user.emel ? ' (saya)' : '') + '</option>'; }
    var l = ERPH.S.guruLama;
    return aktif.map(o).join('') + (l.length ? '<optgroup label="Tidak aktif (berpindah)">' + l.map(o).join('') + '</optgroup>' : '');
  };
  ERPH.mingguById = function (id) { return ERPH.S.minggu.filter(function (m) { return m.id === id; })[0] || null; };
  /** Pilihan <option> bagi minggu (terbaharu dahulu). */
  ERPH.weekOptions = function (sel, opt) {
    opt = opt || {};
    var l = ERPH.S.minggu.slice().reverse(), out = '';
    if (opt.semua) out += '<option value="semua"' + (sel === 'semua' ? ' selected' : '') + '>' + esc(opt.semua) + '</option>';
    return out + l.map(function (m) {
      var t = ERPH.S.tertunggak.indexOf(m.id) >= 0;
      return '<option value="' + esc(m.id) + '"' + (m.id === sel ? ' selected' : '') + '>' + esc(UI.minggu(m)) +
        (m.status === 'Tutup' ? (t ? ' — DITUTUP (belum siap)' : ' — Ditutup') : '') + '</option>';
    }).join('');
  };
  ERPH.go = function (hash) { if (location.hash === hash) route(); else location.hash = hash; };
  ERPH.reload = function () { return route(); };
  ERPH.refreshBoot = async function () { await loadBoot(); renderShell(); };
  /** Kemas kini lencana menu daripada data dashboard, tanpa memuat semula semua data. */
  ERPH.lencana = function (kembali, relief) {
    if (kembali === ERPH.S.bilKembali && relief === ERPH.S.bilRelief) return;
    ERPH.S.bilKembali = kembali; ERPH.S.bilRelief = relief; renderShell();
  };
  /** Buka borang RPH dengan butiran sedia diisi (slot jadual atau tugas relief). */
  ERPH.isiRph = function (o) { sessionStorage.setItem('erph_prefill', JSON.stringify(o)); ERPH.go('#/rph'); };
  ERPH.isiRelief = function (l) {
    if (!l.minggu_id) { UI.toast('Tarikh relief ini tiada dalam mana-mana minggu persekolahan. Minta pentadbir menambah minggu itu.', 'err'); return; }
    ERPH.isiRph({ minggu_id: l.minggu_id, tarikh: l.tarikh, masa_mula: l.masa_mula, masa_tamat: l.masa_tamat, subjek: l.subjek, kelas: l.kelas, tahun: ERPH_CORE.util.tahunDariKelas(l.kelas), relief_id: l.id, relief_untuk: l.asal_nama });
  };

  // ----------------------------------------------------------- log masuk
  /** Skrin pemuatan (logo berdenyut) semasa sesi disemak dan data dimuatkan; menggantikan skrin kosong. */
  function showSplash(teks) {
    var L = $('#login'), s = $('#login-load');
    if (!s) {
      s = document.createElement('div'); s.id = 'login-load'; s.setAttribute('role', 'status');
      s.innerHTML = '<div class="titik"><i></i><i></i><i></i></div><span></span>';
      $('.login-card').appendChild(s);
    }
    s.querySelector('span').textContent = teks;
    L.classList.remove('keluar'); L.classList.add('memuat'); L.hidden = false;
  }
  /** Skrin log masuk keluar, aplikasi masuk. */
  function tutupLogin() {
    var L = $('#login');
    if (L.hidden) return;
    L.classList.add('keluar');
    setTimeout(function () {
      if (L.classList.contains('keluar')) { L.hidden = true; L.classList.remove('keluar', 'memuat'); }
    }, 420);
  }
  function showLogin(msg) {
    $('#login').classList.remove('memuat', 'keluar');
    $('#app').hidden = true; $('#login').hidden = false;
    if (msg) UI.goyang($('#login-msg'));
    if (cfg.SEKOLAH_NAMA) { $('#login-sub').textContent = cfg.SEKOLAH_NAMA; document.title = 'SMART eRPH \u00b7 ' + cfg.SEKOLAH_NAMA; }
    $('#login-msg').textContent = msg || '';
    $('#login-msg').style.color = msg ? '#a8322a' : '';
  }
  function wireLogin() {
    $('#btn-google').addEventListener('click', function () {
      UI.run($('#btn-google'), function () { return ERPH.auth.loginGoogle(); }).catch(function (e) { $('#login-msg').style.color = '#a8322a'; $('#login-msg').textContent = e.message; });
    });
    ERPH.onAuthError = function (e) { showLogin(e.message); };
  }

  // ----------------------------------------------------------- bootstrap
  async function loadBoot() {
    var b = await ERPH.api('bootstrap', {});
    // ubah objek sedia ada (bukan ganti) supaya rujukan dalam halaman kekal terkini
    ERPH.S = Object.assign(ERPH.S || {}, {
      user: b.user, tetapan: b.tetapan, minggu: b.minggu, mingguSemasa: b.minggu_semasa, guru: b.guru, kelas: b.kelas,
      jawatan: b.jawatan, subjek: b.subjek, tertunggak: b.tertunggak, hariIni: b.hari_ini, versi: b.versi, cuti: b.cuti || [],
      guruLama: b.guru_lama || [], pdfTertunda: b.pdf_tertunda || [], bilKembali: b.bil_dikembalikan || 0, bilRelief: b.bil_relief || 0
    });
    ERPH.pdfMinggu.jalan();
  }

  function schoolInitials(n) {
    var w = String(n || 'SE').replace(/^(SK|SJK\(?[A-Z]?\)?|SMK|SRK|SK\s)\s+/i, '').split(/\s+/).filter(Boolean);
    return ((w[0] || 'S').charAt(0) + (w[1] || w[0] || 'E').charAt(0)).toUpperCase();
  }

  function renderShell() {
    var S = ERPH.S, t = S.tetapan;
    $('#brand-school').textContent = t.nama_sekolah;
    $('#brand-logo').textContent = schoolInitials(t.nama_sekolah);
    $('#brand-moto').textContent = (t.moto || '').split(',').slice(-1)[0].trim() || t.moto || '';
    $('.semester small').textContent = (t.moto || '').split(',')[0];
    $('.semester').hidden = !t.moto;
    $('#top-sub').textContent = t.nama_sekolah + (t.moto ? ' · ' + t.moto : '');
    document.title = 'SMART eRPH · ' + t.nama_sekolah;
    $('#userchip').innerHTML = UI.avatar(S.user, 'sm') + '<span class="n">' + esc(S.user.nama) + '</span>';
    var tg = S.tertunggak.length, lencana = { rph: tg + S.bilKembali, relief: S.bilRelief };
    var maksud = { rph: [tg ? tg + ' minggu ditutup belum lengkap' : '', S.bilKembali ? S.bilKembali + ' RPH dikembalikan' : ''].filter(Boolean).join(', '), relief: 'RPH relief belum dibuat' };
    $('#nav').innerHTML = NAV.filter(bolehBuka).map(function (n) {
      var lab = n.labelGuru && !ERPH.isReviewer() ? n.labelGuru : n.label;
      return '<a href="#/' + n.id + '" data-nav="' + n.id + '">' + UI.icon(n.icon) + '<span>' + esc(lab) + '</span>' +
        (lencana[n.id] ? '<span class="badge" title="' + esc(maksud[n.id]) + '">' + lencana[n.id] + '</span>' : '') + '</a>';
    }).join('');
    // bar bawah telefon (hanya dalam tema sekolah lain): butang ketiga dan keempat ikut kegunaan akaun
    var bar = document.querySelectorAll('.bawah a');
    if (bar.length >= 4) (ERPH.sistem() ? [['laporan', 'chart', 'Laporan'], ['tetapan', 'settings', 'Tetapan']] : [['rph', 'edit', 'RPH'], ['pbd', 'clipboard', 'PBD']]).forEach(function (b, i) {
      var a = bar[i + 2]; a.setAttribute('href', '#/' + b[0]); a.setAttribute('data-b', b[0]); a.innerHTML = UI.icon(b[1]) + b[2];
    });
    UI.hydrateIcons($('.side-foot'));
    if (KREDIT && !$('#btn-kredit')) {
      var kb = document.createElement('button');
      kb.id = 'btn-kredit'; kb.type = 'button'; kb.className = 'kredit-btn'; kb.innerHTML = UI.icon('heart') + 'Kredit pembangun';
      $('.side-foot').appendChild(kb);
      kb.addEventListener('click', bukaKredit);
    }
    ERPH.hydrateMedia($('#userchip'));
    markNav();
  }
  // ---- kredit pembangun (butang kecil di bawah sidebar). Data dari ERPH_CONFIG.KREDIT dalam config.js; buang KREDIT untuk menyembunyikan butang.
  var KREDIT = cfg.KREDIT || null;
  function bukaKredit() {
    document.body.classList.remove('nav-open');
    var tel = String(KREDIT.telefon || '').trim();
    var d = tel.replace(/\D/g, '');
    if (d.indexOf('0') === 0) d = '60' + d.slice(1);
    var hubungi = d ? '<div class="kredit-hubungi"><p>Berminat menggunakan sistem ini di sekolah anda? Hubungi pembangun:</p>' +
      '<div class="kredit-tel">' + esc(tel) + '</div>' +
      '<div class="row" style="justify-content:center;margin-top:10px"><a class="btn primary" href="tel:+' + esc(d) + '">' + UI.icon('user') + 'Telefon</a>' +
      '<a class="btn teal" href="https://wa.me/' + esc(d) + '" target="_blank" rel="noopener noreferrer">' + UI.icon('message') + 'WhatsApp</a></div></div>' : '';
    UI.modal({
      title: 'Kredit',
      body: '<div class="kredit"><div class="logo">eR</div><div class="eyebrow">SMART eRPH</div>' +
        '<div class="small muted">Sistem Pengurusan Rancangan Pengajaran Harian</div>' +
        '<div class="kredit-lbl">Dibangunkan oleh</div><div class="kredit-nama">' + esc(KREDIT.nama) + '</div>' +
        '<div class="small muted">' + esc(KREDIT.peranan) + '</div>' + hubungi + '</div>',
      footer: '<button class="btn primary" data-close type="button">Tutup</button>'
    });
  }
  function markNav() {
    var cur = (location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0]) || 'dashboard';
    UI.$$('#nav a').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === cur); });
  }

  async function enter() {
    if ($('#app').hidden) showSplash('Menyediakan ruang kerja anda…');
    try { await loadBoot(); }
    catch (e) { showLogin(e.message); return; }
    $('#app').hidden = false;
    renderShell();
    route();
    tutupLogin();
  }

  // ----------------------------------------------------------- penghala
  var token = 0;
  async function route() {
    if (!ERPH.S) return;
    var h = location.hash;
    if (/^#(access_token|error|code)/.test(h)) h = '';
    var hs = h.replace(/^#\/?/, ''), qs = hs.split('?')[1] || '';
    var parts = hs.split('?')[0].split('/');
    var id = parts[0] || 'dashboard', page = ERPH.pages[id];
    var meta = NAV.filter(function (n) { return n.id === id; })[0];
    if (!page || (meta && !bolehBuka(meta))) { id = 'dashboard'; page = ERPH.pages.dashboard; }
    markNav();
    document.body.classList.remove('nav-open');
    var view = $('#view'), host = document.createElement('div'), my = ++token;
    host.innerHTML = '<div class="loading"><span class="spin"></span></div>';
    view.replaceChildren(host);
    var inner = document.createElement('div');
    try {
      await page.render(inner, { args: parts.slice(1), params: new URLSearchParams(qs) });
      if (my !== token) return;
      host.replaceChildren(inner);
      // kad muncul berturutan sekali sahaja semasa halaman dibuka (kelas dibuang supaya lukisan semula tidak beranimasi)
      inner.classList.add('hal-masuk'); setTimeout(function () { inner.classList.remove('hal-masuk'); }, 700);
      ERPH.hydrateMedia(host);
      window.scrollTo(0, 0);
    } catch (e) {
      if (my !== token || e.code === 'AUTH') return;
      host.innerHTML = '<div class="alert err">' + UI.icon('alert') + '<div class="grow"><b>Tidak dapat memuatkan halaman</b>' + esc(e.message || e) + '</div><button class="btn sm" data-retry type="button">Cuba lagi</button></div>';
      var rb = host.querySelector('[data-retry]'); if (rb) rb.onclick = route;
      if (window.console) console.error(e);
    }
  }

  // ----------------------------------------------------------- permulaan
  async function start() {
    UI.hydrateIcons(document);
    wireLogin();
    window.addEventListener('hashchange', route);
    $('#btn-menu').addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
    $('#scrim').addEventListener('click', function () { document.body.classList.remove('nav-open'); });
    $('#btn-logout').addEventListener('click', async function () {
      await ERPH.auth.logout(); ERPH.S = null; location.hash = ''; showLogin();
      ERPH.S = null;
    });
    var id = null;
    showSplash('Memeriksa log masuk…');
    try { id = await ERPH.auth.init(); }
    catch (e) { showLogin(e.message); return; }
    if (id) enter(); else showLogin();
  }
  start();
})();
