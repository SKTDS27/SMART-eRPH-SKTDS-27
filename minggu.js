/* Halaman: RPH Mengikut Minggu — gabungan semua RPH seorang guru pada satu minggu (templat rasmi + pengesahan & ulasan pentadbir) */
(function () {
  'use strict';
  var esc = UI.esc;

  /**
   * PDF rasmi seminggu: ringkasan + semua RPH + pengesahan, ulasan, tandatangan dan refleksi.
   * Sebaik semua RPH seminggu disahkan, pelayar guru itu sendiri menyimpannya ke Google Drive di latar (senarai pdf_tertunda daripada
   * bootstrap). Ia disimpan semula jika refleksi diisi kemudian. Bagi guru yang telah berpindah, pelayar penyemaknya yang menyimpan.
   */
  var sedang = false, gagal = {};
  ERPH.pdfMinggu = {
    /** Halaman HTML dokumen seminggu. res = hasil rph.senarai bagi guru & minggu itu. */
    dokumen: function (mid, guru, res) {
      var S = ERPH.S, m = ERPH.mingguById(mid), gu = ERPH.guruById(guru) || S.user, nama = ERPH.guruNama(guru), tt = res.tandatangan || {};
      var list = res.rph.slice().sort(function (a, b) { return (a.tarikh + a.masa_mula) < (b.tarikh + b.masa_mula) ? -1 : 1; })
        .map(function (r) { return Object.assign({ guru_nama: nama, minggu_no: m ? m.no : '' }, r); });
      var info = { guru_nama: nama, jawatan: gu.jawatan || '', sekolah: S.tetapan.nama_sekolah, minggu_no: m ? m.no : '', mula: m ? m.mula : '', tamat: m ? m.tamat : '', tandatangan: tt, tanpa_rph: res.tanpa_rph, dihantar_pada: res.dihantar_pada };
      return [Templates.ringkasanMingguHtml(info, list)].concat(list.map(function (r) { return Templates.rphHtml(r, { pengesahan: true, tandatangan: tt[r.disemak_emel] }); }));
    },
    /** Bina dan simpan ke Drive. Fail dikecilkan sedikit supaya cepat dimuat naik melalui data telefon. */
    simpan: async function (mid, guru, quiet) {
      var res = await ERPH.api('rph.senarai', { minggu_id: mid, guru: guru }, { quiet: !!quiet });
      var pdf = await Templates.htmlListToPdf(ERPH.pdfMinggu.dokumen(mid, guru, res), 'p', quiet ? function () { return new Promise(function (r) { setTimeout(r, 200); }); } : null, { skala: 1.6, mutu: 0.85 });
      return ERPH.api('minggu.simpanDrive', { minggu_id: mid, guru: guru, versi: res.versi, pdf_base64: Templates.pdfBase64(pdf) }, { quiet: !!quiet, tunggu: 180000 });
    },
    /** Simpan yang tertunda satu demi satu di latar. Dua kali gagal: tunggu lawatan berikutnya. */
    jalan: function () {
      if (sedang || !ERPH.S.pdfTertunda.length) return;
      sedang = true;
      var emel = ERPH.S.user.emel, siap = [];
      function masih() { return ERPH.S && ERPH.S.user.emel === emel; }   // berhenti jika log keluar atau bertukar pengguna
      setTimeout(async function () {
        try {
          while (masih()) {
            var x = ERPH.S.pdfTertunda.filter(function (t) { return (gagal[t.guru + '|' + t.minggu_id] || 0) < 2; })[0];
            if (!x) break;
            var k = x.guru + '|' + x.minggu_id;
            try {
              await ERPH.pdfMinggu.simpan(x.minggu_id, x.guru, true);
              delete gagal[k]; siap.push((ERPH.mingguById(x.minggu_id) || {}).no);
              if (masih()) ERPH.S.pdfTertunda = ERPH.S.pdfTertunda.filter(function (t) { return t.guru + '|' + t.minggu_id !== k; });
            } catch (e) { gagal[k] = (gagal[k] || 0) + 1; if (window.console) console.warn('PDF minggu: ' + e.message); }
          }
          if (siap.length && masih()) UI.toast('PDF rasmi Minggu ' + siap.join(', ') + ' (telah disahkan) disimpan ke Google Drive.', 'ok');
        } finally { sedang = false; }
      }, 5000);
    }
  };

  ERPH.pages.minggu = {
    render: async function (v) {
      var S = ERPH.S, mid = S.mingguSemasa || (S.minggu.length ? S.minggu[S.minggu.length - 1].id : ''), guru = S.user.emel, res = null;
      var optGuru = ERPH.isReviewer() ? S.guru : [];
      if (ERPH.sistem()) {   // akaun sistem tiada RPH sendiri: mula dengan guru pertama
        if (!optGuru.length) { v.innerHTML = '<div class="page-head"><div><div class="eyebrow">Sejarah RPH</div><h1>RPH Mengikut Minggu</h1></div></div><div class="card"><div class="empty">Belum ada guru didaftarkan.</div></div>'; return; }
        guru = optGuru.slice().sort(function (a, b) { return a.nama < b.nama ? -1 : 1; })[0].emel;
      }

      if (!S.minggu.length) {
        v.innerHTML = '<div class="page-head"><div><div class="eyebrow">Sejarah RPH</div><h1>RPH Mengikut Minggu</h1></div></div><div class="card"><div class="empty">Belum ada minggu persekolahan ditetapkan.</div></div>';
        return;
      }

      async function load() { res = await ERPH.api('rph.senarai', { minggu_id: mid, guru: guru }); draw(); }

      function dokumen() { return ERPH.pdfMinggu.dokumen(mid, guru, res); }
      function namaFail() { var m = ERPH.mingguById(mid); return Templates.safeName('RPH Minggu ' + (m ? m.no : '') + ' ' + ERPH.guruNama(guru)); }

      function draw() {
        var m = ERPH.mingguById(mid), list = res.rph, n = list.length;
        var st = { s: 0, t: 0, b: 0, d: 0 };
        list.forEach(function (r) { if (r.status === 'Disahkan') st.s++; else if (r.status === 'Dihantar') st.t++; else if (r.status === 'Perlu Pembetulan') st.b++; else st.d++; });
        var docs = n ? dokumen() : [];
        v.innerHTML =
          '<div class="page-head"><div><div class="eyebrow">Sejarah RPH</div><h1>RPH Mengikut Minggu</h1><p>Semua RPH seorang guru pada satu minggu, digabungkan dalam templat rasmi sekolah bersama pengesahan, ulasan dan tandatangan digital pentadbir. Muat turun sebagai satu PDF atau cetak.</p></div>' +
          '<div class="actions">' + (optGuru.length ? '<select id="sel-guru" style="width:auto;max-width:260px">' + ERPH.guruOptions(optGuru, guru, true) + '</select>' : '') +
          '<select id="sel-minggu" style="width:auto;max-width:330px">' + ERPH.weekOptions(mid) + '</select>' +
          '<button class="btn" data-print type="button"' + (n ? '' : ' disabled') + '>' + UI.icon('printer') + 'Cetak</button>' +
          (res.disahkan_semua ? '<button class="btn" data-drive type="button">' + UI.icon('cloud') + 'Simpan ke Drive</button>' : '') + '<button class="btn primary" data-pdf type="button"' + (n ? '' : ' disabled') + '>' + UI.icon('pdf') + 'Muat turun PDF</button></div></div>' +
          '<div class="card" style="margin-bottom:14px"><div class="small muted">Minggu ' + esc(m ? m.no : '') + (m ? ' · ' + esc(UI.fmtRange(m.mula, m.tamat)) : '') + ' · ' + esc(ERPH.guruNama(guru)) + '</div>' +
          '<div class="small" style="margin-top:4px"><b>' + n + '</b> RPH · ' + st.s + ' disahkan · ' + st.t + ' menunggu pengesahan · ' + st.b + ' perlu pembetulan · ' + st.d + ' draf' + ((res.tanpa_rph || []).length ? ' · ' + res.tanpa_rph.length + ' waktu tanpa RPH (ada sebab)' : '') + '</div>' +
          (res.pdf_minggu ? '<div class="small" style="margin-top:6px"><a class="chip teal" href="' + esc(res.pdf_minggu) + '" target="_blank" rel="noopener">' + UI.icon('cloud') + 'PDF rasmi minggu ini di Drive</a></div>'
            : res.disahkan_semua ? '<div class="small muted" style="margin-top:6px">Semua RPH telah disahkan. PDF rasmi disimpan ke Drive secara automatik apabila guru ini membuka sistem, atau tekan <b>Simpan ke Drive</b> sekarang.</div>' : '') + '</div>' +
          (n ? docs.map(function (h) { return '<div class="paper">' + h + '</div>'; }).join('') : '<div class="card"><div class="empty">' + UI.icon('table') + 'Tiada RPH untuk minggu ini.</div></div>');
      }

      v.addEventListener('change', function (e) {
        if (e.target.id === 'sel-minggu') { mid = e.target.value; load(); }
        if (e.target.id === 'sel-guru') { guru = e.target.value; load(); }
      });
      UI.on(v, 'click', '[data-print]', function () {
        var docs = dokumen();
        Templates.print(docs.map(function (h, i) { return '<div' + (i < docs.length - 1 ? ' class="pb"' : '') + '>' + h + '</div>'; }).join(''), namaFail());
      });
      UI.on(v, 'click', '[data-drive]', function (e, b) {
        UI.run(b, async function () {
          var x = await ERPH.pdfMinggu.simpan(mid, guru);
          if (x.demo) { UI.toast('Mod demo: simpanan ke Google Drive aktif dalam sistem sebenar sahaja.'); return; }
          UI.toast('PDF rasmi minggu ini disimpan ke Google Drive.', 'ok'); await load();
        }).catch(function () { });
      });
      UI.on(v, 'click', '[data-pdf]', function (e, b) {
        UI.run(b, async function () {
          var docs = dokumen(), pdf = await Templates.htmlListToPdf(docs, 'p', function (i, t) { b.setAttribute('title', 'Menjana ' + i + '/' + t); });
          pdf.save(namaFail() + '.pdf'); UI.toast('PDF dimuat turun (' + docs.length + ' halaman).', 'ok');
        }).catch(function () { });
      });
      await load();
    }
  };
})();
