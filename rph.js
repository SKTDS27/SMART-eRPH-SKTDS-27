/* Halaman: Pengisian RPH */
(function () {
  'use strict';
  var esc = UI.esc;

  function nk(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  /** Blok butiran RPH (dipakai juga oleh halaman lain) */
  function detailHtml(r) {
    function item(l, t) { return '<div><dt>' + l + '</dt><dd>' + (esc(t) || '—') + '</dd></div>'; }
    return '<dl class="rph-detail" style="margin-bottom:0">' + item('Tajuk / Tema / Bidang', r.tajuk) + item('Standard Kandungan', r.standard_kandungan) + item('Standard Pembelajaran', r.standard_pembelajaran) +
      item('Objektif Pembelajaran', r.objektif) + item('Kriteria Kejayaan', r.kriteria) +
      item('Aktiviti PdPc', [r.aktiviti, r.aktiviti_pengembangan].filter(Boolean).join('\n')) + item('Refleksi', r.refleksi) + '</dl>';
  }
  ERPH.rphDetailHtml = detailHtml;

  /**
   * Draf automatik: tulisan yang BELUM disimpan ke pelayan disimpan sementara dalam pelayar peranti ini (localStorage),
   * supaya tidak hilang jika talian putus, telefon tertutup atau halaman ditutup. Berasingan bagi setiap pengguna; luput selepas 14 hari.
   *   kunci: 'rph:<id>' (RPH sedia ada) | 'baru:<minggu>:<masa>' (RPH baharu) | 'ref:<id>' (refleksi)
   */
  var Draf = {
    HARI: 14,
    awalan: function () { return 'erph_draf:' + ERPH.S.user.emel + ':'; },
    ambil: function (k) {
      try {
        var d = JSON.parse(localStorage.getItem(Draf.awalan() + k) || 'null');
        if (d && Date.now() - d.masa > Draf.HARI * 86400000) { Draf.buang(k); return null; }
        return d;
      } catch (e) { return null; }
    },
    /** Pulangkan false jika pelayar tidak membenarkan simpanan (storan penuh / mod peribadi). */
    simpan: function (k, d) {
      try { localStorage.setItem(Draf.awalan() + k, JSON.stringify(Object.assign({ masa: Date.now() }, d))); return true; } catch (e) { return false; }
    },
    buang: function (k) { try { localStorage.removeItem(Draf.awalan() + k); } catch (e) { /* abaikan */ } },
    senarai: function () {
      var aw = Draf.awalan(), kunci = [], out = [];
      try { for (var i = 0; i < localStorage.length; i++) { var n = localStorage.key(i); if (n && n.indexOf(aw) === 0) kunci.push(n.slice(aw.length)); } } catch (e) { return out; }
      kunci.forEach(function (k) { if (k.indexOf('ref:') === 0) { Draf.ambil(k); return; } var d = Draf.ambil(k); if (d && d.medan) out.push(Object.assign({ kunci: k }, d)); });
      return out.sort(function (a, b) { return b.masa - a.masa; });
    },
    jam: function (ms) { var d = new Date(ms); function p(n) { return (n < 10 ? '0' : '') + n; } return p(d.getHours()) + ':' + p(d.getMinutes()); },
    bila: function (ms) { var d = new Date(ms); return UI.fmtShort(d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()) + ', ' + Draf.jam(ms); }
  };
  ERPH.draf = Draf;

  function cutiNama(iso) {
    var c = (ERPH.S.cuti || []).filter(function (x) { return iso >= x.mula && iso <= x.tamat; })[0];
    return c ? c.nama : '';
  }

  /** Muat turun PDF RPH (dirender daripada templat BM/BI/Jawi/Arab) */
  ERPH.rphPdf = async function (r, opt) {
    opt = opt || {};
    // RPH yang sudah disahkan membawa blok pengesahan (status, ulasan, tandatangan penyemak)
    var html = Templates.rphHtml(r, { sekolah: ERPH.S.tetapan.nama_sekolah, moto: ERPH.S.tetapan.moto, pengesahan: r.status === 'Disahkan', tandatangan: opt.tandatangan });
    var jam = (r.masa_mula + '-' + r.masa_tamat).replace(/:/g, '.');   // masa dalam nama fail: kelas yang sama boleh diajar dua kali sehari
    var pdf = await Templates.htmlToPdf(html, 'p'), name = Templates.safeName((r.relief_id ? 'RPH RELIEF ' : 'RPH ') + r.tarikh + ' ' + jam + ' ' + r.subjek + ' ' + r.kelas) + '.pdf';
    if (opt.drive) {
      return ERPH.api('rph.simpanDrive', { id: r.id, pdf_base64: Templates.pdfBase64(pdf) }, { quiet: !!opt.quiet });
    }
    pdf.save(name);
    return { nama: name };
  };

  ERPH.pages.rph = {
    detailHtml: detailHtml,
    render: async function (v, ctx) {
      var S = ERPH.S, me = S.user;
      var mid = (ctx.params && ctx.params.get('m')) || S.mingguSemasa || (S.minggu.length ? S.minggu[S.minggu.length - 1].id : '');
      var pre = null;
      try { pre = JSON.parse(sessionStorage.getItem('erph_prefill') || 'null'); sessionStorage.removeItem('erph_prefill'); } catch (e) { pre = null; }
      if (pre && pre.minggu_id) mid = pre.minggu_id;
      var res = { rph: [], kunci: '', tertunggak: false }, open = {};

      if (!S.minggu.length) {
        v.innerHTML = '<div class="page-head"><div><div class="eyebrow">Modul RPH</div><h1>Pengisian RPH</h1></div></div><div class="alert warn">' + UI.icon('alert') + '<div class="grow"><b>Minggu persekolahan belum ditetapkan</b>Minta pentadbir menambah minggu persekolahan dalam Tetapan.</div></div>';
        return;
      }

      async function load() { res = await ERPH.api('rph.senarai', { minggu_id: mid }); draw(); }

      function bolehEdit(r) { return r.status === 'Draf' || r.status === 'Perlu Pembetulan'; }

      function ringkasSlot(r) { return UI.fmtDayName(r.tarikh) + ' ' + r.masa_mula + '–' + r.masa_tamat + ' ' + r.subjek + ' ' + r.kelas; }
      /** Draf kosong daripada jadual lama: guru melihat senarainya dan memutuskan. */
      function lapukBanner() {
        var l = res.draf_lapuk || [];
        if (!l.length || res.kunci) return '';
        return '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('calendar') + '<div class="grow"><b>' + l.length + ' draf kosong tidak sepadan dengan Jadual Waktu</b>Jadual anda mungkin telah berubah: ' +
          l.slice(0, 4).map(function (r) { return esc(ringkasSlot(r)); }).join('; ') + (l.length > 4 ? '; dan ' + (l.length - 4) + ' lagi' : '') + '.</div>' +
          '<button class="btn sm" data-top="gantiLapuk" type="button">' + UI.icon('refresh') + 'Ganti ikut jadual baharu</button></div>';
      }
      function cutiBanner() {
        var l = res.cuti || [];
        if (!l.length) return '';
        // hari berturutan dengan nama sama digabungkan
        var kump = [];
        l.forEach(function (c) { var z = kump[kump.length - 1]; if (z && z.nama === c.nama && ERPH_CORE.util.addDays(z.b, 1) === c.tarikh) z.b = c.tarikh; else kump.push({ nama: c.nama, a: c.tarikh, b: c.tarikh }); });
        var teks = kump.map(function (k) { return esc(k.nama) + ' (' + esc(k.a === k.b ? UI.fmtDayName(k.a) + ', ' + UI.fmtShort(k.a) : UI.fmtRange(k.a, k.b)) + ')'; }).join(' · ');
        return '<div class="alert info" style="margin-bottom:14px">' + UI.icon('calendar') + '<div class="grow"><b>' + (res.minggu_cuti ? 'Minggu ini cuti — tiada RPH perlu dihantar' : 'Ada cuti minggu ini') + '</b>' + teks +
          (res.minggu_cuti ? '' : '. RPH tidak perlu diisi pada hari tersebut.') + '</div>' +
          (res.draf_cuti && !res.kunci ? '<button class="btn sm" data-top="buangCuti" type="button">' + UI.icon('trash') + 'Buang ' + res.draf_cuti + ' draf kosong</button>' : '') + '</div>';
      }

      /** RPH yang ditaip tetapi belum sempat disimpan (lihat Draf di atas). */
      function drafBanner() {
        var l = Draf.senarai().filter(function (d) {
          if (!ERPH.mingguById(d.mid)) return false;
          if (!d.id || d.mid !== mid) return true;
          var r = res.rph.filter(function (x) { return x.id === d.id; })[0];
          if (!r) { Draf.buang(d.kunci); return false; }   // RPH itu sudah dipadam
          return bolehEdit(r);
        });
        if (!l.length) return '';
        return '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('clock') + '<div class="grow"><b>' + l.length + ' RPH ditaip tetapi belum disimpan</b>Tulisan ini disimpan sementara pada peranti ini sahaja. Sambung dan tekan Simpan.' +
          l.map(function (d) {
            var m = ERPH.mingguById(d.mid), o = d.medan;
            return '<div class="row between" data-draf="' + esc(d.kunci) + '" style="margin-top:8px"><span class="small">' + esc([o.subjek || 'Subjek belum dipilih', o.kelas, UI.fmtShort(o.tarikh)].filter(Boolean).join(' · ')) +
              ' <span class="muted">(Minggu ' + esc(m.no) + ', ditaip ' + esc(Draf.bila(d.masa)) + ')</span></span><span class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm primary" data-draf-sambung type="button">Sambung</button>' +
              '<button class="btn sm" data-draf-buang type="button">Buang</button></span></div>';
          }).join('') + '</div></div>';
      }

      /** Buka semula tulisan yang belum disimpan. */
      async function sambung(kunci) {
        var dr = Draf.ambil(kunci); if (!dr) return draw();
        if (dr.mid !== mid) { mid = dr.mid; open = {}; history.replaceState(null, '', '#/rph?m=' + encodeURIComponent(mid)); await load(); }
        if (dr.id) {
          var r = res.rph.filter(function (x) { return x.id === dr.id; })[0];
          if (!r || !bolehEdit(r)) { UI.toast(r ? 'RPH ini sudah dihantar. Tarik balik dahulu untuk menyambung.' : 'RPH ini sudah dipadam.', 'err'); return; }
          if (dr.asas !== r.dikemaskini && !(await UI.confirm({ title: 'RPH telah berubah', message: 'RPH ini telah disimpan semula selepas tulisan sementara ini dibuat, mungkin melalui peranti lain. Buka juga tulisan sementara ini?', note: 'Versi yang tersimpan hanya diganti jika anda menekan Simpan.', ok: 'Buka' }))) return;
          return openEditor(r, null, { kunci: kunci, draf: dr });
        }
        if (res.kunci && !dr.medan.relief_id) { UI.toast(res.kunci, 'err'); return; }
        var o = dr.medan, sama = res.rph.some(function (x) { return x.tarikh === o.tarikh && x.masa_mula === o.masa_mula && nk(x.kelas) === nk(o.kelas) && nk(x.subjek) === nk(o.subjek); });
        if (sama && !(await UI.confirm({ title: 'RPH ini mungkin sudah disimpan', message: 'Sudah ada RPH dengan tarikh, masa, subjek dan kelas yang sama. Jika disimpan, ia akan menjadi RPH kedua. Buka juga?', ok: 'Buka' }))) return;
        openEditor(null, null, { kunci: kunci, draf: dr });
      }
      /** Kemas Kini: tawarkan tulisan yang belum disimpan jika ada. */
      async function bukaEdit(r) {
        var k = 'rph:' + r.id, dr = Draf.ambil(k);
        if (dr && await UI.confirm({ title: 'Ada tulisan belum disimpan', message: 'Perubahan pada ' + Draf.bila(dr.masa) + ' belum sempat disimpan. Sambung daripada tulisan itu?' + (dr.asas !== r.dikemaskini ? ' (RPH ini telah disimpan semula selepas itu, mungkin melalui peranti lain.)' : ''), note: 'Pilih Batal untuk membuka versi yang tersimpan. Tulisan sementara akan diganti apabila anda mula menaip.', ok: 'Sambung' })) {
          return openEditor(r, null, { kunci: k, draf: dr });
        }
        openEditor(r);
      }

      function btns(r) {
        var edit = bolehEdit(r), b = '';
        if (edit) b += '<button class="btn sm" data-a="edit" type="button">' + UI.icon('edit') + 'Kemas Kini</button>' + (r.status === 'Perlu Pembetulan' ? '<button class="btn sm teal" data-a="hantar" type="button">' + UI.icon('send') + 'Hantar Semula</button>' : r.relief_id ? '<button class="btn sm teal" data-a="hantar" type="button">' + UI.icon('send') + 'Hantar</button>' : '');
        else b += '<button class="btn sm" data-a="lihat" type="button">' + UI.icon('eye') + (open[r.id] ? 'Tutup' : 'Lihat') + '</button>';
        if (r.status === 'Dihantar') b += '<button class="btn sm" data-a="tarik" type="button">' + UI.icon('undo') + 'Tarik Balik</button>';
        b += '<button class="btn sm" data-a="refleksi" type="button">' + UI.icon('message') + 'Refleksi</button>';
        b += (ERPH_CORE.util.tiadaPbd(r.subjek) ? '' : '<button class="btn sm" data-a="pbd" type="button">' + UI.icon('clipboard') + 'PBD</button>') + '<button class="btn sm" data-a="pdf" type="button">' + UI.icon('pdf') + 'PDF</button>' +
          '<button class="btn sm" data-a="drive" type="button">' + UI.icon('cloud') + 'Simpan ke Drive</button>';
        if (edit) b += '<button class="btn sm danger icon" data-a="padam" type="button" title="Padam" aria-label="Padam">' + UI.icon('trash') + '</button>';
        return b;
      }

      // Penghantaran dibuat sekali bagi seminggu penuh; penyelia hanya menerima RPH selepas butang ini ditekan
      /** Tarikh akhir hantaran minggu ini (jika sekolah menetapkannya). */
      function akhirTeks() {
        if (!res.tarikh_akhir) return '';
        return res.lepas_akhir ? '<div style="margin-top:4px"><b style="display:inline;color:var(--red, #a8322a)">Tarikh akhir sudah lepas</b> (' + esc(UI.fmtMasa(res.tarikh_akhir)) + '). Hantaran akan ditanda lewat.</div>'
          : '<div style="margin-top:4px">Tarikh akhir: <b style="display:inline">' + esc(UI.fmtMasa(res.tarikh_akhir)) + '</b></div>';
      }
      function hantarBanner(m, st, locked) {
        var belum = st.draf + st.betul, k = (res.slot_kosong || []).length, ada = (res.tanpa_rph || []).length;
        var waktu = '<b>' + k + ' waktu mengajar</b> dalam Jadual Waktu belum ada RPH.';
        if (belum) {
          return '<div class="alert info" style="margin-bottom:14px">' + UI.icon('send') + '<div class="grow"><b>' + belum + ' RPH belum dihantar</b>Isi semua RPH minggu ini, kemudian hantar sekali gus. Penyelia hanya menerima RPH selepas anda menekan <b>Hantar Minggu Ini</b>.' + (k ? ' ' + waktu : '') + akhirTeks() + '</div>' +
            '<button class="btn primary" data-top="hantarMinggu" type="button">' + UI.icon('send') + 'Hantar Minggu Ini</button></div>';
        }
        if (k && !st.j) {
          return '<div class="alert info" style="margin-bottom:14px">' + UI.icon('calendar') + '<div class="grow"><b>Tidak mengajar langsung minggu ini?</b>Jika anda bercuti atau berkursus sepanjang minggu, nyatakan sebab bagi ' + k + ' waktu mengajar supaya minggu ini tidak dikira tertinggal.' + akhirTeks() + '</div>' +
            '<button class="btn" data-top="hantarMinggu" type="button">Nyatakan sebab</button></div>';
        }
        if (k) {
          return '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('alert') + '<div class="grow"><b>Minggu ini belum lengkap</b>' + st.j + ' RPH sudah dihantar, tetapi ' + waktu + ' Tambah RPH atau nyatakan sebab.' + akhirTeks() + '</div>' +
            '<button class="btn primary" data-top="hantarMinggu" type="button">Lengkapkan</button></div>';
        }
        if (!st.j && !ada) return '';
        return '<div class="alert ok" style="margin-bottom:14px">' + UI.icon('check') + '<div class="grow"><b>Minggu ' + esc(m ? m.no : '') + ' telah dihantar</b>' + (st.j ? 'Semua ' + st.j + ' RPH sudah sampai kepada penyelia. Gunakan <i>Tarik Balik</i> pada RPH jika perlu mengubah suai.' : '') +
          (ada ? ' ' + ada + ' waktu tanpa RPH direkodkan bersama sebabnya.' : '') +
          (res.dihantar_pada ? '<div style="margin-top:4px">Dihantar ' + esc(UI.fmtMasa(res.dihantar_pada)) + (res.lewat ? ' <span class="chip st-betul">Lewat</span>' : '') + '</div>' : '') + '</div>' +
          (res.pdf_minggu ? '<a class="btn sm" href="' + esc(res.pdf_minggu) + '" target="_blank" rel="noopener">' + UI.icon('cloud') + 'PDF rasmi</a>' : '') + '</div>';
      }

      /** Waktu dalam Jadual Waktu tanpa RPH: guru menyatakan sebab bagi setiap satu, atau menjana draf untuk diisi. */
      var SEBAB = ['Cuti sakit', 'Cuti rehat khas', 'Kursus / mesyuarat', 'Program atau acara sekolah', 'Peperiksaan', 'Diganti guru relief', 'Kelas digabungkan'];
      function dialogSebab(m) {
        var l = res.slot_kosong;
        function baris(s, i) {
          var lain = s.sebab && SEBAB.indexOf(s.sebab) < 0;
          return '<div class="mini-item" data-i="' + i + '" style="flex-wrap:wrap"><div style="flex:1 1 190px;min-width:0"><b>' + esc(s.subjek) + '</b> <span class="muted">' + esc(s.kelas) + '</span><small>' + esc(UI.fmtDayName(s.tarikh)) + ', ' + esc(UI.fmtShort(s.tarikh)) + ' · ' + esc(s.masa_mula) + '–' + esc(s.masa_tamat) + '</small></div>' +
            '<div style="flex:1 1 190px"><select data-sebab aria-label="Sebab">' + UI.options(SEBAB.concat(['Lain-lain']), lain ? 'Lain-lain' : s.sebab, '— pilih sebab —') + '</select>' +
            '<input data-lain maxlength="200" placeholder="Nyatakan sebab" aria-label="Nyatakan sebab" style="margin-top:6px" value="' + esc(lain ? s.sebab : '') + '"' + (lain ? '' : ' hidden') + '></div></div>';
        }
        var d = UI.modal({
          title: l.length + ' waktu belum ada RPH',
          body: '<p class="small muted" style="margin-bottom:12px">Waktu di bawah ada dalam Jadual Waktu anda tetapi tiada RPH. Nyatakan sebab bagi setiap satu, atau jana draf jika anda mengajar pada waktu itu. Penyelia dapat melihat sebab ini.</p>' +
            (l.length > 1 ? '<div class="row" style="justify-content:flex-end;margin-bottom:8px"><button class="btn sm" data-sama type="button">Guna sebab pertama untuk semua</button></div>' : '') +
            '<div class="mini-list" style="max-height:none">' + l.map(baris).join('') + '</div>',
          footer: '<button class="btn" data-close type="button">Batal</button><button class="btn" data-jana type="button">' + UI.icon('wand') + 'Jana draf RPH</button><button class="btn primary" data-hantar type="button">' + UI.icon('send') + 'Hantar Minggu Ini</button>'
        });
        var rows = UI.$$('[data-i]', d.el);
        function nilai(r) { var s = r.querySelector('[data-sebab]').value; return s === 'Lain-lain' ? r.querySelector('[data-lain]').value.trim() : s; }
        function papar(r) { r.querySelector('[data-lain]').hidden = r.querySelector('[data-sebab]').value !== 'Lain-lain'; }
        d.el.addEventListener('change', function (e) { if (e.target.matches('[data-sebab]')) { var r = e.target.closest('[data-i]'); papar(r); if (e.target.value === 'Lain-lain') r.querySelector('[data-lain]').focus(); } });
        UI.on(d.el, 'click', '[data-sama]', function () {
          var a = rows[0]; if (!nilai(a)) { UI.toast('Pilih sebab pada waktu pertama dahulu.', 'err'); return; }
          rows.slice(1).forEach(function (r) { r.querySelector('[data-sebab]').value = a.querySelector('[data-sebab]').value; r.querySelector('[data-lain]').value = a.querySelector('[data-lain]').value; papar(r); });
        });
        UI.on(d.el, 'click', '[data-jana]', function (e, b) {
          UI.run(b, async function () { var r = await ERPH.api('rph.jana', { minggu_id: m.id, kosong: true }); d.close(); UI.toast(r.dijana + ' draf RPH dijana. Isi, kemudian hantar.', 'ok'); await load(); }).catch(function () { });
        });
        UI.on(d.el, 'click', '[data-hantar]', function (e, b) {
          var tiada = rows.filter(function (r) { return nilai(r).length < 3; })[0];
          if (tiada) { UI.toast('Nyatakan sebab bagi setiap waktu (sekurang-kurangnya 3 huruf).', 'err'); tiada.scrollIntoView({ block: 'center' }); tiada.querySelector(tiada.querySelector('[data-lain]').hidden ? '[data-sebab]' : '[data-lain]').focus(); return; }
          UI.run(b, async function () { await hantarMinggu(m, rows.map(function (r, i) { return { kunci: l[i].kunci, sebab: nilai(r) }; })); d.close(); }).catch(function () { });
        });
      }
      /** Hantar ke pelayan. Pulangkan false jika ada RPH belum lengkap (diterangkan dalam dialog). */
      async function hantarMinggu(m, sebab) {
        var x;
        try { x = await ERPH.api('rph.hantarMinggu', { minggu_id: m.id, sebab: sebab || [] }); }
        catch (er) {
          if (er && er.code === 'SAH') { UI.modal({ title: 'Minggu belum boleh dihantar', body: '<p>' + esc(er.message) + '</p><p class="hint" style="margin-top:8px">Tiada RPH yang dihantar. Lengkapkan RPH di atas, kemudian tekan Hantar Minggu Ini semula.</p>', footer: '<button class="btn primary" data-close type="button">Faham</button>' }); return false; }
          if (er && er.code === 'SLOT' && !sebab) { await load(); if ((res.slot_kosong || []).length) { dialogSebab(m); return false; } }
          throw er;
        }
        UI.toast(x.dihantar ? x.dihantar + ' RPH Minggu ' + x.minggu_no + ' dihantar kepada penyelia.' : 'Minggu ' + x.minggu_no + ' direkodkan lengkap.', 'ok');
        autoDriveSemua(x.rph); await load(); await refreshBadge();
        return true;
      }

      /** Kelas sudah berlalu tetapi refleksinya masih kosong. */
      function perluRefleksi(r) { return r.status !== 'Draf' && r.tarikh < S.hariIni && !String(r.refleksi || '').trim(); }

      function draw() {
        var m = ERPH.mingguById(mid), list = res.rph, locked = !!res.kunci;
        var st = { j: list.length, sah: 0, tunggu: 0, betul: 0, draf: 0 };
        list.forEach(function (r) { if (r.status === 'Disahkan') st.sah++; else if (r.status === 'Dihantar') st.tunggu++; else if (r.status === 'Perlu Pembetulan') st.betul++; else st.draf++; });
        var pct = st.j ? Math.round((st.sah + st.tunggu) / st.j * 100) : 0;
        v.innerHTML =
          '<div class="page-head"><div><div class="eyebrow">Modul RPH</div><h1>Pengisian RPH</h1><p>Pilih minggu persekolahan, kemudian tambah penyerahan RPH untuk setiap waktu mengajar.</p></div>' +
          '<div class="actions"><select id="sel-minggu" style="width:auto;max-width:330px">' + ERPH.weekOptions(mid) + '</select>' +
          '<button class="btn" data-top="salin" type="button"' + (locked ? ' disabled' : '') + '>' + UI.icon('copy') + 'Salin Minggu Lepas</button>' +
          '<button class="btn" data-top="jana" type="button"' + (locked ? ' disabled' : '') + ' title="Jana draf RPH daripada Jadual Waktu">' + UI.icon('wand') + 'Jana dari Jadual</button>' +
          '<button class="btn primary" data-top="tambah" type="button"' + (locked ? ' disabled' : '') + '>' + UI.icon('plus') + 'Tambah RPH</button></div></div>' +
          (locked ? '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('lock') + '<div class="grow"><b>Minggu dikunci</b>' + esc(res.kunci) + '</div></div>' : '') +
          (res.tertunggak ? '<div class="alert err" style="margin-bottom:14px">' + UI.icon('alert') + '<div class="grow"><b>Minggu ini telah ditutup — RPH anda belum lengkap</b>Anda masih dibenarkan mengisi dan menghantar RPH untuk minggu ini. Sila lengkapkan segera.</div></div>' : '') +
          '<div class="card" style="margin-bottom:14px"><div class="weekhead"><div><div class="eyebrow">Minggu ' + esc(m ? m.no : '') + ' · ' + (m && m.status === 'Tutup' ? 'Tutup' : 'Buka') + '</div>' +
          '<h2 style="font-size:19px;margin:3px 0">' + esc(m ? UI.fmtRange(m.mula, m.tamat).replace(/ – /, ' – ') : '') + '</h2>' +
          '<div class="small muted">' + st.j + ' RPH · ' + st.tunggu + ' menunggu · ' + st.sah + ' disahkan · ' + st.betul + ' perlu pembetulan · ' + st.draf + ' draf</div></div>' +
          '<div class="prog"><div class="row" style="justify-content:space-between;margin-bottom:5px"><span>Kemajuan penyerahan</span><b>' + pct + '%</b></div><div class="progress"><i style="width:' + pct + '%"></i></div></div></div></div>' +
          (S.bilKembali > st.betul ? '<div class="alert err" style="margin-bottom:14px">' + UI.icon('undo') + '<div class="grow"><b>' + (S.bilKembali - st.betul) + ' RPH dikembalikan dalam minggu lain</b>Baiki mengikut ulasan penyelia, kemudian hantar semula.</div><a class="btn sm" href="#/dashboard">Lihat senarai</a></div>' : '') +
          drafBanner() + cutiBanner() + lapukBanner() + hantarBanner(m, st, locked) +
          (list.length ? list.map(function (r) {
            return '<div class="rph-item" data-id="' + esc(r.id) + '"><div class="top-line"><h3>' + esc(r.subjek) + '</h3><span class="muted small">' + esc(r.kelas) + '</span>' + UI.statusChip(r.status) + UI.rphChips(r) + (perluRefleksi(r) ? '<span class="chip amber">Refleksi belum diisi</span>' : '') +
              (res.cuti || []).filter(function (c) { return c.tarikh === r.tarikh; }).map(function (c) { return '<span class="chip amber">Cuti: ' + esc(c.nama) + '</span>'; }).join('') +
              (r.pdf_url ? '<a class="chip teal" href="' + esc(r.pdf_url) + '" target="_blank" rel="noopener">' + UI.icon('cloud') + 'Di Drive</a>' : '') + '</div>' +
              '<div class="meta mono">' + esc(UI.fmtDate(r.tarikh)) + ', ' + esc(UI.fmtDayName(r.tarikh).toLowerCase()) + ' · ' + esc(r.masa_mula) + '–' + esc(r.masa_tamat) + (UI.durasi(r.masa_mula, r.masa_tamat) ? ' · ' + UI.durasi(r.masa_mula, r.masa_tamat) : '') + '</div>' +
              (r.relief_id || (r.tarikh_hantar && r.status !== 'Draf') ? '<div class="small muted" style="margin-top:3px">' + [r.relief_id ? 'Menggantikan ' + esc(r.relief_untuk) : '', r.tarikh_hantar && r.status !== 'Draf' ? 'Dihantar ' + esc(UI.fmtMasa(r.tarikh_hantar)) : ''].filter(Boolean).join(' · ') + '</div>' : '') +
              (r.ulasan ? '<div class="ulasan' + (r.status === 'Disahkan' ? ' ok' : '') + '" style="margin-top:10px"><b>Ulasan ' + esc(r.disemak_oleh || 'pentadbir') + ':</b> ' + esc(r.ulasan) + '</div>' : '') +
              '<div class="btns">' + btns(r) + '</div>' + (open[r.id] ? '<div style="margin-top:12px;border-top:1px dashed var(--line-2);padding-top:6px">' + detailHtml(r) + '</div>' : '') + '</div>';
          }).join('') : '<div class="card"><div class="empty">' + UI.icon('edit') + 'Belum ada RPH untuk minggu ini.<br>Tekan <b>Tambah RPH</b>, atau <b>Jana dari Jadual</b> / <b>Salin Minggu Lepas</b> untuk mula dengan cepat.</div></div>');
      }

      // ---------------------------------------------------------- editor RPH
      // pulih = { kunci, draf } apabila menyambung tulisan yang belum disimpan
      function openEditor(r, def, pulih) {
        var m = ERPH.mingguById(mid), midE = mid;
        var tAsal = (S.hariIni >= m.mula && S.hariIni <= m.tamat) ? S.hariIni : m.mula;
        while (cutiNama(tAsal) && tAsal < m.tamat) tAsal = ERPH_CORE.util.addDays(tAsal, 1);
        if (cutiNama(tAsal)) tAsal = m.mula;
        var d = r || Object.assign({ tarikh: tAsal, masa_mula: '07:30', masa_tamat: '08:30', subjek: '', tahun: '', kelas: '', tulisan: 'Rumi', templat: 'BM',
          tajuk: '', standard_kandungan: '', standard_pembelajaran: '', objektif: '', kriteria: '', aktiviti: '', refleksi: '' }, def || {});
        // RPH lama yang masih ada 'pengembangan' digabungkan ke dalam satu Aktiviti PdPc supaya tiada kandungan hilang
        if (d.aktiviti_pengembangan) { d = Object.assign({}, d, { aktiviti: [d.aktiviti, d.aktiviti_pengembangan].filter(Boolean).join('\n'), aktiviti_pengembangan: '' }); }
        if (def && def.subjek) { d.templat = ERPH_CORE.util.teka_templat(def.subjek); d.tulisan = d.templat === 'ARAB' ? 'Arab' : d.templat === 'JAWI' ? 'Jawi' : 'Rumi'; }
        if (pulih) d = Object.assign({}, d, pulih.draf.medan);
        var templatManual = !!r || !!pulih, relief = d.relief_id ? ' readonly' : '';   // RPH relief: tarikh, masa dan kelas mengikut tugas
        var pustakaRingkas = null;

        function ta(name, label, rows, hint) {
          return '<div class="field full" data-w="' + name + '"><label>' + label + '</label><textarea name="' + name + '" rows="' + rows + '" class="' + (d.tulisan !== 'Rumi' ? 'rtl' : '') + '">' + esc(d[name]) + '</textarea>' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
        }
        var tahunOpt = ['1', '2', '3', '4', '5', '6', 'Prasekolah'];
        // Subjek: senarai pilihan (DSKP dahulu) supaya nama subjek sentiasa sepadan dengan Pustaka
        function subjekHtml(selected) { return UI.subjekOptions(selected, pustakaRingkas, S.subjek); }
        var body = '<datalist id="dl-kel">' + S.kelas.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>' +
          (relief ? '<div class="alert info" style="margin-bottom:12px">' + UI.icon('users') + '<div class="grow"><b>RPH relief</b>Menggantikan ' + esc(d.relief_untuk) + '. Tarikh, masa dan kelas mengikut tugas yang ditetapkan pentadbir. Tukar subjek jika anda mengajar subjek lain.</div></div>' : '') +
          '<form id="f-rph" autocomplete="off">' + (relief && !r ? '<input type="hidden" name="relief_id" value="' + esc(d.relief_id) + '"><input type="hidden" name="relief_untuk" value="' + esc(d.relief_untuk) + '">' : '') + '<div class="fgrid c3">' +
          '<div class="field"><label>Tarikh</label><input type="date" name="tarikh" value="' + esc(d.tarikh) + '" min="' + esc(m.mula) + '" max="' + esc(m.tamat) + '" required' + relief + '><div class="hint" id="cuti-hint" style="color:var(--amber, #b45309)"></div></div>' +
          '<div class="field"><label>Masa mula</label><input type="time" name="masa_mula" value="' + esc(d.masa_mula) + '" required' + relief + '></div>' +
          '<div class="field"><label>Masa tamat</label><input type="time" name="masa_tamat" value="' + esc(d.masa_tamat) + '" required' + relief + '></div>' +
          '<div class="field"><label>Subjek</label><select name="subjek" required>' + subjekHtml(d.subjek) + '</select>' +
          '<input name="subjek_lain" placeholder="Taip nama subjek" hidden style="margin-top:6px"><div class="hint" id="sub-hint" style="color:var(--amber, #b45309)"></div></div>' +
          '<div class="field"><label>Tahun</label><select name="tahun">' + UI.options(tahunOpt, d.tahun, '— pilih —') + '</select></div>' +
          '<div class="field"><label>Kelas</label><input name="kelas" list="dl-kel" value="' + esc(d.kelas) + '" placeholder="cth: 1 Alamanda" required' + (d.kelas ? relief : '') + '></div>' +
          '<div class="field" style="grid-column:span 2"><label>Tulisan kandungan</label><div class="seg" id="seg-tulisan">' + ['Rumi', 'Arab', 'Jawi'].map(function (t) { return '<button type="button" data-t="' + t + '" class="' + (d.tulisan === t ? 'on' : '') + '">' + t + '</button>'; }).join('') + '</div><input type="hidden" name="tulisan" value="' + esc(d.tulisan) + '"></div>' +
          '<div class="field"><label>Templat PDF</label><select name="templat">' + UI.options([{ v: 'BM', l: 'Bahasa Melayu' }, { v: 'BI', l: 'Bahasa Inggeris' }, { v: 'JAWI', l: 'Jawi' }, { v: 'ARAB', l: 'Arab' }], d.templat) + '</select></div></div>' +
          '<div class="stdpick"><div class="row between"><div><b style="color:var(--navy);font-size:13px">Pustaka Standard (DSKP)</b><div class="hint" style="margin:0">Pilih standard daripada DSKP — teks akan dimasukkan ke medan di bawah.</div></div><button class="btn sm" type="button" id="btn-pus">' + UI.icon('book') + 'Pilih standard</button></div><div id="pus-box" hidden></div></div>' +
          '<div class="fgrid">' + ta('tajuk', 'Tajuk / Tema / Bidang', 2) + ta('standard_kandungan', 'Standard Kandungan', 3) + ta('standard_pembelajaran', 'Standard Pembelajaran', 4) +
          ta('objektif', 'Objektif Pembelajaran *', 3, 'cth: Pada akhir pembelajaran, murid dapat…') + ta('kriteria', 'Kriteria Kejayaan *', 3, 'cth: Murid dapat … dengan betul.') +
          ta('aktiviti', 'Aktiviti PdPc *', 9, 'Langkah-langkah aktiviti pengajaran dan pembelajaran (dari awal hingga akhir).') +
          ta('refleksi', 'Refleksi', 3, 'Boleh diisi selepas pengajaran selesai.') + '</div><div class="hint">* Wajib diisi sebelum RPH boleh dihantar, bersama Standard Kandungan atau Standard Pembelajaran.</div></form>';

        var modal = UI.modal({
          title: (r ? 'Kemas kini RPH' : 'Tambah RPH') + (relief ? ' relief' : ''), wide: true, sticky: true, body: body,
          onClose: function () { tutupDraf(); },
          footer: '<span class="hint" id="draf-st" style="margin:0 auto 0 0" role="status"></span><button class="btn" data-close type="button">Batal</button><button class="btn primary" data-save="draf" type="button">' + (r && r.status === 'Perlu Pembetulan' ? 'Simpan' : 'Simpan Draf') + '</button>' + (r && r.status === 'Perlu Pembetulan' ? '<button class="btn teal" data-save="hantar" type="button">' + UI.icon('send') + 'Simpan &amp; Hantar Semula</button>' : relief ? '<button class="btn teal" data-save="hantar" type="button">' + UI.icon('send') + 'Simpan &amp; Hantar</button>' : '')
        });
        var f = modal.el.querySelector('#f-rph');
        function setTulisan(t) {
          f.tulisan.value = t;
          UI.$$('#seg-tulisan button', modal.el).forEach(function (b) { b.classList.toggle('on', b.dataset.t === t); });
          ['tajuk', 'standard_kandungan', 'standard_pembelajaran', 'objektif', 'kriteria', 'aktiviti', 'refleksi'].forEach(function (n) { f[n].classList.toggle('rtl', t !== 'Rumi'); });
          if (!templatManual) { if (t === 'Arab') f.templat.value = 'ARAB'; else if (t === 'Jawi') f.templat.value = 'JAWI'; }
        }
        UI.on(modal.el, 'click', '#seg-tulisan button', function (e, b) { setTulisan(b.dataset.t); });
        f.templat.addEventListener('change', function () { templatManual = true; });
        var subLain = f.subjek_lain, subHint = modal.el.querySelector('#sub-hint');
        function pustakaInfo(v) { return (pustakaRingkas || []).filter(function (x) { return x.subjek === v; })[0]; }
        function setTemplatDariSubjek(v, pi) {
          if (templatManual || !v) return;
          var tp = (pi && pi.templat) || ERPH_CORE.util.teka_templat(v);
          f.templat.value = tp; setTulisan(tp === 'ARAB' ? 'Arab' : tp === 'JAWI' ? 'Jawi' : 'Rumi');
        }
        function subjekUI() {
          var v = f.subjek.value, lain = v === '__lain';
          subLain.hidden = !lain; subLain.required = lain;
          var ada = lain || !v || pustakaInfo(v);
          subHint.textContent = (!ada && pustakaRingkas && pustakaRingkas.length) ? 'Subjek ini tiada dalam Pustaka DSKP — Standard Kandungan/Pembelajaran perlu ditaip sendiri.' : '';
        }
        f.subjek.addEventListener('change', function () {
          var v = f.subjek.value; subjekUI();
          if (v === '__lain') { subLain.focus(); return; }
          setTemplatDariSubjek(v, pustakaInfo(v));
          var ps = box && box.querySelector('#pus-sub'); // selaraskan pemilih Pustaka jika sedang dibuka
          if (ps && v && UI.$$('option', ps).some(function (o) { return o.value === v; })) { ps.value = v; if (ps.onchange) ps.onchange(); }
        });
        subLain.addEventListener('change', function () { if (!templatManual && subLain.value.trim()) { f.templat.value = ERPH_CORE.util.teka_templat(subLain.value); } });
        function setSubjek(v) { if (!UI.$$('option', f.subjek).some(function (o) { return o.value === v; })) f.subjek.innerHTML = subjekHtml(v); f.subjek.value = v; subjekUI(); }
        // muat senarai subjek Pustaka (DSKP) sekali sahaja; kemas kini pilihan tanpa menukar pilihan semasa
        ERPH.api('pustaka.ringkas', {}, { quiet: true }).then(function (rows) {
          pustakaRingkas = rows || [];
          var belumUsik = JSON.stringify(medan()) === asal;
          f.subjek.innerHTML = subjekHtml(f.subjek.value); subjekUI(); // pilihan semasa ditanda oleh subjekHtml (ejaan DSKP jika sepadan)
          if (belumUsik) asal = akhir = JSON.stringify(medan()); // ejaan subjek diselaraskan sistem, bukan suntingan guru
        }).catch(function () { pustakaRingkas = []; });
        subjekUI();
        function cutiUI() { var c = cutiNama(f.tarikh.value); modal.el.querySelector('#cuti-hint').textContent = c ? 'Hari ini cuti: ' + c : ''; }
        f.tarikh.addEventListener('change', cutiUI); cutiUI();
        f.kelas.addEventListener('change', function () { var t = ERPH_CORE.util.tahunDariKelas(f.kelas.value); if (t && !f.tahun.value) f.tahun.value = t; });

        // ---- pustaka standard (DSKP): mata pelajaran -> tahun -> tajuk -> standard
        var box = modal.el.querySelector('#pus-box'), pusRows = [];
        modal.el.querySelector('#btn-pus').addEventListener('click', async function () {
          box.hidden = !box.hidden; if (box.hidden) return;
          if (!pustakaRingkas) { try { pustakaRingkas = await ERPH.api('pustaka.ringkas', {}); } catch (x) { pustakaRingkas = []; } }
          var info = {}, subs = [];
          pustakaRingkas.forEach(function (x) { if (!info[x.subjek]) { info[x.subjek] = x; subs.push(x.subjek); } });
          if (!subs.length) { box.innerHTML = '<div class="alert warn" style="margin-top:10px">' + UI.icon('alert') + '<div class="grow">Pustaka DSKP masih kosong. Pentadbir boleh mengimport dalam <b>Tetapan → Pustaka Standard</b>.</div></div>'; return; }
          var sv = nk(f.subjek.value === '__lain' ? f.subjek_lain.value : f.subjek.value);
          var cur = subs.filter(function (s) { return nk(s) === sv; })[0] || (sv && subs.filter(function (s) { return nk(s).indexOf(sv) === 0 || sv.indexOf(nk(s)) === 0; })[0]) || subs[0];
          var thnList = ['1', '2', '3', '4', '5', '6', 'Prasekolah'];
          box.innerHTML = '<div class="fgrid c3" style="margin-top:10px"><div class="field" style="margin:0"><label>Mata pelajaran</label><select id="pus-sub">' + UI.options(subs, cur) + '</select></div>' +
            '<div class="field" style="margin:0"><label>Tahun</label><select id="pus-thn">' + UI.options(thnList, f.tahun.value || '', '— semua tahun —') + '</select></div>' +
            '<div class="field" style="margin:0"><label>Tajuk</label><select id="pus-tjk"><option value="">— semua tajuk —</option></select></div></div>' +
            '<div class="field" style="margin:8px 0 0"><label>Cari</label><input id="pus-q" placeholder="kata kunci dalam tajuk / standard"></div><div id="pus-list" class="stdlist"></div>' +
            '<div class="row between" style="margin-top:8px"><span class="hint" id="pus-n"></span><button class="btn sm teal" type="button" id="pus-add">Masukkan yang dipilih</button></div>';
          var $s = function (id) { return box.querySelector(id); };
          function cari() {
            ERPH.api('pustaka.cari', { subjek: $s('#pus-sub').value, tahun: $s('#pus-thn').value, tajuk: $s('#pus-tjk').value, q: $s('#pus-q').value }, { quiet: true }).then(function (rows) {
              pusRows = rows; var lastSk = '';
              $s('#pus-n').textContent = rows.length + ' standard dijumpai' + (rows.length >= 400 ? ' (dihadkan — pilih tajuk atau guna carian)' : '');
              $s('#pus-list').innerHTML = rows.length ? rows.map(function (x, i) {
                var h = ''; if (x.standard_kandungan !== lastSk) { lastSk = x.standard_kandungan; h = '<div class="sk">' + esc(x.standard_kandungan) + '</div>'; }
                return h + '<label><input type="checkbox" data-i="' + i + '"><span>' + esc(x.standard_pembelajaran) + '</span></label>';
              }).join('') : '<div class="empty" style="padding:14px">Tiada padanan.</div>';
            });
          }
          function muatTajuk() {
            ERPH.api('pustaka.tajuk', { subjek: $s('#pus-sub').value, tahun: $s('#pus-thn').value }, { quiet: true }).then(function (tj) {
              $s('#pus-tjk').innerHTML = '<option value="">— semua tajuk (' + tj.length + ') —</option>' + tj.map(function (x) { return '<option value="' + esc(x.tajuk) + '">' + esc(x.tajuk) + '</option>'; }).join('');
              cari();
            });
          }
          $s('#pus-sub').onchange = muatTajuk; $s('#pus-thn').onchange = muatTajuk; $s('#pus-tjk').onchange = cari; $s('#pus-q').oninput = UI.debounce(cari, 300);
          $s('#pus-add').onclick = function () {
            var sel = UI.$$('input[data-i]:checked', box).map(function (c) { return pusRows[+c.dataset.i]; });
            if (!sel.length) { UI.toast('Tandakan sekurang-kurangnya satu standard.'); return; }
            function add(el, line) { line = (line || '').trim(); if (!line) return; var c = el.value.trim(); if (c.indexOf(line) >= 0) return; el.value = c ? c + '\n' + line : line; }
            sel.forEach(function (x) { add(f.standard_kandungan, x.standard_kandungan); add(f.standard_pembelajaran, x.standard_pembelajaran); });
            // Tajuk, subjek, tahun & templat diisi daripada pilihan DSKP (hanya jika masih kosong / belum ditetapkan manual)
            var tj = $s('#pus-tjk').value || sel[0].tajuk || ''; if (tj && tj !== '(tanpa tajuk)' && !f.tajuk.value.trim()) f.tajuk.value = tj;
            var pi = info[$s('#pus-sub').value] || {};
            if (!f.subjek.value || (f.subjek.value === '__lain' && !f.subjek_lain.value.trim())) setSubjek($s('#pus-sub').value);
            if (!f.tahun.value && $s('#pus-thn').value) f.tahun.value = $s('#pus-thn').value;
            if (!templatManual && pi.templat) { f.templat.value = pi.templat; setTulisan(pi.templat === 'ARAB' ? 'Arab' : pi.templat === 'JAWI' ? 'Jawi' : 'Rumi'); }
            UI.toast(sel.length + ' standard dimasukkan.', 'ok');
          };
          muatTajuk();
        });
        // ---- Bantu tulis dengan AI: menyediakan prompt untuk AI percuma pilihan guru (tiada kunci/token/kos dalam sistem ini)
        modal.el.querySelector('[data-w="objektif"]').insertAdjacentHTML('beforebegin',
          '<div class="field full ai-row" style="margin:4px 0 8px"><button class="btn sm" type="button" id="btn-ai">' + UI.icon('sparkle') + 'Bantu tulis dengan AI</button>' +
          '<span class="hint">Objektif, kriteria dan aktiviti sekali gus. Percuma, guna akaun AI anda sendiri (ChatGPT, Gemini atau Claude).</span></div>');
        function salinTeks(t) {
          if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).catch(function () { return salinLama(t); });
          return Promise.resolve(salinLama(t));
        }
        function salinLama(t) {
          var x = document.createElement('textarea'); x.value = t; x.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(x); x.select();
          var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } x.remove(); return ok;
        }
        modal.el.querySelector('#btn-ai').addEventListener('click', function () {
          if (!ERPH_CORE.util.promptAktiviti || !ERPH_CORE.util.asingkanAI) { UI.toast('Fail core.js di GitHub masih versi lama. Muat naik core.js terbaru, kemudian tekan Ctrl+Shift+R.', 'err'); return; }
          var pend = ['Pembelajaran berasaskan inkuiri', 'Pembelajaran berasaskan permainan', 'Pembelajaran koperatif (kumpulan)', 'Pembelajaran berasaskan projek', 'Bercerita / main peranan', 'Pembelajaran kontekstual', 'Pemulihan (murid lemah)', 'Pengayaan (murid cemerlang)'];
          var BAHAGIAN = [['objektif', 'Objektif Pembelajaran'], ['kriteria', 'Kriteria Kejayaan'], ['aktiviti', 'Aktiviti PdPc']];
          // objektif dan kriteria sudah ditulis guru -> cadangkan aktiviti sahaja
          var penuh = !(f.objektif.value.trim() && f.kriteria.value.trim());
          var ai = UI.modal({
            title: 'Bantu tulis dengan AI', wide: true, sticky: true,
            body: '<div class="field full"><label>Apa yang mahu ditulis?</label><div class="seg" id="ai-mod" style="flex-wrap:wrap"><button type="button" data-m="penuh">Objektif, kriteria dan aktiviti</button><button type="button" data-m="aktiviti">Aktiviti sahaja</button></div></div>' +
              (f.standard_pembelajaran.value.trim() ? '' : '<div class="alert warn" style="margin:10px 0"><div class="grow"><b>Standard Pembelajaran masih kosong</b>Pilih standard daripada DSKP dahulu supaya objektif dan aktiviti yang ditulis AI tepat.</div></div>') +
              '<ol class="ai-steps" style="margin-top:12px"><li>Semak prompt di bawah (boleh diubah suai).</li>' +
              '<li>Tekan <b>Salin &amp; buka</b> pada AI pilihan anda, kemudian <b>tampal</b> prompt (Ctrl+V, atau tekan lama → Tampal) dan hantar.</li>' +
              '<li>Salin jawapan AI, tampal di kotak <b>Jawapan AI</b> di bawah, semak bahagian yang dikesan, kemudian tekan <b>Masukkan ke RPH</b>.</li></ol>' +
              '<div class="fgrid"><div class="field"><label>Pendekatan (pilihan)</label><select id="ai-pend">' + UI.options(pend, '', '— biar AI cadangkan —') + '</select></div>' +
              '<div class="field"><label>Catatan tambahan (pilihan)</label><input id="ai-cat" maxlength="300" placeholder="cth: kelas besar, tiada projektor"></div></div>' +
              '<div class="field full"><label>Prompt untuk AI</label><textarea id="ai-prompt" class="ai-prompt" rows="9"></textarea></div>' +
              '<div class="ai-links"><button class="btn primary sm" type="button" id="ai-salin">' + UI.icon('copy') + 'Salin prompt</button><span class="hint" style="margin:0">Salin &amp; buka:</span>' +
              '<a class="btn sm" data-ai href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT</a>' +
              '<a class="btn sm" data-ai href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">Gemini</a>' +
              '<a class="btn sm" data-ai href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Claude</a></div>' +
              '<div class="field full"><label>Jawapan AI (tampal di sini)</label><textarea id="ai-jwp" rows="8" class="' + (f.tulisan.value !== 'Rumi' ? 'rtl' : '') + '" placeholder="Tampal keseluruhan jawapan AI di sini…"></textarea>' +
              '<div id="ai-kesan" aria-live="polite"></div>' +
              '<div class="hint">Tanda markdown (** dan #) akan dibuang secara automatik. Semak jawapan supaya selaras dengan DSKP dan sesuai dengan kelas anda. Jangan masukkan nama murid atau maklumat peribadi.</div></div>',
            footer: '<button class="btn" data-close type="button">Tutup</button><button class="btn teal" type="button" id="ai-guna">' + UI.icon('check') + 'Masukkan ke RPH</button>'
          });
          var $a = function (s) { return ai.el.querySelector(s); };
          function jana() { $a('#ai-prompt').value = ERPH_CORE.util.promptAktiviti(medan(), { penuh: penuh, pendekatan: $a('#ai-pend').value, catatan: $a('#ai-cat').value }); }
          function mod(p) { penuh = p; UI.$$('#ai-mod button', ai.el).forEach(function (b) { var on = (b.dataset.m === 'penuh') === p; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); jana(); kesan(); }
          // Bahagian yang dikesan dalam jawapan. Kotak RPH yang sudah berisi tidak ditanda, jadi tidak ditimpa tanpa pilihan guru.
          var hasil = {};
          function kesan() {
            var t = $a('#ai-jwp').value, el = $a('#ai-kesan'), nota = '';
            hasil = ERPH_CORE.util.asingkanAI(t);
            if (!Object.keys(hasil).length) {
              var semua = ERPH_CORE.util.bersihkanAI(t); hasil = semua ? { aktiviti: semua } : {};
              if (semua && penuh) nota = 'Penanda [OBJEKTIF], [KRITERIA] dan [AKTIVITI] tidak dijumpai, jadi semua teks dikira sebagai Aktiviti PdPc. Tambah penanda itu dalam teks di atas untuk mengasingkannya.';
            } else if (penuh) {
              var tiada = BAHAGIAN.filter(function (b) { return !hasil[b[0]]; }).map(function (b) { return b[1]; });
              if (tiada.length) nota = 'Tidak dijumpai dalam jawapan: ' + tiada.join(', ') + '.';
            }
            el.innerHTML = BAHAGIAN.filter(function (b) { return hasil[b[0]]; }).map(function (b) {
              var isi = !!f[b[0]].value.trim();
              return '<label style="display:flex;gap:9px;align-items:flex-start;margin:8px 0 0;font-weight:400;cursor:pointer"><input type="checkbox" data-bhg="' + b[0] + '"' + (isi ? '' : ' checked') + ' style="width:18px;height:18px;flex:none;margin:1px 0 0">' +
                '<span><b>' + b[1] + '</b><br><span class="hint" style="margin:0">' + (isi ? 'Sudah ada teks anda. Tanda untuk menggantikannya.' : 'Kotak masih kosong, akan diisi.') + '</span></span></label>';
            }).join('') + (nota ? '<div class="hint" style="color:var(--amber, #b45309);margin-top:8px">' + esc(nota) + '</div>' : '');
          }
          UI.on(ai.el, 'click', '#ai-mod button', function (e, b) { mod(b.dataset.m === 'penuh'); });
          $a('#ai-jwp').addEventListener('input', kesan);
          mod(penuh);
          $a('#ai-pend').addEventListener('change', jana); $a('#ai-cat').addEventListener('change', jana);
          function salin() {
            return Promise.resolve(salinTeks($a('#ai-prompt').value)).then(function (ok) {
              if (ok === false) { UI.toast('Salin tidak berjaya. Pilih teks prompt dan salin sendiri.', 'err'); $a('#ai-prompt').select(); }
              else UI.toast('Prompt disalin. Tampal di AI pilihan anda.', 'ok');
            });
          }
          $a('#ai-salin').addEventListener('click', salin);
          UI.$$('a[data-ai]', ai.el).forEach(function (a) { a.addEventListener('click', function () { salin(); }); });
          $a('#ai-guna').addEventListener('click', function () {
            if (!Object.keys(hasil).length) { UI.toast('Tampal jawapan AI dahulu.'); $a('#ai-jwp').focus(); return; }
            var pilih = UI.$$('[data-bhg]:checked', ai.el).map(function (x) { return x.dataset.bhg; });
            if (!pilih.length) { UI.toast('Tanda bahagian yang mahu dimasukkan.'); $a('[data-bhg]').focus(); return; }
            pilih.forEach(function (k) { f[k].value = hasil[k]; });
            ai.close(); UI.toast('Dimasukkan: ' + BAHAGIAN.filter(function (b) { return pilih.indexOf(b[0]) >= 0; }).map(function (b) { return b[1]; }).join(', ') + '. Semak sebelum menyimpan.', 'ok'); f[pilih[0]].focus();
          });
        });

        /** Isi borang semasa sebagai medan RPH. */
        function medan() {
          var o = Object.fromEntries(new FormData(f));
          if (o.subjek === '__lain') o.subjek = (o.subjek_lain || '').trim().replace(/\s+/g, ' ');
          delete o.subjek_lain;
          return o;
        }

        // ---- draf automatik: simpan sementara pada peranti semasa menaip
        var current = r, kunci = pulih ? pulih.kunci : (r ? 'rph:' + r.id : 'baru:' + midE + ':' + Date.now().toString(36));
        var akhir = JSON.stringify(medan()), asal = pulih ? null : akhir, adaDraf = !!pulih, stEl = modal.el.querySelector('#draf-st');
        if (pulih) stEl.textContent = 'Tulisan ' + Draf.bila(pulih.draf.masa) + ' dipulihkan';
        function simpanDraf() {
          var o = medan(), s = JSON.stringify(o);
          if (s === akhir) return;
          akhir = s;
          if (s === asal) { Draf.buang(kunci); adaDraf = false; stEl.textContent = ''; return; }
          adaDraf = Draf.simpan(kunci, { mid: midE, id: current ? current.id : '', asas: current ? current.dikemaskini : '', medan: o });
          stEl.textContent = adaDraf ? 'Disimpan sementara ' + Draf.jam(Date.now()) : 'Simpanan sementara tidak dibenarkan pelayar ini';
        }
        // Semakan berkala turut menangkap isian daripada Pustaka DSKP dan AI; pagehide/visibilitychange menangkap telefon dikunci atau tab ditutup
        var jamDraf = setInterval(simpanDraf, 1500);
        window.addEventListener('pagehide', simpanDraf); document.addEventListener('visibilitychange', simpanDraf);
        function hentiDraf() { clearInterval(jamDraf); window.removeEventListener('pagehide', simpanDraf); document.removeEventListener('visibilitychange', simpanDraf); }
        function tutupDraf() {
          if (selesai) return;
          simpanDraf(); hentiDraf();
          if (adaDraf) { UI.toast('Belum disimpan ke sistem. Tulisan anda disimpan sementara pada peranti ini.'); if (v.isConnected) draw(); }
        }
        var selesai = false;

        UI.on(modal.el, 'click', '[data-save]', function (e, b) {
          if (!f.reportValidity()) return;
          simpanDraf();
          var o = medan(), hantar = b.dataset.save === 'hantar';
          if (current) o.id = current.id; else o.minggu_id = midE;
          UI.run(b, async function () {
            var saved = await ERPH.api('rph.simpan', o); current = saved;
            // sudah selamat di pelayan: buang simpanan sementara (jika Hantar gagal selepas ini, suntingan baharu disimpan di bawah ID sebenar)
            Draf.buang(kunci); adaDraf = false; kunci = 'rph:' + saved.id; delete o.id; delete o.minggu_id; asal = akhir = JSON.stringify(o);
            if (hantar) { saved = await ERPH.api('rph.hantar', { id: saved.id }); autoDrive(saved); }
            selesai = true; hentiDraf(); Draf.buang(kunci);
            modal.close(); UI.toast(hantar ? (saved.ulasan ? 'RPH dihantar semula untuk pengesahan.' : 'RPH dihantar untuk pengesahan.') : (current && current.status === 'Perlu Pembetulan' ? 'RPH disimpan.' : relief ? 'RPH relief disimpan sebagai draf. Tekan Hantar apabila siap.' : 'RPH disimpan sebagai draf. Hantar bersama RPH lain melalui Hantar Minggu Ini.'), 'ok'); await load(); await refreshBadge();
          }).catch(function () { if (current && !r) { load(); refreshBadge().catch(function () { }); } });
        });
      }

      // simpan PDF ke Drive satu demi satu (di latar) selepas Hantar Minggu
      function autoDriveSemua(senarai) {
        if (S.tetapan.auto_drive === 'tidak' || !senarai || !senarai.length) return;
        (async function () {
          var gagal = 0;
          for (var i = 0; i < senarai.length; i++) { try { await ERPH.rphPdf(senarai[i], { drive: true, quiet: true }); } catch (e) { gagal++; } }
          if (gagal) UI.toast('RPH dihantar, tetapi ' + gagal + ' PDF belum dapat disimpan ke Drive. Cuba "Simpan ke Drive" kemudian.');
          load();
        })();
      }
      function autoDrive(rec) {
        if (S.tetapan.auto_drive === 'tidak') return;
        ERPH.rphPdf(rec, { drive: true, quiet: true }).then(function () { load(); }).catch(function () { UI.toast('RPH dihantar, tetapi PDF belum dapat disimpan ke Drive. Cuba "Simpan ke Drive" kemudian.'); });
      }
      async function refreshBadge() { await ERPH.refreshBoot(); }

      /** Sebab kelas tidak dijalankan: [label butang, ayat]. Ayat mesti bermula "PdPc ditangguhkan" supaya dikenali Core (util.ditangguh). */
      var TANGGUH = [['Program sekolah', 'program sekolah.'], ['Cuti', 'cuti.'], ['Berkursus', 'guru berkursus.'], ['Haji', 'guru mengerjakan haji.'], ['Lain-lain', '']];
      function openRefleksi(r) {
        var rtl = r.tulisan !== 'Rumi', k = 'ref:' + r.id, dr = Draf.ambil(k), pulih = dr && dr.teks !== r.refleksi ? dr : null;
        var m = UI.modal({
          title: 'Refleksi pengajaran', body: '<p class="small muted" style="margin-bottom:10px">' + esc(r.subjek) + ' · ' + esc(r.kelas) + ' · ' + esc(UI.fmtDateLong(r.tarikh)) + '</p><div class="field"><label>Refleksi</label><textarea id="t-ref" rows="7" class="' + (rtl ? 'rtl' : '') + '" autofocus>' + esc(pulih ? pulih.teks : r.refleksi) + '</textarea>' + (pulih ? '<div class="hint" id="ref-pulih" style="color:var(--amber, #b45309)">Tulisan belum disimpan (' + esc(Draf.bila(pulih.masa)) + ') dipulihkan. <button class="btn sm" type="button" data-ref-asal>Guna versi tersimpan</button></div>' : '') + '<div class="hint">Isi selepas pengajaran selesai. Refleksi boleh dikemas kini walaupun RPH sudah dihantar.</div></div>' +
            '<div class="field" style="margin-top:14px"><label>Kelas tidak dijalankan? PdPc ditangguhkan kerana:</label><div class="ai-links" style="margin:6px 0">' + TANGGUH.map(function (t, i) { return '<button class="btn sm" type="button" data-tangguh="' + i + '">' + t[0] + '</button>'; }).join('') + '</div><div class="hint">Pilih sebab untuk mengisi ayat refleksi. PBD tidak diperlukan bagi kelas yang ditangguhkan.</div></div>',
          footer: '<button class="btn" data-close type="button">Batal</button><button class="btn primary" data-ok type="button">Simpan Refleksi</button>'
        });
        var tr = m.el.querySelector('#t-ref');
        tr.addEventListener('input', function () { if (tr.value === r.refleksi) Draf.buang(k); else Draf.simpan(k, { teks: tr.value }); });
        UI.on(m.el, 'click', '[data-tangguh]', function (e, b) {
          var ayat = 'PdPc ditangguhkan kerana ' + TANGGUH[+b.dataset.tangguh][1], baris = tr.value.split('\n');
          if (ERPH_CORE.util.ditangguh({ refleksi: baris[0] })) baris.shift();   // tukar sebab: ganti ayat pertama sahaja
          var lain = baris.join('\n').trim();
          tr.value = ayat + (lain ? '\n' + lain : ''); tr.dispatchEvent(new Event('input')); tr.focus(); tr.setSelectionRange(ayat.length, ayat.length);
        });
        UI.on(m.el, 'click', '[data-ref-asal]', function () { tr.value = r.refleksi; Draf.buang(k); m.el.querySelector('#ref-pulih').remove(); });
        UI.on(m.el, 'click', '[data-ok]', function (e, b) {
          if (/ditangguhkan kerana[\s.]*$/i.test(tr.value)) { UI.toast('Tulis sebab PdPc ditangguhkan.', 'err'); tr.focus(); return; }
          UI.run(b, async function () { await ERPH.api('rph.refleksi', { id: r.id, refleksi: tr.value }); Draf.buang(k); m.close(); UI.toast('Refleksi disimpan.', 'ok'); await load(); }).catch(function () { });
        });
      }

      // ---------------------------------------------------------- acara
      v.addEventListener('change', function (e) { if (e.target.id === 'sel-minggu') { mid = e.target.value; open = {}; history.replaceState(null, '', '#/rph?m=' + encodeURIComponent(mid)); load(); } });
      UI.on(v, 'click', '[data-draf-sambung]', function (e, b) { sambung(b.closest('[data-draf]').dataset.draf).catch(function () { }); });
      UI.on(v, 'click', '[data-draf-buang]', async function (e, b) {
        var kd = b.closest('[data-draf]').dataset.draf;
        if (!(await UI.confirm({ title: 'Buang tulisan', message: 'Buang tulisan yang belum disimpan ini? Ia tidak boleh dipulihkan.', ok: 'Buang', danger: true }))) return;
        Draf.buang(kd); draw();
      });
      UI.on(v, 'click', '[data-top]', async function (e, b) {
        var k = b.dataset.top;
        if (k === 'buangCuti') {
          return UI.run(b, async function () { var r = await ERPH.api('rph.buangDrafCuti', { minggu_id: mid }); UI.toast(r.dibuang + ' draf kosong pada hari cuti dibuang.', 'ok'); await load(); await refreshBadge(); }).catch(function () { });
        }
        if (k === 'gantiLapuk') {
          if (!(await UI.confirm({ title: 'Ganti draf ikut jadual baharu', message: 'Buang ' + res.draf_lapuk.length + ' draf kosong ini dan jana draf bagi waktu dalam Jadual Waktu semasa? ' + res.draf_lapuk.map(ringkasSlot).join('; ') + '.',
            note: 'RPH yang sudah berisi tidak disentuh. Jika salah satu draf ini ialah kelas ganti yang anda tambah sendiri, isi draf itu dahulu.', ok: 'Ganti' }))) return;
          return UI.run(b, async function () {
            var r = await ERPH.api('rph.buangDrafCuti', { minggu_id: mid, jadual: true }), j = await ERPH.api('rph.jana', { minggu_id: mid, kosong: true });
            UI.toast(r.dibuang + ' draf lama dibuang, ' + j.dijana + ' draf baharu dijana.', 'ok'); await load(); await refreshBadge();
          }).catch(function () { });
        }
        if (k === 'tambah') return openEditor(null);
        if (k === 'hantarMinggu') {
          var m0 = ERPH.mingguById(mid), n0 = res.rph.filter(function (x) { return x.status === 'Draf' || x.status === 'Perlu Pembetulan'; }).length;
          if ((res.slot_kosong || []).length) {
            if (!n0) return dialogSebab(m0);
            return UI.run(b, function () { return hantarMinggu(m0); }).catch(function () { });   // semak kelengkapan RPH dahulu; dialog sebab dibuka jika semuanya lengkap
          }
          if (!(await UI.confirm({ title: 'Hantar RPH Minggu ' + (m0 ? m0.no : ''), message: 'Hantar ' + n0 + ' RPH Minggu ' + (m0 ? m0.no : '') + ' kepada penyelia untuk pengesahan?', note: 'Semua RPH yang belum dihantar akan dihantar serentak. Selepas dihantar, RPH tidak boleh dikemas kini kecuali ditarik balik.', ok: 'Hantar Minggu Ini' }))) return;
          return UI.run(b, function () { return hantarMinggu(m0); }).catch(function () { });
        }
        if (k === 'salin') {
          if (!(await UI.confirm({ title: 'Salin minggu lepas', message: 'Salin semua RPH minggu sebelumnya ke ' + UI.minggu(ERPH.mingguById(mid)) + '? RPH akan menjadi draf baharu (refleksi dikosongkan).', ok: 'Salin' }))) return;
          UI.run(b, async function () { var r = await ERPH.api('rph.salin', { ke: mid }); UI.toast(r.disalin + ' RPH disalin daripada Minggu ' + r.dari + (r.dilangkau ? ' (' + r.dilangkau + ' dilangkau)' : '') + (r.cuti ? ', ' + r.cuti + ' pada hari cuti tidak disalin' : '') + '.', 'ok'); await load(); await refreshBadge(); }).catch(function () { });
        }
        if (k === 'jana') {
          if (!(await UI.confirm({ title: 'Jana dari Jadual Waktu', message: 'Cipta draf RPH kosong bagi setiap slot dalam Jadual Waktu anda untuk minggu ini?' + ((res.cuti || []).length ? ' Hari cuti akan dilangkau.' : ''), ok: 'Jana' }))) return;
          UI.run(b, async function () { var r = await ERPH.api('rph.jana', { minggu_id: mid }); UI.toast(r.dijana + ' draf RPH dijana' + (r.dilangkau ? ' (' + r.dilangkau + ' sudah wujud)' : '') + (r.cuti ? ', ' + r.cuti + ' slot pada hari cuti dilangkau' : '') + '.', 'ok'); await load(); }).catch(function () { });
        }
      });
      UI.on(v, 'click', '[data-a]', async function (e, b) {
        var id = b.closest('[data-id]').dataset.id, r = res.rph.filter(function (x) { return x.id === id; })[0], a = b.dataset.a;
        if (a === 'edit') return bukaEdit(r);
        if (a === 'lihat') { open[id] = !open[id]; return draw(); }
        if (a === 'refleksi') return openRefleksi(r);
        if (a === 'pbd') return ERPH.go('#/pbd/' + id);
        if (a === 'hantar') {
          if (!(await UI.confirm({ title: 'Hantar RPH', message: 'Hantar RPH "' + r.subjek + ' — ' + r.kelas + '" untuk pengesahan pentadbir? Selepas dihantar, RPH tidak boleh dikemas kini kecuali ditarik balik.', ok: 'Hantar' }))) return;
          return UI.run(b, async function () { var s = await ERPH.api('rph.hantar', { id: id }); UI.toast('RPH dihantar.', 'ok'); autoDrive(s); await load(); await refreshBadge(); }).catch(function () { });
        }
        if (a === 'tarik' && res.lepas_akhir && !r.relief_id && !r.ulasan && !(await UI.confirm({ title: 'Tarik balik selepas tarikh akhir?', message: 'Tarikh akhir minggu ini sudah lepas. Jika ditarik balik, RPH ini akan ditanda lewat apabila dihantar semula.', ok: 'Tarik balik' }))) return;
        if (a === 'tarik') return UI.run(b, async function () { await ERPH.api('rph.tarik', { id: id }); UI.toast('RPH ditarik balik ke draf.', 'ok'); await load(); await refreshBadge(); }).catch(function () { });
        if (a === 'padam') {
          if (!(await UI.confirm({ title: 'Padam RPH', message: 'Padam RPH "' + r.subjek + ' — ' + r.kelas + '" pada ' + UI.fmtDate(r.tarikh) + '? Rekod PBD yang berkaitan juga akan dipadam.', ok: 'Padam', danger: true }))) return;
          return UI.run(b, async function () { await ERPH.api('rph.padam', { id: id }); UI.toast('RPH dipadam.', 'ok'); await load(); await refreshBadge(); }).catch(function () { });
        }
        var tt = (res.tandatangan || {})[r.disemak_emel];
        if (a === 'pdf') return UI.run(b, async function () { var x = await ERPH.rphPdf(r, { tandatangan: tt }); UI.toast('PDF dimuat turun: ' + x.nama, 'ok'); }).catch(function () { });
        if (a === 'drive') {
          return UI.run(b, async function () { var x = await ERPH.rphPdf(r, { drive: true, tandatangan: tt }); UI.toast('PDF disimpan ke Google Drive.', 'ok'); await load(); return x; }).catch(function () { });
        }
      });

      await load();
      if (pre) openEditor(null, pre);
      // pautan daripada dashboard: terus buka RPH yang dikembalikan atau refleksi yang belum diisi
      var ke = ctx.params && (ctx.params.get('baiki') || ctx.params.get('refleksi')), sasar = ke && res.rph.filter(function (x) { return x.id === ke; })[0];
      if (ke) history.replaceState(null, '', '#/rph?m=' + encodeURIComponent(mid));
      if (sasar && ctx.params.get('refleksi')) openRefleksi(sasar); else if (sasar && bolehEdit(sasar)) bukaEdit(sasar);
    }
  };
})();
