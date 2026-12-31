/* Halaman: Rekod Perkembangan Murid (PBD) */
(function () {
  'use strict';
  var esc = UI.esc;
  var TP_NAMA = ['', 'Mengetahui', 'Memahami', 'Mengaplikasi', 'Menganalisis', 'Menilai', 'Mencipta'];

  function tab(aktif) {
    return '<div class="seg" style="margin-bottom:14px">' + [['', 'Isi PBD'], ['/rumusan', 'Rumusan TP murid']].map(function (x) { return '<button type="button" data-tab="' + x[0] + '" class="' + (x[0] === aktif ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>';
  }
  function tukarTab(v) { UI.on(v, 'click', '[data-tab]', function (e, b) { ERPH.go('#/pbd' + b.dataset.tab); }); }

  /** Rumusan TP setiap murid bagi satu kelas & subjek. Hanya rekod guru yang log masuk; tidak dipaparkan kepada penyelia atau pentadbir. */
  async function rumusan(v) {
    var S = ERPH.S, f = { kelas: '', subjek: '', dari: '', hingga: '' }, d = null, buka = {};
    async function load() { d = await ERPH.api('pbd.rumusan', f); draw(); }
    function tp(n) { return n ? '<b>TP' + n + '</b>' : '<span class="muted">—</span>'; }
    function taburan(m) { return m.kira.map(function (n, i) { return n ? 'TP' + (i + 1) + ' × ' + n : ''; }).filter(Boolean).join(', '); }
    function sejarah(m) {
      return d.sesi.map(function (s, i) { return m.tp[i] ? '<div class="small" style="padding:3px 0"><b>TP' + m.tp[i] + '</b> <span class="muted">' + esc(UI.fmtDate(s.tarikh)) + ' · Minggu ' + esc(s.minggu_no) + '</span>' + (s.tajuk || s.standard ? ' ' + esc(s.tajuk || s.standard) : '') + '</div>' : ''; }).join('');
    }
    function draw() {
      var ada = d.sesi.length, kini = [0, 0, 0, 0, 0, 0], belum = 0;
      d.murid.forEach(function (m) { if (m.terkini) kini[m.terkini - 1]++; else belum++; });
      v.innerHTML = '<div class="page-head"><div><div class="eyebrow">Modul PBD</div><h1>Rumusan TP Murid</h1><p>TP setiap murid daripada semua RPH anda bagi satu kelas dan subjek. Gunakan sebagai rujukan apabila menentukan TP akhir murid.</p></div>' +
        '<div class="actions"><button class="btn" data-x="csv" type="button"' + (ada ? '' : ' disabled') + '>' + UI.icon('download') + 'CSV</button><button class="btn" data-x="pdf" type="button"' + (ada ? '' : ' disabled') + '>' + UI.icon('pdf') + 'PDF</button></div></div>' + tab('/rumusan') +
        (d.pilihan.length ? '<div class="card" style="margin-bottom:14px"><div class="fgrid c3"><div class="field"><label>Kelas dan subjek</label><select id="ru-pilih">' + d.pilihan.map(function (x) { return '<option value="' + esc(x.kunci) + '"' + (x.kunci === d.kunci ? ' selected' : '') + '>' + esc(x.kelas + ' · ' + x.subjek) + (x.bilangan ? ' (' + x.bilangan + ' RPH dinilai)' : ' (belum dinilai)') + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>Dari tarikh</label><input type="date" id="ru-dari" value="' + esc(f.dari) + '"></div><div class="field"><label>Hingga tarikh</label><input type="date" id="ru-hingga" value="' + esc(f.hingga) + '"></div></div>' +
          '<div class="hint">Rekod ini hanya dipaparkan kepada anda. Pentadbir dan penyelia hanya melihat bilangan RPH yang PBDnya lengkap.</div></div>' : '') +
        (!d.pilihan.length ? '<div class="card"><div class="empty">' + UI.icon('clipboard') + 'Belum ada RPH. Rumusan dibina daripada PBD yang anda isi bagi setiap RPH.</div></div>' :
          !ada ? '<div class="card"><div class="empty">' + UI.icon('clipboard') + 'Tiada TP direkodkan bagi pilihan ini. <a href="#/pbd">Isi PBD</a> dahulu.</div></div>' :
          '<div class="card"><div class="card-h"><div><h2>' + esc(d.kelas) + ' · ' + esc(d.subjek) + '</h2><div class="small muted">' + ada + ' RPH dinilai. TP terkini: ' + kini.map(function (n, i) { return 'TP' + (i + 1) + ': ' + n + ' murid'; }).filter(function (x, i) { return kini[i]; }).join(', ') + (belum ? '; ' + belum + ' murid belum pernah dinilai' : '') + '.</div></div></div>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Murid</th><th>TP terkini</th><th>Paling kerap</th><th>Taburan</th><th>Dinilai</th><th></th></tr></thead><tbody>' +
          d.murid.map(function (m) {
            return '<tr><td>' + esc(m.nama) + (m.pindah ? ' <span class="chip">Tiada dalam senarai kelas kini</span>' : '') + '</td><td>' + tp(m.terkini) + '</td><td>' + tp(m.kerap) + '</td><td class="small">' + (taburan(m) || '<span class="muted">—</span>') + '</td><td>' + m.dinilai + ' / ' + ada + '</td>' +
              '<td style="text-align:right">' + (m.dinilai ? '<button class="btn sm" data-buka="' + esc(m.id) + '" type="button" aria-expanded="' + !!buka[m.id] + '">' + (buka[m.id] ? 'Tutup' : 'Sejarah') + '</button>' : '') + '</td></tr>' +
              (buka[m.id] ? '<tr><td colspan="6" style="background:#f8fafc">' + sejarah(m) + '</td></tr>' : '');
          }).join('') + '</tbody></table></div>' +
          '<div class="hint" style="margin-top:10px">Paling kerap dikosongkan jika tiada TP yang berulang. Jika dua TP sama banyak, TP yang lebih tinggi dipaparkan.' + (d.tanpa_nama ? ' ' + d.tanpa_nama + ' murid yang sudah dipadam daripada sistem tidak disenaraikan.' : '') + '</div></div>');
    }
    v.addEventListener('change', function (e) {
      if (e.target.id === 'ru-pilih') { var x = d.pilihan.filter(function (y) { return y.kunci === e.target.value; })[0]; f.kelas = x.kelas; f.subjek = x.subjek; buka = {}; }
      else if (e.target.id === 'ru-dari') f.dari = e.target.value;
      else if (e.target.id === 'ru-hingga') f.hingga = e.target.value;
      else return;
      if (!f.kelas && d.kelas) { f.kelas = d.kelas; f.subjek = d.subjek; }   // kekalkan kelas apabila hanya tarikh ditukar
      load().catch(function () { });
    });
    UI.on(v, 'click', '[data-buka]', function (e, b) { var id = b.dataset.buka; buka[id] = !buka[id]; draw(); });
    UI.on(v, 'click', '[data-x]', function (e, b) {
      var nama = Templates.safeName('Rumusan TP ' + d.kelas + ' ' + d.subjek), julat = f.dari || f.hingga ? (f.dari ? UI.fmtDate(f.dari) : 'awal') + ' hingga ' + (f.hingga ? UI.fmtDate(f.hingga) : 'kini') : '';
      if (b.dataset.x === 'csv') {
        var rows = [['Murid', 'TP Terkini', 'TP Paling Kerap', 'TP1', 'TP2', 'TP3', 'TP4', 'TP5', 'TP6', 'Bilangan Dinilai'].concat(d.sesi.map(function (s) { return s.tarikh + ' ' + s.masa_mula; }))]
          .concat(d.murid.map(function (m) { return [m.nama, m.terkini, m.kerap].concat(m.kira, [m.dinilai], m.tp); }));
        UI.download(nama + '.csv', UI.toCSV(rows), 'text/csv;charset=utf-8'); return;
      }
      UI.run(b, async function () {
        var th = 'border:1px solid #999;padding:5px 7px;background:#eef3f6;text-align:left;font-size:11px', td = 'border:1px solid #bbb;padding:5px 7px;font-size:11px';
        var html = '<div style="font-family:Plus Jakarta Sans,Arial,sans-serif;color:#111"><div style="text-align:center;margin-bottom:12px"><div style="font-weight:800;font-size:16px">' + esc(S.tetapan.nama_sekolah.toUpperCase()) + '</div><div style="font-size:13px;font-weight:700">Rumusan Tahap Penguasaan Murid</div></div>' +
          '<p style="font-size:12px"><b>Guru:</b> ' + esc(S.user.nama) + '<br><b>Kelas:</b> ' + esc(d.kelas) + '<br><b>Subjek:</b> ' + esc(d.subjek) + '<br><b>RPH dinilai:</b> ' + d.sesi.length + (julat ? '<br><b>Tempoh:</b> ' + esc(julat) : '') + '</p>' +
          '<table style="width:100%;border-collapse:collapse"><thead><tr>' + ['Bil', 'Murid', 'TP terkini', 'Paling kerap', 'TP1', 'TP2', 'TP3', 'TP4', 'TP5', 'TP6', 'Dinilai'].map(function (h) { return '<th style="' + th + '">' + h + '</th>'; }).join('') + '</tr></thead><tbody>' +
          d.murid.map(function (m, i) { return '<tr>' + [i + 1, m.nama, m.terkini ? 'TP' + m.terkini : '-', m.kerap ? 'TP' + m.kerap : '-'].concat(m.kira.map(function (n) { return n || ''; }), [m.dinilai]).map(function (c) { return '<td style="' + td + '">' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' +
          '<p style="font-size:10px;color:#555">Dijana ' + esc(UI.fmtDate(S.hariIni)) + '. TP akhir ditentukan oleh guru.</p></div>';
        var pdf = await Templates.htmlToPdf(html, 'p'); pdf.save(nama + '.pdf');
      }).catch(function () { });
    });
    tukarTab(v);
    await load();
  }

  ERPH.pages.pbd = {
    render: async function (v, ctx) {
      if (ctx.args && ctx.args[0] === 'rumusan') return rumusan(v);
      var S = ERPH.S;
      var mid = (ctx.params && ctx.params.get('m')) || S.mingguSemasa || '', kelas = 'semua', data = null;
      var direct = ctx.args && ctx.args[0];

      async function load() { data = await ERPH.api('pbd.senarai', { minggu_id: mid, kelas: kelas }); draw(); }

      function draw() {
        var r = data.ringkas;
        v.innerHTML =
          '<div class="page-head"><div><div class="eyebrow">Modul PBD</div><h1>Rekod Perkembangan Murid</h1><p>Isi tahap penguasaan (TP1–TP6) murid bagi setiap RPH yang telah anda sediakan. Anda juga boleh membuka minggu-minggu lepas atau semua kelas untuk melengkapkan murid yang belum dinilai. Tasmik tidak memerlukan PBD, jadi RPHnya tidak disenaraikan. Kelas yang ditangguhkan juga tidak dikira.</p></div>' +
          '<div class="actions"><select id="sel-minggu" style="width:auto;max-width:330px">' + ERPH.weekOptions(mid, { semua: 'Semua minggu (belum lengkap)' }) + '</select>' +
          '<select id="sel-kelas" style="width:auto"><option value="semua">Semua kelas</option>' + data.kelas.map(function (k) { return '<option value="' + esc(k) + '"' + (k === kelas ? ' selected' : '') + '>' + esc(k) + '</option>'; }).join('') + '</select></div></div>' + tab('') +
          (data.tertunggak && mid !== 'semua' ? '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('alert') + '<div class="grow"><b>' + data.tertunggak + ' RPH belum lengkap penilaian PBD</b>Termasuk minggu-minggu lepas.</div><button class="btn sm" data-all type="button">Lihat semua</button></div>' : '') +
          '<div class="card flat" style="margin-bottom:12px;padding:12px 16px"><span class="mono small"><b>' + r.jumlah + '</b> RPH · <b>' + r.siap + '</b> telah diisi · <b>' + r.belum + '</b> belum diisi</span></div>' +
          (data.rph.length ? data.rph.map(function (x) {
            var pct = x.jumlah_murid ? Math.round(x.dinilai / x.jumlah_murid * 100) : 0;
            return '<div class="rph-item" data-id="' + esc(x.id) + '"><div class="row between" style="flex-wrap:nowrap"><div class="grow"><div class="top-line"><h3>' + esc(x.subjek) + '</h3><span class="muted small">' + esc(x.kelas) + '</span>' + UI.statusChip(x.status) + UI.tangguhChip(x) + '</div>' +
              '<div class="meta mono">' + esc(UI.fmtDate(x.tarikh)) + ', ' + esc(UI.fmtDayName(x.tarikh).toLowerCase()) + ' · ' + esc(x.masa_mula) + '–' + esc(x.masa_tamat) + ' · Minggu ' + esc(x.minggu_no) + '</div>' +
              (x.jumlah_murid ? '<div class="row" style="margin-top:8px;gap:10px"><div class="progress" style="width:150px"><i style="width:' + pct + '%"></i></div><span class="small ' + (x.lengkap ? '' : 'muted') + '">' + x.dinilai + ' / ' + x.jumlah_murid + ' murid dinilai</span></div>' :
                '<div class="small" style="color:var(--amber);margin-top:6px">Tiada murid yang sesuai untuk subjek ini dalam kelas ini. Minta pentadbir menambah murid atau menetapkan agama murid dalam Tetapan.</div>') + '</div>' +
              '<button class="btn teal" data-open type="button"' + (x.jumlah_murid ? '' : ' disabled') + '>' + UI.icon('clipboard') + (x.lengkap ? 'Semak PBD' : 'Isi PBD') + '</button></div></div>';
          }).join('') : '<div class="card"><div class="empty">' + UI.icon('clipboard') + (mid === 'semua' ? 'Tiada RPH yang belum lengkap dinilai. Syabas!' : 'Tiada RPH untuk dipaparkan. PBD berdasarkan RPH yang anda sediakan dalam <a href="#/rph">Pengisian RPH</a>.') + '</div></div>');
      }

      // ---------------------------------------------------------- editor PBD
      async function openEditor(rphId) {
        var d = await ERPH.api('pbd.muat', { rph_id: rphId }), rows = d.murid.map(function (m) { return Object.assign({}, m); }), filter = 'semua', pick = null;
        var r = d.rph, editable = d.boleh_isi;
        // Evidens: 'muatan' = muat naik yang sedang berjalan, 'dilihat' = gambar yang pernah ada dalam editor ini (untuk membuang yang tidak dipakai)
        var muatan = [], dilihat = {}, baharu = {}, disimpan = false, ditutup = false;
        function catatGambar(l) { l.forEach(function (x) { if (x.evidens_url) dilihat[x.evidens_url] = 1; }); }
        catatGambar(rows);
        var cam = document.createElement('input'); cam.type = 'file'; cam.accept = 'image/*'; cam.setAttribute('capture', 'environment');
        var gal = document.createElement('input'); gal.type = 'file'; gal.accept = 'image/*';

        var m = UI.modal({
          title: 'PBD — ' + r.subjek + ' · ' + r.kelas, wide: true, sticky: true,
          body: '<div id="pbd-body"></div>',
          onClose: function () {
            ditutup = true;
            var l = Object.keys(baharu); if (disimpan || !l.length) return;
            ERPH.media.buangEvidens(l, rphId); UI.toast('Gambar baharu tidak disimpan kerana anda belum menekan Simpan PBD.');
          },
          footer: '<span class="hint" style="margin-right:auto" id="pbd-count"></span><button class="btn" data-close type="button">Tutup</button>' + (editable ? '<button class="btn primary" data-save type="button">Simpan PBD</button>' : '')
        });
        var host = m.el.querySelector('#pbd-body');
        function nilaiCount() { return rows.filter(function (x) { return x.tp; }).length; }
        function legend() {
          return '<div class="small muted" style="margin-top:6px">' + [1, 2, 3, 4, 5, 6].map(function (i) { return '<b>TP' + i + '</b> ' + TP_NAMA[i]; }).join(' · ') + '</div>';
        }
        function rowHtml(x) {
          return '<div class="pbd-row" data-m="' + esc(x.id) + '"><div class="nm">' + esc(x.nama) + '<small>' + (x.tp ? 'TP' + x.tp + ' — ' + TP_NAMA[+x.tp] : 'Belum dinilai') + '</small></div>' +
            '<div class="tps">' + [1, 2, 3, 4, 5, 6].map(function (i) { return '<button type="button" data-tp="' + i + '" class="tp' + i + (+x.tp === i ? ' on' : '') + '" title="TP' + i + ' ' + TP_NAMA[i] + (d.tp_huraian['tp' + i] ? ': ' + esc(d.tp_huraian['tp' + i]) : '') + '"' + (editable ? '' : ' disabled') + '>' + i + '</button>'; }).join('') + '</div>' +
            '<div class="ev">' + (x._muat ? '<img class="thumb" alt="Sedang dimuat naik" title="Sedang dimuat naik…" style="opacity:.45" src="' + esc(x._muat) + '">' :
              x.evidens_url ? '<img class="thumb" alt="Evidens" data-rph="' + esc(rphId) + '" data-ref="' + esc(x.evidens_url) + '"><button class="btn sm danger icon" type="button" data-evx title="Buang evidens">' + UI.icon('x') + '</button>' : '') +
            (editable ? '<button class="btn sm icon" type="button" data-cam title="Snap gambar">' + UI.icon('camera') + '</button><button class="btn sm icon" type="button" data-gal title="Pilih gambar">' + UI.icon('image') + '</button>' : '') + '</div>' +
            '<div class="pbd-note"><input data-note placeholder="Catatan (pilihan)" value="' + esc(x.catatan) + '" maxlength="300"' + (editable ? '' : ' disabled') + '></div></div>';
        }
        function drawList() {
          var list = rows.filter(function (x) { return filter === 'semua' || !x.tp; });
          host.querySelector('#pbd-rows').innerHTML = list.length ? list.map(rowHtml).join('') : '<div class="empty">Semua murid telah dinilai.</div>';
          m.el.querySelector('#pbd-count').textContent = nilaiCount() + ' / ' + rows.length + ' murid dinilai';
          ERPH.hydrateMedia(host);
        }
        // Murid dipaparkan mengikut subjek: Pendidikan Islam/Jawi/Arab -> murid Islam; Pendidikan Moral -> murid Bukan Islam
        function kumpulanBanner() {
          if (!d.kumpulan) return '';
          var teks = d.semua
            ? 'Memaparkan <b>semua murid kelas</b> (' + d.jumlah_kelas + ' murid).'
            : 'Memaparkan murid <b>' + esc(d.kumpulan) + '</b> sahaja (' + rows.length + ' daripada ' + d.jumlah_kelas + ' murid kelas).' + (d.tanpa_agama ? ' ' + d.tanpa_agama + ' murid belum ditetapkan agama turut dipaparkan.' : '');
          return '<div class="alert info" style="margin-bottom:10px">' + UI.icon('info') + '<div class="grow">' + teks + '</div><button class="btn sm" data-semua type="button">' + (d.semua ? 'Tunjuk ' + esc(d.kumpulan) + ' sahaja' : 'Tunjuk semua murid kelas') + '</button></div>';
        }
        function drawAll() {
          host.innerHTML = kumpulanBanner() + '<div class="row between" style="margin-bottom:10px"><div class="small muted">' + esc(UI.fmtDateLong(r.tarikh)) + ' · ' + esc(r.masa_mula) + '–' + esc(r.masa_tamat) + ' · Minggu ' + esc(r.minggu_no) + '</div>' +
            '<div class="row"><select id="pbd-filter" style="width:auto"><option value="semua">Semua murid</option><option value="belum">Belum dinilai sahaja</option></select>' +
            (editable ? '<select id="pbd-bulk" style="width:auto"><option value="">Tetapkan semua…</option>' + [1, 2, 3, 4, 5, 6].map(function (i) { return '<option value="' + i + '">Semua → TP' + i + '</option>'; }).join('') + '<option value="x">Kosongkan semua</option></select>' : '') + '</div></div>' + legend() +
            '<div class="small muted" style="margin-top:6px">Rekod dan gambar ini hanya boleh dibuka oleh anda dalam sistem. Gambar disimpan di Google Drive sekolah.</div>' +
            '<div id="pbd-rows" style="margin-top:10px"></div>';
          host.querySelector('#pbd-filter').value = filter;
          drawList();
        }
        drawAll();

        // Tukar antara "murid dalam kumpulan subjek" dan "semua murid kelas" tanpa membuang TP yang belum disimpan
        UI.on(host, 'click', '[data-semua]', function (e, b) {
          UI.run(b, async function () {
            var d2 = await ERPH.api('pbd.muat', { rph_id: rphId, semua: !d.semua }), cur = {};
            rows.forEach(function (x) { cur[x.id] = x; });
            rows = d2.murid.map(function (m) { return cur[m.id] || Object.assign({}, m); }); catatGambar(rows);
            d.semua = d2.semua; d.jumlah_kelas = d2.jumlah_kelas; d.tanpa_agama = d2.tanpa_agama;
            drawAll();
          }).catch(function () { });
        });
        host.addEventListener('change', function (e) {
          if (e.target.id === 'pbd-filter') { filter = e.target.value; drawList(); }
          if (e.target.id === 'pbd-bulk') {
            var val = e.target.value; if (!val) return;
            rows.forEach(function (x) { if (val === 'x') x.tp = ''; else if (!x.tp) x.tp = val; });
            UI.toast(val === 'x' ? 'Semua TP dikosongkan.' : 'TP' + val + ' ditetapkan kepada murid yang belum dinilai.'); e.target.value = ''; drawList();
          }
        });
        host.addEventListener('input', function (e) {
          if (e.target.matches('[data-note]')) { var x = rows.filter(function (y) { return y.id === e.target.closest('[data-m]').dataset.m; })[0]; if (x) x.catatan = e.target.value; }
        });
        function rowOf(el) { return rows.filter(function (y) { return y.id === el.closest('[data-m]').dataset.m; })[0]; }
        UI.on(host, 'click', '[data-tp]', function (e, b) {
          var x = rowOf(b), val = b.dataset.tp; x.tp = String(x.tp) === val ? '' : val;
          var rowEl = b.closest('[data-m]'); rowEl.outerHTML = rowHtml(x);
          m.el.querySelector('#pbd-count').textContent = nilaiCount() + ' / ' + rows.length + ' murid dinilai';
          ERPH.hydrateMedia(host);
        });
        UI.on(host, 'click', '[data-cam]', function (e, b) { pick = rowOf(b); cam.value = ''; cam.click(); });
        UI.on(host, 'click', '[data-gal]', function (e, b) { pick = rowOf(b); gal.value = ''; gal.click(); });
        UI.on(host, 'click', '[data-evx]', function (e, b) { var x = rowOf(b), rowEl = b.closest('[data-m]'); x.evidens_url = ''; rowEl.outerHTML = rowHtml(x); });
        UI.on(host, 'click', '.thumb[data-ref]', function (e, img) {
          UI.run(img, async function () {
            var u = await ERPH.media.resolve(img.dataset.ref, rphId, true);
            if (u) UI.lightbox(u); else UI.toast('Gambar tidak ditemui. Mungkin sudah dipadam dari storan.', 'err');
          }).catch(function () { });
        });
        function onFile(inp) {
          inp.addEventListener('change', function () {
            var f = inp.files[0], x = pick; if (!f || !x) return;
            if (x._muat) { UI.toast('Tunggu gambar murid ini siap dimuat naik.'); return; }
            function lukis() { var el = host.querySelector('[data-m="' + CSS.escape(x.id) + '"]'); if (el) { el.outerHTML = rowHtml(x); ERPH.hydrateMedia(host); } }
            var tempatan = URL.createObjectURL(f); x._muat = tempatan; lukis();
            var kerja = ERPH.media.simpanEvidens(f, rphId, x.id).then(function (ref) {
              if (ditutup) { ERPH.media.buangEvidens([ref], rphId); return; }   // editor ditutup sebelum muat naik siap
              x.evidens_url = ref; dilihat[ref] = 1; baharu[ref] = 1;
              UI.toast('Gambar evidens dimuat naik. Tekan Simpan PBD untuk menyimpan rekod.', 'ok');
            }).catch(function (er) { UI.toast(er.message, 'err'); }).then(function () {
              x._muat = ''; URL.revokeObjectURL(tempatan); lukis(); muatan.splice(muatan.indexOf(kerja), 1);
            });
            muatan.push(kerja);
          });
        }
        onFile(cam); onFile(gal);

        UI.on(m.el, 'click', '[data-save]', function (e, b) {
          UI.run(b, async function () {
            if (muatan.length) await Promise.all(muatan);   // tunggu gambar yang masih dimuat naik
            var res = await ERPH.api('pbd.simpan', { rph_id: rphId, rekod: rows.map(function (x) { return { murid_id: x.id, tp: x.tp, evidens_url: x.evidens_url, catatan: x.catatan }; }) });
            disimpan = true;
            ERPH.media.buangEvidens(Object.keys(dilihat).filter(function (k) { return !rows.some(function (x) { return x.evidens_url === k; }); }), rphId);
            m.close(); UI.toast('PBD disimpan (' + res.disimpan + ' murid).', 'ok');
            if (location.hash.indexOf('#/pbd/') === 0) history.replaceState(null, '', '#/pbd');
            await load();
          }).catch(function () { });
        });
      }

      v.addEventListener('change', function (e) {
        if (e.target.id === 'sel-minggu') { mid = e.target.value; kelas = 'semua'; load(); }
        if (e.target.id === 'sel-kelas') { kelas = e.target.value; load(); }
      });
      tukarTab(v);
      UI.on(v, 'click', '[data-open]', function (e, b) { openEditor(b.closest('[data-id]').dataset.id).catch(function (er) { UI.toast(er.message, 'err'); }); });
      UI.on(v, 'click', '[data-all]', function () { mid = 'semua'; load(); });

      await load();
      if (direct) {
        try {
          var d0 = (data.rph.filter(function (x) { return x.id === direct; })[0]);
          if (!d0) { var one = await ERPH.api('rph.satu', { id: direct }); if (one && one.minggu_id !== mid) { mid = one.minggu_id; await load(); } }
          await openEditor(direct);
        } catch (er) { UI.toast(er.message, 'err'); }
      }
    }
  };
})();
