/* SMART eRPH - lapisan API: Supabase (log masuk & gambar) + Apps Script (data) */
(function () {
  'use strict';
  var cfg = window.ERPH_CONFIG || {};
  var ERPH = window.ERPH = window.ERPH || {};
  ERPH.pages = ERPH.pages || {};

  // =====================================================================
  //  LIVE — Supabase Auth + Apps Script
  // =====================================================================
  var sb = null;
  function initSupabase() {
    if (sb) return Promise.resolve(sb);
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY || !cfg.API_URL) {
      return Promise.reject(new Error('Konfigurasi belum lengkap. Isi SUPABASE_URL, SUPABASE_ANON_KEY dan API_URL dalam config.js.'));
    }
    if (/GANTI/i.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY + cfg.API_URL)) {
      return Promise.reject(new Error('config.js masih mengandungi nilai contoh (GANTI...). Isi SUPABASE_URL, SUPABASE_ANON_KEY dan API_URL yang sebenar.'));
    }
    if (/^sb_secret_|service_role/i.test(cfg.SUPABASE_ANON_KEY)) {
      return Promise.reject(new Error('Kunci rahsia (sb_secret_ / service_role) tidak boleh diletakkan dalam config.js. Guna kunci "Publishable" (sb_publishable_...) atau "anon public" sahaja, dan jana semula kunci rahsia di Supabase.'));
    }
    return UI.loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js').then(function () {
      sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      return sb;
    });
  }
  function sessIdentity(s) {
    if (!s || !s.user) return null;
    var m = s.user.user_metadata || {};
    return { email: String(s.user.email || '').toLowerCase(), name: m.full_name || m.name || '', avatar: m.avatar_url || m.picture || '', uid: s.user.id };
  }

  var TIADA_AKAUN = 'Akaun ini belum didaftarkan untuk sistem ini. Minta pentadbir sekolah mendaftarkan emel anda dahulu.';
  /** Supabase memulangkan ralat log masuk melalui URL (?error=... atau #error=...). Pulangkan mesej BM, kemudian bersihkan URL. */
  function ralatUrl() {
    var p = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.replace(/^#/, ''));
    var g = function (k) { return p.get(k) || h.get(k) || ''; };
    if (!g('error') && !g('error_code')) return '';
    var kod = g('error_code'), teks = g('error_description');
    history.replaceState(null, '', location.pathname);
    if (kod === 'signup_disabled' || /signups? not allowed/i.test(teks)) return TIADA_AKAUN;
    return 'Log masuk tidak berjaya. Sila cuba lagi.';
  }

  ERPH.auth = {
    identity: null,
    init: async function () {
      var ralat = ralatUrl();
      var c = await initSupabase(), r = await c.auth.getSession();
      ERPH.auth.identity = sessIdentity(r.data.session);
      if (ralat && !ERPH.auth.identity) throw new Error(ralat);
      return ERPH.auth.identity;
    },
    loginGoogle: async function () {
      var c = await initSupabase();
      var back = location.origin + location.pathname;
      var qp = { prompt: 'select_account' }; if (cfg.DOMAIN_GOOGLE) qp.hd = cfg.DOMAIN_GOOGLE;
      var r = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back, queryParams: qp } });
      if (r.error) throw r.error;
    },
    logout: async function () {
      var c = await initSupabase(); await c.auth.signOut();
      ERPH.auth.identity = null;
    },
    token: async function () {
      var c = await initSupabase(), r = await c.auth.getSession();
      return r.data.session ? r.data.session.access_token : '';
    },
    uid: async function () {
      var c = await initSupabase(), r = await c.auth.getSession();
      return r.data.session ? r.data.session.user.id : '';
    }
  };

  var pending = 0;
  function bar(on) {
    var el = document.getElementById('topbar-load');
    if (on && !el) { el = document.createElement('div'); el.id = 'topbar-load'; el.className = 'topbar-load'; document.body.appendChild(el); }
    if (!on && el) el.remove();
  }

  /** Panggil aksi API. Pulangkan data atau lontar Error (dengan .code). */
  ERPH.api = async function (action, payload, opt) {
    opt = opt || {};
    if (!opt.quiet) { pending++; bar(true); }
    try {
      var token = await ERPH.auth.token();
      var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, opt.tunggu || 70000), res, j;
      try {
        res = await fetch(cfg.API_URL, {
          method: 'POST', redirect: 'follow', signal: ctl.signal,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: action, payload: payload || {}, token: token })
        });
        j = await res.json();
      } catch (e) {
        throw Object.assign(new Error(e.name === 'AbortError' ? 'Pelayan lambat bertindak. Cuba lagi.' : 'Tidak dapat menghubungi pelayan. Semak sambungan internet dan URL API.'), { code: 'RANGKAIAN' });
      } finally { clearTimeout(t); }
      if (!j.ok && j.code === 'SIBUK' && (opt._try || 0) < 3) {
        // Pelayan sibuk (ramai guru menyimpan serentak) dan aksi BELUM dijalankan: cuba semula secara automatik dengan jeda
        await new Promise(function (r) { setTimeout(r, 1500 * ((opt._try || 0) + 1) + Math.round(Math.random() * 800)); });
        return ERPH.api(action, payload, Object.assign({}, opt, { _try: (opt._try || 0) + 1 }));
      }
      if (!j.ok) {
        var err = Object.assign(new Error(j.message || 'Ralat'), { code: j.code });
        if ((j.code === 'AUTH' || j.code === 'DOMAIN') && ERPH.onAuthError) ERPH.onAuthError(err);
        throw err;
      }
      return j.data;
    } finally {
      if (!opt.quiet) { pending--; if (!pending) bar(false); }
    }
  };

  // =====================================================================
  //  MEDIA — gambar profil (awam): Supabase Storage. Gambar evidens (peribadi): Google Drive sekolah melalui Apps Script.
  //  Rujukan evidens: 'gd:<id fail Drive>'. 'ev:<laluan>' ialah gambar lama dalam Supabase (sebelum v1.7.0), masih boleh dipaparkan.
  // =====================================================================
  var signed = {}, kecil = {}, penuh = {}, giliran = [], jalan = false;
  function toBlobCompressed(file, max, q) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.width, img.height)), w = Math.round(img.width * s), h = Math.round(img.height * s);
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('Gagal memampatkan gambar.')); }, 'image/jpeg', q);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Fail bukan gambar yang sah.')); };
      img.src = url;
    });
  }
  function blobToDataUrl(b) { return new Promise(function (r) { var f = new FileReader(); f.onload = function () { r(f.result); }; f.readAsDataURL(b); }); }

  function semakGambar(file) {
    if (!file) throw new Error('Tiada fail.');
    if (!/^image\//.test(file.type)) throw new Error('Sila pilih fail gambar.');
  }
  /** Lakaran kecil evidens dari Drive, diminta 6 sekali gus supaya senarai sekelas tidak menghantar 30 permintaan. */
  function muatKecil(ref, rph) {
    if (!kecil[ref]) kecil[ref] = new Promise(function (res, rej) { giliran.push({ ref: ref, rph: rph, res: res, rej: rej }); if (!jalan) { jalan = true; setTimeout(prosesGiliran, 40); } });
    return kecil[ref];
  }
  async function prosesGiliran() {
    while (giliran.length) {
      var rph = giliran[0].rph, k = giliran.filter(function (x) { return x.rph === rph; }).slice(0, 6);
      giliran = giliran.filter(function (x) { return k.indexOf(x) < 0; });
      try {
        var d = await ERPH.api('evidens.baca', { rph_id: rph, refs: k.map(function (x) { return x.ref; }) }, { quiet: true });
        k.forEach(function (x) { x.res(d.gambar[x.ref] || ''); });
      } catch (e) { k.forEach(function (x) { delete kecil[x.ref]; x.rej(e); }); }
    }
    jalan = false;
  }

  ERPH.media = {
    /** Gambar profil → pulangkan URL yang disimpan dalam Sheets */
    upload: async function (kind, file) {
      semakGambar(file);
      var blob = await toBlobCompressed(file, 512, 0.78);
      var c = await initSupabase(), uid = await ERPH.auth.uid();
      var path = uid + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + '.jpg';
      var r = await c.storage.from(cfg.BUCKET_PROFIL).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (r.error) throw new Error('Gagal memuat naik gambar: ' + r.error.message);
      return c.storage.from(cfg.BUCKET_PROFIL).getPublicUrl(path).data.publicUrl;
    },
    /** Gambar evidens seorang murid bagi satu RPH → simpan ke Drive, pulangkan rujukan 'gd:...' */
    simpanEvidens: async function (file, rph, murid) {
      semakGambar(file);
      var url = await blobToDataUrl(await toBlobCompressed(file, 1280, 0.78)), r;
      try { r = await ERPH.api('evidens.simpan', { rph_id: rph, murid_id: murid, data_base64: url.split(',')[1] }); }
      catch (e) { throw e.code === 'TIADA_AKSI' ? new Error('Apps Script masih versi lama. Minta pentadbir menampal Code.gs dan Core.gs terbaru, kemudian deploy versi baharu.') : e; }
      kecil[r.ref] = Promise.resolve(url); penuh[r.ref] = url;
      return r.ref;
    },
    /** Buang gambar yang tidak lagi dirujuk (ke Tong Sampah Drive). Kegagalan tidak mengganggu guru. */
    buangEvidens: function (refs, rph) {
      refs = refs.filter(function (x) { return x && x.indexOf('gd:') === 0; });
      if (refs.length) ERPH.api('evidens.buang', { rph_id: rph, refs: refs }, { quiet: true }).catch(function () { /* abaikan */ });
    },
    /** rph: ID RPH (perlu bagi evidens Drive); besar: gambar penuh, bukan lakaran */
    resolve: async function (ref, rph, besar) {
      if (!ref) return '';
      if (ref.indexOf('gd:') === 0) {
        if (!besar) return muatKecil(ref, rph);
        if (!penuh[ref]) penuh[ref] = (await ERPH.api('evidens.baca', { rph_id: rph, refs: [ref], penuh: true })).gambar[ref] || '';
        return penuh[ref];
      }
      if (ref.indexOf('ev:') !== 0) return ref;
      var hit = signed[ref];
      if (hit && hit.exp > Date.now()) return hit.url;
      var c = await initSupabase(), r = await c.storage.from(cfg.BUCKET_EVIDENS || 'evidens').createSignedUrl(ref.slice(3), 3600);
      if (r.error || !r.data) return '';
      signed[ref] = { url: r.data.signedUrl, exp: Date.now() + 3300 * 1000 };
      return r.data.signedUrl;
    }
  };
  /** Isi src bagi <img data-ref="..."> (menyokong URL peribadi bertanda tangan). */
  ERPH.hydrateMedia = function (root) {
    UI.$$('img[data-ref]:not([data-ok])', root || document).forEach(function (img) {
      img.setAttribute('data-ok', '1');
      ERPH.media.resolve(img.getAttribute('data-ref'), img.getAttribute('data-rph')).then(function (u) { if (u) img.src = u; else img.title = 'Gambar tidak ditemui'; }).catch(function () { img.title = 'Gambar tidak dapat dimuatkan'; });
    });
  };
})();
