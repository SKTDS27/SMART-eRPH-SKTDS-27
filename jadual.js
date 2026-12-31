/* Halaman: Jadual Waktu */
(function () {
  'use strict';
  var esc = UI.esc;
  var XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';

  function groupRows(slots) {
    var keys = {}, rows = [];
    slots.forEach(function (s) { var k = s.masa_mula + '|' + s.masa_tamat; if (!keys[k]) { keys[k] = 1; rows.push(k); } });
    rows.sort();
    return rows.map(function (k) { var a = k.split('|'); return { mula: a[0], tamat: a[1] }; });
  }
  function dayCols(slots) {
    var max = 5; slots.forEach(function (s) { if (+s.hari > max) max = +s.hari; });
    var c = []; for (var i = 1; i <= max; i++) c.push(i); return c;
  }

  /** Jadual statik (untuk cetak/PDF/PNG) */
  function staticTable(slots, tajuk, sub) {
    var cols = dayCols(slots), rows = groupRows(slots);
    var th = 'border:1px solid #888;padding:6px 8px;background:#eef3f6;font-size:12px;text-align:left';
    var td = 'border:1px solid #888;padding:6px 8px;vertical-align:top;font-size:12px';
    return '<div style="font-family:Plus Jakarta Sans,Arial,sans-serif;color:#111"><div style="text-align:center;margin-bottom:10px"><div style="font-weight:800;font-size:16px">' + esc(tajuk) + '</div><div style="font-size:12px;color:#555">' + esc(sub) + '</div></div>' +
      '<table style="width:100%;border-collapse:collapse"><thead><tr><th style="' + th + '">Masa</th>' + cols.map(function (c) { return '<th style="' + th + '">' + UI.HARI[c] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td style="' + td + ';white-space:nowrap">' + r.mula + '<br>' + r.tamat + '</td>' + cols.map(function (c) {
          var hit = slots.filter(function (s) { return +s.hari === c && s.masa_mula === r.mula && s.masa_tamat === r.tamat; });
          return '<td style="' + td + '">' + hit.map(function (s) { return '<b>' + esc(s.subjek) + '</b><br>' + esc([s.kelas, s.catatan].filter(Boolean).join(' · ')); }).join('<hr style="border:0;border-top:1px dashed #bbb;margin:4px 0">') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  function mapImport(rows) {
    var A = {
      hari: ['hari', 'day'], masa_mula: ['masa mula', 'mula', 'start', 'dari', 'masa_mula', 'from'], masa_tamat: ['masa tamat', 'tamat', 'end', 'hingga', 'masa_tamat', 'to'],
      masa: ['masa', 'time', 'waktu'], subjek: ['subjek', 'mata pelajaran', 'matapelajaran', 'subject'], tahun: ['tahun', 'year', 'darjah'],
      kelas: ['kelas', 'class'], catatan: ['catatan', 'nota', 'note', 'lokasi'],
      emel: ['emel', 'e-mel', 'email', 'emel guru'], guru: ['guru', 'nama guru', 'nama', 'teacher', 'cikgu']
    };
    var head = rows[0].map(function (h) { return String(h).toLowerCase().trim(); }), idx = {}, hasHead = false;
    Object.keys(A).forEach(function (k) { var i = head.findIndex(function (h) { return A[k].indexOf(h) >= 0; }); if (i >= 0) { idx[k] = i; hasHead = true; } });
    var body = rows;
    if (hasHead) body = rows.slice(1); else idx = { hari: 0, masa_mula: 1, masa_tamat: 2, subjek: 3, kelas: 4, catatan: 5 };
    var akhir = {};
    return body.map(function (r, i) {
      var o = {};
      Object.keys(idx).forEach(function (k) { o[k] = r[idx[k]] === undefined ? '' : String(r[idx[k]]).trim(); });
      if (o.masa && !o.masa_mula) { var m = o.masa.split(/\s*(?:-|–|—|hingga|to)\s*/i); o.masa_mula = m[0]; o.masa_tamat = m[1] || ''; }
      // sel guru yang dibiarkan kosong (atau dicantum dalam Excel) mengikut guru pada baris sebelumnya
      if (o.emel || o.guru) akhir = { emel: o.emel || '', guru: o.guru || '' }; else if (idx.emel !== undefined || idx.guru !== undefined) { o.emel = akhir.emel || ''; o.guru = akhir.guru || ''; }
      o.baris = i + (hasHead ? 2 : 1);
      return o;
    }).filter(function (o) { return o.hari || o.subjek || o.masa_mula; });
  }
  function bilGuru(rows) { var k = {}; rows.forEach(function (o) { var x = (o.emel || o.guru || '').toLowerCase(); if (x) k[x] = 1; }); return Object.keys(k).length; }

  // ---- fail XML daripada aSc Timetables (File > Export > aSc Timetables XML)
  var CARA_XML = 'Buka fail itu dalam aSc TimeTables, pilih File → Export → aSc Timetables XML, kemudian ';
  function nkx(s) { return String(s || '').toLowerCase().replace(/&/g, ' dan ').replace(/\s+/g, ' ').trim(); }
  /** aSc menyimpan XML dalam kod huruf Windows; ikut kod yang diisytiharkan dalam fail. */
  function teksXml(buf) {
    var b = new Uint8Array(buf), kod = 'utf-8', kepala = '';
    if (b[0] === 0xFF && b[1] === 0xFE) kod = 'utf-16le'; else if (b[0] === 0xFE && b[1] === 0xFF) kod = 'utf-16be';
    else if (b[0] !== 0xEF) { for (var i = 0; i < 200 && i < b.length; i++) kepala += String.fromCharCode(b[i]); var m = /encoding\s*=\s*["']([\w-]+)["']/i.exec(kepala); if (m) kod = m[1]; }
    try { return new TextDecoder(kod).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); }
  }
  /** Hasil: { guru, subjek, waktu, letak:[{guru, hari, waktu, subjek, kelas, tahun, catatan}], kad, tergantung, hariTeka }. */
  function bacaAsc(teks) {
    var d = new DOMParser().parseFromString(teks.replace(/^\s*<\?xml[^>]*\?>/, ''), 'text/xml'), T = ERPH_CORE.util;
    function semua(t) { return Array.prototype.slice.call(d.getElementsByTagName(t)); }
    function at(e, k) { return (e && e.getAttribute(k) || '').trim(); }
    function ids(s) { return s.split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x && x !== '*'; }); }
    function peta(t) { var o = {}; semua(t).forEach(function (e) { o[at(e, 'id')] = e; }); return o; }
    function nama(e) { return at(e, 'name') || (at(e, 'firstname') + ' ' + at(e, 'lastname')).trim() || at(e, 'short'); }
    if (d.getElementsByTagName('parsererror').length) throw new Error('Fail XML ini rosak atau tidak lengkap. Eksport semula daripada aSc TimeTables.');
    var kad = semua('card'), pel = peta('lesson'), subjek = peta('subject'), guru = peta('teacher'), kelas = peta('class'), bilik = peta('classroom'), kump = peta('group');
    if (!kad.length || !Object.keys(pel).length) throw new Error('Tiada jadual dalam fail XML ini. Dalam aSc, pastikan jadual sudah dijana, kemudian pilih File → Export → aSc Timetables XML.');

    // hari: "10000" = hari pertama dalam fail; nama hari diambil daripada fail supaya minggu Ahad–Khamis juga betul
    var hariBit = {}, hariTeka = false, hariNo = {};
    semua('daysdef').forEach(function (e) { var m = at(e, 'days'); if (/^0*10*$/.test(m)) hariBit[m.indexOf('1')] = T.parseHari(at(e, 'name')) || T.parseHari(at(e, 'short')); });
    semua('day').forEach(function (e) { if (at(e, 'day')) hariNo[at(e, 'day')] = T.parseHari(at(e, 'name')) || T.parseHari(at(e, 'short')); });
    function hariKad(k) {
      var m = at(k, 'days'), out = [];
      if (/^[01]+$/.test(m)) { for (var i = 0; i < m.length; i++) if (m[i] === '1') { if (!hariBit[i]) hariTeka = true; out.push(hariBit[i] || i + 1); } return out; }
      var n = at(k, 'day'); if (!m && n && hariNo[n]) return [hariNo[n]];
      return [];
    }
    function sebahagian(k, medan, jenis, label) {   // minggu atau penggal tertentu sahaja
      var m = at(k, medan); if (!/^[01]+$/.test(m) || m.indexOf('0') < 0 || m.indexOf('1') < 0) return '';
      var e = semua(jenis).filter(function (x) { return at(x, medan) === m; })[0];
      return e ? nama(e) : label + ' ' + m.split('').map(function (x, i) { return x === '1' ? i + 1 : 0; }).filter(Boolean).join(', ');
    }

    var ikut = {}, letak = [], ada = {}, tergantung = 0, separuh = 0, setiapWaktu = false;
    // subjek yang berkongsi nama (cth. tiga "PENDIDIKAN ISLAM": ULUM, AL-QURAN, JAWI) dibezakan dengan nama pendeknya dalam Catatan
    var senama = {}; Object.keys(subjek).forEach(function (id) { var n = nkx(nama(subjek[id])), p = nkx(at(subjek[id], 'short')).replace(/\s*\d+$/, ''); (senama[n] = senama[n] || {})[p] = 1; });
    function bezaSubjek(id) { var e = subjek[id]; return e && Object.keys(senama[nkx(nama(e))]).length > 1 ? at(e, 'short') : ''; }
    kad.forEach(function (k) {
      var L = pel[at(k, 'lessonid')], h = hariKad(k), w = parseInt(at(k, 'period'), 10);
      if (!L || !h.length || isNaN(w)) { tergantung++; return; }
      (ikut[at(k, 'lessonid')] = ikut[at(k, 'lessonid')] || []).push({ k: k, h: h, w: w, kunci: at(k, 'weeks') + '/' + at(k, 'terms') });
    });
    function ppcPel(id) { return Math.round(parseFloat(at(pel[id], 'periodspercard'))) || 1; }
    // waktu berkembar: ada fail yang menulis satu kad bagi setiap waktu, ada yang menulis satu kad sahaja pada waktu pertama.
    // Cara itu sama bagi seluruh fail; ditentukan daripada semua pelajaran kerana waktu berkembar boleh merentas nombor waktu (4 dan 6).
    Object.keys(ikut).forEach(function (id) {
      if (ppcPel(id) < 2) return;
      var titik = {}, ppw = Math.round(parseFloat(at(pel[id], 'periodsperweek'))) || 0;
      ikut[id].forEach(function (x) { x.h.forEach(function (h) { titik[x.kunci + '|' + h + '|' + x.w] = 1; }); });
      if (ppw && ikut[id].length >= ppw || ikut[id].some(function (x) { return x.h.some(function (h) { return titik[x.kunci + '|' + h + '|' + (x.w + 1)]; }); })) setiapWaktu = true;
    });
    Object.keys(ikut).forEach(function (id) {
      var L = pel[id], l = ikut[id], ppc = ppcPel(id);
      l.forEach(function (x) {
        var k = x.k, n = parseInt(at(k, 'durationperiods'), 10) || (ppc > 1 && !setiapWaktu ? ppc : 1);
        var kl = ids(at(k, 'classids') || at(L, 'classids')).map(function (c) { return kelas[c]; }).filter(Boolean);
        var gr = ids(at(k, 'groupids') || at(L, 'groupids')).map(function (g) { return kump[g]; }).filter(function (g) { return g && at(g, 'entireclass') !== '1' && !/^(group|kumpulan) \d+$/i.test(nama(g)); }).map(nama);   // "Group 1" ialah nama asal aSc, tiada makna kepada guru
        var bl = ids(at(k, 'classroomids')).map(function (b) { return bilik[b]; }).filter(Boolean).map(nama);
        var mg = [sebahagian(k, 'weeks', 'weeksdef', 'Minggu'), sebahagian(k, 'terms', 'termsdef', 'Penggal')].filter(Boolean); if (mg.length) separuh++;
        var sid = at(k, 'subjectid') || at(L, 'subjectid'), nk = kl.map(nama), th = '';
        if (!nk.length && /^pra\b|^prasekolah/i.test(nama(subjek[sid]))) { nk = ['Prasekolah']; th = 'Prasekolah'; }
        kl.some(function (c) { th = T.tahunDariKelas(nama(c)) || (/^[1-6]$/.test(at(c, 'grade')) ? at(c, 'grade') : ''); return th; });
        gr.unshift(bezaSubjek(sid));
        var cat = gr.filter(function (g, i) { return g && gr.indexOf(g) === i; }).concat(bl.filter(function (b) { return nk.indexOf(b) < 0; }), mg).join('; ');
        ids(at(k, 'teacherids') || at(L, 'teacherids')).forEach(function (g) {
          if (!guru[g]) return;
          x.h.forEach(function (h) {
            for (var i = 0; i < n; i++) {
              var o = { guru: g, hari: h, waktu: x.w + i, subjek: sid, kelas: nk.join(', '), tahun: th, catatan: cat }, kk = JSON.stringify(o);
              if (!ada[kk]) { ada[kk] = 1; letak.push(o); }
            }
          });
        });
      });
    });
    if (!letak.length) throw new Error('Tiada slot guru ditemui dalam fail XML ini. Pastikan jadual sudah dijana dan setiap pelajaran ada guru.');
    function guna(medan, peta) {
      var kira = {}; letak.forEach(function (o) { kira[o[medan]] = (kira[o[medan]] || 0) + 1; });
      return Object.keys(kira).filter(function (id) { return peta[id]; }).map(function (id) { return { id: id, nama: nama(peta[id]), pendek: at(peta[id], 'short'), emel: at(peta[id], 'email').toLowerCase(), bil: kira[id] }; })
        .sort(function (a, b) { return a.nama < b.nama ? -1 : 1; });
    }
    var masa = {}; semua('period').forEach(function (e) { var w = parseInt(at(e, 'period') || at(e, 'name'), 10); if (!isNaN(w) && !masa[w]) masa[w] = { nama: at(e, 'short') || at(e, 'name') || String(w), a: T.normTime(at(e, 'starttime')), b: T.normTime(at(e, 'endtime')) }; });
    var wk = {}; letak.forEach(function (o) { var t = +o.tahun; wk[o.waktu] = (wk[o.waktu] || 0) | (t >= 4 ? 2 : t >= 1 ? 1 : 0); });
    return { guru: guna('guru', guru), subjek: guna('subjek', subjek), letak: letak, kad: kad.length, tergantung: tergantung, separuh: separuh, hariTeka: hariTeka,
      waktu: Object.keys(wk).map(Number).sort(function (a, b) { return a - b; }).map(function (w) { var x = masa[w] || {}; return { w: w, nama: x.nama || String(w), tahap: wk[w] === 3 ? 0 : wk[w], a: x.a || '', b: x.b || '' }; }) };
  }
  var GELARAN = /^(cikgu|cg|en|encik|pn|puan|cik|ustaz|ustazah|ust|usth|tn|tuan|hj|hjh|haji|hajah|dr|bin|binti|bt|bte|bte|b|bn|al|ap|a\/l|a\/p|anak|demo)$/;
  function katanama(s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\/' ]+/gu, ' ').split(/\s+/).filter(function (x) { return x && !GELARAN.test(x); }); }
  /** Ejaan Muhammad yang pelbagai dianggap sama, untuk cadangan sahaja. */
  function katacadang(s) { return katanama(s).map(function (x) { return /^(mohd|mohamed|mohamad|mohammad|muhamad|muhammad|muhd|md)$/.test(x) ? 'muhammad' : x; }); }
  /** Padankan guru aSc dengan senarai guru: { id: {emel, taraf: 'sama' | 'cadangan' | ''} }. Cadangan hanya diberi jika tepat seorang yang sepadan. */
  function padanGuru(senarai, daftar, ingat) {
    var out = {}, pakai = {};
    function satu(l) { return l.length === 1 ? l[0].emel : ''; }
    senarai.forEach(function (g) {
      var kn = katanama(g.nama).sort().join(' '), e = satu(daftar.filter(function (d) { return d.emel === (ingat || {})[nkx(g.nama)]; })) || satu(daftar.filter(function (d) { return g.emel && d.emel === g.emel; })) ||
        satu(daftar.filter(function (d) { return nkx(d.nama) === nkx(g.nama); })) || (kn.indexOf(' ') > 0 ? satu(daftar.filter(function (d) { return katanama(d.nama).sort().join(' ') === kn; })) : '');
      out[g.id] = { emel: e, taraf: e ? 'sama' : '' }; if (e) pakai[e] = 1;
    });
    var cad = {};
    senarai.forEach(function (g) {
      if (out[g.id].emel) return;
      var t = katacadang(g.nama); if (!t.length) return;
      var e = satu(daftar.filter(function (d) { var k = katacadang(d.nama); return t.every(function (x) { return k.indexOf(x) >= 0; }); })) ||
        satu(daftar.filter(function (d) { var k = katacadang(d.nama); return k.length > 1 && k.every(function (x) { return t.indexOf(x) >= 0; }); }));
      if (e && !pakai[e]) (cad[e] = cad[e] || []).push(g.id);
    });
    Object.keys(cad).forEach(function (e) { if (cad[e].length === 1) out[cad[e][0]] = { emel: e, taraf: 'cadangan' }; });
    return out;
  }
  var SEERTI = [['bm', 'bahasa melayu', 'bahasa malaysia'], ['bi', 'bahasa inggeris', 'english', 'english language'], ['mt', 'mm', 'mat', 'mate', 'math', 'matematik', 'mathematics'], ['sn', 'sc', 'sns', 'sains', 'science'],
    ['pi', 'pai', 'pendidikan islam', 'ڤنديديقن اسلام'], ['pm', 'moral', 'pendidikan moral'], ['ba', 'bahasa arab', 'اللغة العربية'], ['sj', 'sej', 'sejarah'], ['rbt', 'reka bentuk dan teknologi', 'reka bentuk teknologi'], ['tmk', 'teknologi maklumat dan komunikasi'],
    ['psv', 'seni', 'pendidikan seni visual', 'pend. seni visual', 'pendidikan seni', 'seni visual'], ['mz', 'muz', 'muzik', 'pendidikan muzik', 'pend. muzik'], ['pj', 'pendidikan jasmani'], ['pk', 'pendidikan kesihatan'], ['pjk', 'pjpk', 'pendidikan jasmani dan kesihatan', 'pendidikan jasmani dan pendidikan kesihatan'],
    ['tasmik', 'tt1', 'tt2', 'tasmik tahap 1', 'tasmik tahap 2', 'تسميع'], ['pra agama', 'pra sekolah (pai)']];
  var CABANG = { jawi: 'pendidikan islam (jawi)', quran: 'pendidikan islam (quran)', 'al-quran': 'pendidikan islam (quran)', 'al quran': 'pendidikan islam (quran)' };
  function kunciSubjek(s) { return nkx(s.nama) + '|' + nkx(s.pendek); }
  /** Nama Pustaka DSKP dahulu; subjek sekolah yang sama maksud dengan nama DSKP tidak diulang supaya slot sentiasa terhubung dengan standard. */
  function pilihanSubjek(pustaka, sekolah) {
    var ada = {}, out = [];
    function kump(x) { x = nkx(x).replace(/ \((jawi|quran)\)$/, ''); var i = SEERTI.map(function (l) { return l.indexOf(nkx(x)) >= 0; }).indexOf(true); return i < 0 ? nkx(x) : '#' + i; }
    pustaka.forEach(function (x) { if (!ada[nkx(x)]) { ada[nkx(x)] = ada[kump(x)] = 1; out.push(x); } });
    sekolah.forEach(function (x) { if (!ada[nkx(x)] && !ada[kump(x)]) { ada[nkx(x)] = 1; out.push(x); } });
    return out;
  }
  /** { id: {nama, taraf} }; nama kosong = jangan import (perhimpunan, rehat). */
  function padanSubjek(senarai, pilihan, ingat) {
    var out = {};
    senarai.forEach(function (s) {
      var n = nkx(s.nama), p = nkx(s.pendek);
      if (ingat && kunciSubjek(s) in ingat) { out[s.id] = { nama: ingat[kunciSubjek(s)], taraf: 'sama' }; return; }
      var cb = n === 'pendidikan islam' && CABANG[p] && pilihan.filter(function (x) { return nkx(x) === CABANG[p]; })[0]; if (cb) { out[s.id] = { nama: cb, taraf: 'cadangan' }; return; }
      var tepat = pilihan.filter(function (x) { return nkx(x) === n; })[0]; if (tepat) { out[s.id] = { nama: tepat, taraf: 'sama' }; return; }
      if (/^(perhimpunan|rehat|recess|assembly|solat|sarapan|ko-?kurikulum|1m1s)/.test(n)) { out[s.id] = { nama: '', taraf: 'langkau' }; return; }
      var k = SEERTI.filter(function (l) { return l.indexOf(n) >= 0; })[0] || SEERTI.filter(function (l) { return l.indexOf(p) >= 0; })[0];
      var c = k && pilihan.filter(function (x) { return k.indexOf(nkx(x)) >= 0; })[0];
      out[s.id] = c ? { nama: c, taraf: 'cadangan' } : { nama: s.nama, taraf: '' };
    });
    return out;
  }
  /** Tukar jadual aSc kepada baris import. masa(hari, tahun, waktu) memberi [mula, tamat]. Waktu bersambung bagi subjek dan kelas yang sama digabungkan. */
  function barisAsc(data, guru, subjek, masa) {
    var kumpul = {}, out = [];
    data.letak.forEach(function (o) {
      var em = guru[o.guru], sb = subjek[o.subjek]; if (!em || !sb) return;
      var t = masa(o.hari, o.tahun, o.waktu), k = [em, o.hari, sb, o.kelas, o.catatan].join('|');
      (kumpul[k] = kumpul[k] || []).push({ emel: em, hari: o.hari, masa_mula: t[0], masa_tamat: t[1], subjek: sb, kelas: o.kelas, tahun: o.tahun, catatan: o.catatan });
    });
    Object.keys(kumpul).forEach(function (k) {
      var akhir = null;
      kumpul[k].sort(function (a, b) { return a.masa_mula < b.masa_mula ? -1 : 1; }).forEach(function (r) {
        if (akhir && akhir.masa_tamat === r.masa_mula) akhir.masa_tamat = r.masa_tamat; else if (!akhir || akhir.masa_mula !== r.masa_mula) { akhir = r; out.push(r); }
      });
    });
    out.sort(function (a, b) { var x = a.emel + a.hari + a.masa_mula, y = b.emel + b.hari + b.masa_mula; return x < y ? -1 : x > y ? 1 : 0; }).forEach(function (r, i) { r.baris = i + 1; });
    return out;
  }

  async function readFile(file) {
    var name = file.name.toLowerCase();
    if (/\.roz$/.test(name)) throw new Error('Fail .roz hanya boleh dibuka oleh aSc TimeTables. ' + CARA_XML + (ERPH.isAdmin() ? 'pilih fail .xml itu dalam Import Semua Guru.' : 'minta admin mengimport fail .xml itu.'));
    if (/\.xml$/.test(name)) throw new Error('Fail XML aSc mengandungi jadual semua guru. ' + (ERPH.isAdmin() ? 'Gunakan butang Import Semua Guru.' : 'Minta admin mengimportnya.'));
    if (/\.(xlsx|xls)$/.test(name)) {
      await UI.loadScript(XLSX_URL);
      var wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]];
      return window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }).filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); })
        .map(function (r) { return r.map(function (c) { return String(c).trim(); }); });
    }
    return UI.parseDelimited(await file.text());
  }

  ERPH.pages.jadual = {
    asc: { teksXml: teksXml, baca: bacaAsc, padanGuru: padanGuru, padanSubjek: padanSubjek, pilihanSubjek: pilihanSubjek, baris: barisAsc },
    render: async function (v) {
      var S = ERPH.S, me = S.user, target = me.emel, slots = [];
      var optGuru = ERPH.isReviewer() ? S.guru.slice().sort(function (a, b) { return a.nama < b.nama ? -1 : 1; }) : [];
      var bil = null, giliran = 0;   // bil: bilangan slot setiap guru (admin sahaja)

      async function load() {
        var n = ++giliran, r = await ERPH.api('jadual.senarai', { guru: target });
        if (n !== giliran) return;   // guru lain sudah dipilih sementara menunggu
        slots = r; if (bil) bil[target] = slots.length;
        draw();
      }
      function owner() { return target === me.emel; }
      function bolehUbah() { return owner() || ERPH.isAdmin(); }
      if (ERPH.isAdmin()) bil = await ERPH.api('jadual.ringkas', {});
      if (ERPH.sistem()) {   // akaun sistem tiada jadual sendiri: mula dengan guru pertama yang jadualnya masih kosong
        if (!optGuru.length) { v.innerHTML = '<div class="page-head"><div><div class="eyebrow">Modul jadual</div><h1>Jadual Waktu</h1></div></div><div class="card"><div class="empty">Belum ada guru didaftarkan. Tambah guru di <a href="#/tetapan">Tetapan</a> dahulu.</div></div>'; return; }
        target = (optGuru.filter(function (g) { return !bil[g.emel]; })[0] || optGuru[0]).emel;
      }

      function draw() {
        var cols = dayCols(slots), rows = groupRows(slots), gnama = ERPH.guruNama(target);
        var g = S.guru.filter(function (x) { return x.emel === target; })[0] || me;
        var grid;
        if (!slots.length) {
          grid = '<div class="empty">' + UI.icon('calendar') + (owner() ? 'Jadual waktu anda masih kosong.<br>Tambah slot sendiri atau import fail jadual daripada pentadbir.' : bolehUbah() ? 'Jadual guru ini masih kosong.<br>Tambah slot atau import fail jadualnya.' : 'Guru ini belum mengisi jadual waktu.') + '</div>';
        } else {
          grid = '<div class="tbl-wrap tt-wrap"><div class="tt" style="--cols:' + cols.length + '" id="tt-grid"><div class="th">Masa</div>' +
            cols.map(function (c) { return '<div class="th">' + UI.HARI[c] + '</div>'; }).join('') +
            rows.map(function (r) {
              return '<div class="tm">' + r.mula + '<br>' + r.tamat + '</div>' + cols.map(function (c) {
                var hit = slots.filter(function (s) { return +s.hari === c && s.masa_mula === r.mula && s.masa_tamat === r.tamat; });
                return '<div>' + hit.map(function (s) {
                  return '<button type="button" class="slot' + (bolehUbah() ? '' : ' ro') + '" data-edit="' + esc(s.id) + '"><b>' + esc(s.subjek) + '</b><small>' + esc([s.kelas, s.catatan].filter(Boolean).join(' · ')) + '</small></button>';
                }).join('') + '</div>';
              }).join('');
            }).join('') + '</div>' +
            '<div class="daylist">' + cols.map(function (c) {
              var ds = slots.filter(function (s) { return +s.hari === c; }); if (!ds.length) return '';
              return '<h3 style="margin:12px 0 6px">' + UI.HARI[c] + '</h3>' + ds.map(function (s) {
                return '<button type="button" class="slot' + (bolehUbah() ? '' : ' ro') + '" data-edit="' + esc(s.id) + '"><b>' + esc(s.masa_mula) + ' – ' + esc(s.masa_tamat) + ' · ' + esc(s.subjek) + '</b><small>' + esc([s.kelas, s.catatan].filter(Boolean).join(' · ')) + '</small></button>';
              }).join('');
            }).join('') + '</div></div>';
        }
        var kosong = bil ? optGuru.filter(function (x) { return !bil[x.emel]; }).length : 0;
        v.innerHTML =
          '<div class="page-head"><div><div class="eyebrow">Modul jadual</div><h1>Jadual Waktu</h1><p>' + (ERPH.sistem() ? 'Pilih guru, kemudian tambah slot atau import fail jadualnya. Guru masih boleh membetulkan jadual sendiri.' : 'Isi slot jadual waktu yang diberikan pentadbir supaya anda sentiasa tahu apa yang diajar pada setiap hari. Tambah slot sendiri atau import fail.') + '</p>' +
          (bil ? '<p class="small" id="jd-bil"><b>' + (kosong ? kosong + ' daripada ' + optGuru.length + ' guru belum ada jadual.' : 'Semua guru sudah ada jadual.') + '</b></p>' : '') +
          '<p class="hint">Format import (CSV / Excel): <span class="mono">Hari, Masa Mula, Masa Tamat, Subjek, Kelas, Catatan</span> — <a href="#" data-tpl>muat turun templat</a></p></div>' +
          '<div class="actions no-print"><button class="btn" data-x="csv" type="button">' + UI.icon('download') + 'CSV</button><button class="btn" data-x="png" type="button">' + UI.icon('image') + 'PNG</button>' +
          '<button class="btn" data-x="pdf" type="button">' + UI.icon('pdf') + 'PDF</button><button class="btn" data-x="print" type="button">' + UI.icon('printer') + 'Cetak</button>' +
          (ERPH.isAdmin() ? '<button class="btn" data-import-semua type="button">' + UI.icon('users') + 'Import Semua Guru</button>' : '') +
          (bolehUbah() ? '<button class="btn primary" data-import type="button">' + UI.icon('upload') + 'Import Fail</button>' : '') + '</div></div>' +
          '<div class="card"><div class="card-h"><div><div class="eyebrow">Jadual waktu mengajar</div><h2 style="font-size:17px;margin-top:2px">' + esc(gnama) + '</h2><div class="small muted">' + esc(g.jawatan || '') + ' · ' + slots.length + ' slot</div></div>' +
          '<div class="row no-print">' + (optGuru.length ? '<select id="sel-guru" aria-label="Pilih guru" style="width:min(340px,72vw)">' + optGuru.map(function (x) { return '<option value="' + esc(x.emel) + '"' + (x.emel === target ? ' selected' : '') + '>' + esc(x.nama) + (x.emel === me.emel ? ' (saya)' : '') + (bil && !bil[x.emel] ? ' (belum ada jadual)' : '') + '</option>'; }).join('') + '</select>' : '') +
          (bolehUbah() ? '<button class="btn" data-clear type="button"' + (slots.length ? '' : ' hidden') + '>' + UI.icon('trash') + 'Kosongkan</button><button class="btn teal" data-add type="button">' + UI.icon('plus') + 'Tambah Slot</button>' : '') + '</div></div>' + grid + '</div>';
      }

      // ---- borang slot
      function slotForm(s) {
        s = s || { hari: '1', masa_mula: '07:30', masa_tamat: '08:30', subjek: '', kelas: '', catatan: '' };
        var body = '<datalist id="dl-kel">' + S.kelas.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>' +
          '<form id="f-slot"><div class="fgrid c3"><div class="field"><label>Hari</label><select name="hari">' + [1, 2, 3, 4, 5, 6].map(function (i) { return '<option value="' + i + '"' + (+s.hari === i ? ' selected' : '') + '>' + UI.HARI[i] + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>Masa mula</label><input type="time" name="masa_mula" value="' + esc(s.masa_mula) + '" required></div>' +
          '<div class="field"><label>Masa tamat</label><input type="time" name="masa_tamat" value="' + esc(s.masa_tamat) + '" required></div>' +
          '<div class="field full" style="grid-column:1/-1"><label>Subjek</label><select name="subjek" required>' + UI.subjekOptions(s.subjek, pustakaRingkas, S.subjek) + '</select>' +
          '<input name="subjek_lain" placeholder="Taip nama subjek" hidden style="margin-top:6px"><div class="hint" id="sub-hint" style="color:var(--amber, #b45309)"></div></div>' +
          '<div class="field" style="grid-column:1/3"><label>Kelas</label><input name="kelas" list="dl-kel" value="' + esc(s.kelas) + '" placeholder="cth: 1 Alamanda"></div>' +
          '<div class="field"><label>Catatan</label><input name="catatan" value="' + esc(s.catatan) + '" maxlength="100"></div></div></form>';
        return body;
      }
      var pustakaRingkas = null; // senarai subjek Pustaka DSKP (dimuat sekali)
      function openSlot(s) {
        var m = UI.modal({
          title: (s ? 'Kemas kini slot' : 'Tambah slot jadual') + (owner() ? '' : ': ' + ERPH.guruNama(target)), body: slotForm(s),
          footer: (s ? '<button class="btn danger" data-del type="button" style="margin-right:auto">' + UI.icon('trash') + 'Padam</button>' : '') + '<button class="btn" data-close type="button">Batal</button><button class="btn primary" data-save type="button">Simpan</button>'
        });
        var f0 = m.el.querySelector('#f-slot'), sub = f0.subjek, subLain = f0.subjek_lain, hint = m.el.querySelector('#sub-hint');
        function subjekUI() {
          var v = sub.value, lain = v === '__lain';
          subLain.hidden = !lain; subLain.required = lain;
          var ada = lain || !v || (pustakaRingkas || []).some(function (x) { return x.subjek === v; });
          hint.textContent = (!ada && pustakaRingkas && pustakaRingkas.length) ? 'Subjek ini tiada dalam Pustaka DSKP — standard perlu ditaip sendiri dalam RPH.' : '';
        }
        sub.addEventListener('change', function () { subjekUI(); if (sub.value === '__lain') subLain.focus(); });
        subjekUI();
        function muatSubjek(rows) { pustakaRingkas = rows || []; sub.innerHTML = UI.subjekOptions(sub.value, pustakaRingkas, S.subjek); subjekUI(); }
        if (pustakaRingkas) muatSubjek(pustakaRingkas);
        else ERPH.api('pustaka.ringkas', {}, { quiet: true }).then(muatSubjek).catch(function () { pustakaRingkas = []; });
        UI.on(m.el, 'click', '[data-save]', function (e, b) {
          var f = m.el.querySelector('#f-slot'); if (!f.reportValidity()) return;
          var o = Object.fromEntries(new FormData(f)); if (s) o.id = s.id; o.guru = target;
          if (o.subjek === '__lain') o.subjek = (o.subjek_lain || '').trim().replace(/\s+/g, ' ');
          delete o.subjek_lain;
          UI.run(b, async function () { await ERPH.api('jadual.simpan', o); m.close(); UI.toast('Slot disimpan.', 'ok'); await load(); }).catch(function () { });
        });
        UI.on(m.el, 'click', '[data-del]', async function (e, b) {
          if (!(await UI.confirm({ title: 'Padam slot', message: 'Padam slot "' + s.subjek + '" pada hari ' + UI.HARI[s.hari] + '?', ok: 'Padam', danger: true }))) return;
          UI.run(b, async function () { await ERPH.api('jadual.padam', { id: s.id, guru: target }); m.close(); UI.toast('Slot dipadam.', 'ok'); await load(); }).catch(function () { });
        });
      }

      // ---- import
      function openImport() {
        var parsed = [];
        var m = UI.modal({
          title: 'Import jadual waktu' + (owner() ? '' : ': ' + ERPH.guruNama(target)), wide: true,
          body: '<div class="alert info" style="margin-bottom:12px">' + UI.icon('info') + '<div class="grow">Muat naik fail <b>CSV</b> atau <b>Excel (.xlsx)</b> dengan lajur <span class="mono">Hari, Masa Mula, Masa Tamat, Subjek, Kelas, Catatan</span>. Sistem akan terus memasukkan slot berdasarkan fail.</div></div>' +
            '<div class="field"><label>Pilih fail</label><input type="file" id="imp-file" accept=".csv,.tsv,.txt,.xlsx,.xls,.xml,.roz"></div>' +
            '<div class="field"><label>Cara import</label><div class="row"><label style="font-weight:500;margin:0"><input type="radio" name="mod" value="tambah" checked> Tambah pada jadual sedia ada</label>' +
            '<label style="font-weight:500;margin:0"><input type="radio" name="mod" value="ganti"> Gantikan keseluruhan jadual</label></div></div><div id="imp-prev"></div>',
          footer: '<button class="btn" data-close type="button">Batal</button><button class="btn primary" id="imp-go" type="button" disabled>Import</button>'
        });
        var inp = m.el.querySelector('#imp-file'), prev = m.el.querySelector('#imp-prev'), go = m.el.querySelector('#imp-go');
        inp.addEventListener('change', async function () {
          if (!inp.files[0]) return;
          prev.innerHTML = '<div class="loading"><span class="spin"></span></div>';
          try {
            var rows = await readFile(inp.files[0]);
            if (!rows.length) throw new Error('Fail kosong.');
            parsed = mapImport(rows);
            if (!parsed.length) throw new Error('Tiada baris data dikenali. Semak tajuk lajur.');
            if (bilGuru(parsed) > 1) throw new Error('Fail ini mengandungi jadual beberapa orang guru. ' + (ERPH.isAdmin() ? 'Gunakan butang Import Semua Guru.' : 'Gunakan fail yang mengandungi jadual anda sahaja.'));
            prev.innerHTML = '<div class="small muted" style="margin-bottom:6px">' + parsed.length + ' baris dikesan. Pratonton:</div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Hari</th><th>Mula</th><th>Tamat</th><th>Subjek</th><th>Kelas</th><th>Catatan</th></tr></thead><tbody>' +
              parsed.slice(0, 8).map(function (o) { return '<tr><td>' + esc(o.hari) + '</td><td>' + esc(o.masa_mula) + '</td><td>' + esc(o.masa_tamat) + '</td><td>' + esc(o.subjek) + '</td><td>' + esc(o.kelas) + '</td><td>' + esc(o.catatan) + '</td></tr>'; }).join('') + '</tbody></table></div>' + (parsed.length > 8 ? '<div class="hint">…dan ' + (parsed.length - 8) + ' baris lagi.</div>' : '');
            go.disabled = false;
          } catch (e) { parsed = []; go.disabled = true; prev.innerHTML = '<div class="alert err">' + UI.icon('alert') + '<div class="grow">' + esc(e.message) + '</div></div>'; }
        });
        go.addEventListener('click', function () {
          var mod = m.el.querySelector('input[name=mod]:checked').value;
          if (mod === 'ganti') {
            UI.confirm({ title: 'Gantikan jadual', message: 'Semua slot sedia ada' + (owner() ? '' : ' bagi ' + ERPH.guruNama(target)) + ' akan dipadam dan digantikan dengan ' + parsed.length + ' baris daripada fail. Teruskan?', ok: 'Gantikan', danger: true }).then(function (ok) { if (ok) doImport(mod); });
          } else doImport(mod);
        });
        function doImport(mod) {
          UI.run(go, async function () {
            var r = await ERPH.api('jadual.import', { rows: parsed, mod: mod, guru: target });
            m.close();
            UI.toast(r.ditambah + ' slot dimasukkan' + (r.dilangkau ? ', ' + r.dilangkau + ' dilangkau (sudah wujud)' : '') + (r.ralat.length ? ', ' + r.ralat.length + ' baris bermasalah' : '') + '.', r.ralat.length ? '' : 'ok');
            if (r.ralat.length) UI.modal({ title: 'Baris bermasalah', body: '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Baris</th><th>Sebab</th></tr></thead><tbody>' + r.ralat.slice(0, 40).map(function (x) { return '<tr><td>' + x.baris + '</td><td>' + esc(x.sebab) + '</td></tr>'; }).join('') + '</tbody></table></div>' });
            await load();
          }).catch(function () { });
        }
      }

      // ---- import satu fail untuk semua guru (admin)
      function openImportSemua() {
        var parsed = [], n = 0;
        var m = UI.modal({
          title: 'Import jadual semua guru', wide: true,
          body: '<p style="margin:0 0 8px"><b>Guna aSc TimeTables?</b> Buka fail .roz dalam aSc, pilih <b>File → Export → aSc Timetables XML</b>, kemudian pilih fail .xml itu di sini.</p>' +
            '<p style="margin:0 0 12px"><b>Tidak guna aSc?</b> Satu fail <b>CSV</b> atau <b>Excel (.xlsx)</b> dengan lajur <span class="mono">Emel, Guru, Hari, Masa Mula, Masa Tamat, Subjek, Kelas, Catatan</span>. Setiap slot satu baris. Emel atau nama guru, salah satu sudah memadai. <a href="#" data-tpl-semua>Muat turun templat berisi senarai guru</a></p>' +
            '<div class="field"><label for="ims-file">Pilih fail</label><input type="file" id="ims-file" accept=".xml,.csv,.tsv,.txt,.xlsx,.xls,.roz"></div>' +
            '<div class="field"><label>Cara import</label><div class="row"><label style="font-weight:500;margin:0"><input type="radio" name="mods" value="tambah" checked> Tambah pada jadual sedia ada</label>' +
            '<label style="font-weight:500;margin:0"><input type="radio" name="mods" value="ganti"> Gantikan jadual guru dalam fail</label></div></div><div id="ims-asc"></div><div id="ims-prev" aria-live="polite"></div>',
          footer: '<button class="btn" data-close type="button">Batal</button><button class="btn primary" id="ims-go" type="button" disabled>Import</button>'
        });
        var inp = m.el.querySelector('#ims-file'), prev = m.el.querySelector('#ims-prev'), go = m.el.querySelector('#ims-go'), h = null;
        var asc = null, panel = m.el.querySelector('#ims-asc'), KUNCI = 'erph_asc_padan';
        function ingatan() { try { return JSON.parse(localStorage.getItem(KUNCI)) || {}; } catch (e) { return {}; } }
        function batal() { n++; h = null; parsed = []; go.disabled = true; go.textContent = 'Import'; prev.innerHTML = ''; }
        async function bukaAsc(file) {
          var d = bacaAsc(teksXml(await file.arrayBuffer())), k = n;
          if (!pustakaRingkas) { try { pustakaRingkas = await ERPH.api('pustaka.ringkas', {}, { quiet: true }) || []; } catch (e) { pustakaRingkas = []; } }
          if (k !== n) return;
          var pil = pilihanSubjek(pustakaRingkas.map(function (x) { return x.subjek; }), S.subjek || []);
          var ing = ingatan(), masa = {}; ['1n', '1j', '2n', '2j'].forEach(function (s) { masa[s] = {}; d.waktu.forEach(function (w) { masa[s][w.w] = [w.a, w.b]; }); });
          asc = { d: d, pil: pil, guru: padanGuru(d.guru, optGuru, ing.guru), subjek: padanSubjek(d.subjek, pil, ing.subjek), masa: masa, jumaat: false, tahap: false };
          lukisAsc();
        }
        function setMasa() { return (asc.tahap ? ['1', '2'] : ['1']).reduce(function (a, t) { return a.concat(asc.jumaat ? [t + 'n', t + 'j'] : [t + 'n']); }, []); }
        function masaAsc(hari, tahun, w) { return asc.masa[(asc.tahap && +tahun >= 4 ? '2' : '1') + (asc.jumaat && +hari === 5 ? 'j' : 'n')][w]; }
        function jadualMasa() {
          var st = setMasa();
          function tajuk(s) { return [asc.tahap ? 'Tahap ' + s[0] : '', asc.jumaat ? (s[1] === 'j' ? 'Jumaat' : 'Hari lain') : ''].filter(Boolean).join(', ') || 'Mula dan tamat'; }
          return '<div class="tbl-wrap" style="max-height:300px;overflow:auto"><table class="tbl"><thead><tr><th>Waktu</th>' + st.map(function (s) { return '<th>' + tajuk(s) + '</th>'; }).join('') + '</tr></thead><tbody>' +
            asc.d.waktu.map(function (w) {
              return '<tr><td>' + esc(w.nama) + (w.tahap ? '<div class="hint" style="margin:0;white-space:nowrap">Tahap ' + w.tahap + ' sahaja</div>' : '') + '</td>' + st.map(function (s) {
                return '<td style="white-space:nowrap">' + [0, 1].map(function (i) { return '<input type="time" style="width:118px;display:inline-block" data-masa="' + s + '|' + w.w + '|' + i + '" value="' + esc(asc.masa[s][w.w][i]) + '" aria-label="' + esc((i ? 'Tamat' : 'Mula') + ' waktu ' + w.nama + ', ' + tajuk(s)) + '">'; }).join(' – ') + '</td>';
              }).join('') + '</tr>';
            }).join('') + '</tbody></table></div>';
        }
        function lukisAsc() {
          var d = asc.d;
          function barisG(g) {
            var x = asc.guru[g.id];
            return '<tr><td>' + esc(g.nama) + (g.pendek && g.pendek !== g.nama ? ' <span class="muted">(' + esc(g.pendek) + ')</span>' : '') + '</td><td>' + g.bil + '</td><td><select data-guru="' + esc(g.id) + '" aria-label="' + esc('Guru bagi ' + g.nama) + '" style="min-width:220px"><option value="">Jangan import</option>' +
              UI.options(optGuru.map(function (o) { return { v: o.emel, l: o.nama }; }), x.emel) + '</select>' + (x.taraf === 'cadangan' ? '<div class="hint">Cadangan sistem. Sila semak.</div>' : '') + '</td></tr>';
          }
          function barisS(s) {
            var x = asc.subjek[s.id], dalam = asc.pil.some(function (p) { return p === x.nama; });
            return '<tr><td>' + esc(s.nama) + (s.pendek && s.pendek !== s.nama ? ' <span class="muted">(' + esc(s.pendek) + ')</span>' : '') + '</td><td>' + s.bil + '</td><td><select data-subjek="' + esc(s.id) + '" aria-label="' + esc('Subjek bagi ' + s.nama) + '" style="min-width:220px"><option value="">Jangan import</option>' +
              (asc.pil.some(function (p) { return nkx(p) === nkx(s.nama); }) ? '' : '<option value="' + esc(s.nama) + '"' + (!dalam && x.nama ? ' selected' : '') + '>Kekalkan nama: ' + esc(s.nama) + '</option>') + UI.options(asc.pil, x.nama) + '</select>' + (x.taraf === 'cadangan' ? '<div class="hint">Cadangan sistem. Sila semak.</div>' : '') + '</td></tr>';
          }
          function bahagian(tajuk, l, taraf, baris, lajur, siap) {
            var a = l.filter(function (x) { return taraf[x.id].taraf !== 'sama'; }), b = l.filter(function (x) { return taraf[x.id].taraf === 'sama'; });
            function jad(r) { return '<div class="tbl-wrap" style="max-height:320px;overflow:auto"><table class="tbl"><thead><tr><th>Dalam aSc</th><th>Waktu</th><th>' + lajur + '</th></tr></thead><tbody>' + r.map(baris).join('') + '</tbody></table></div>'; }
            return '<h3 style="margin:18px 0 6px">' + tajuk + '</h3>' + (a.length ? jad(a) : '') + (b.length ? '<details style="margin-top:8px"><summary>' + b.length + ' ' + siap + '</summary>' + jad(b) + '</details>' : '');
          }
          var nota = [];
          if (d.kad <= 10) nota.push('Fail ini hanya ada ' + d.kad + ' kad. aSc yang belum didaftarkan mengeksport 10 kad sahaja. Eksport semula pada komputer yang ada aSc berdaftar.');
          if (d.tergantung) nota.push(d.tergantung + ' kad belum diletakkan dalam jadual aSc, jadi tidak diimport.');
          if (d.separuh) nota.push(d.separuh + ' kad hanya untuk minggu atau penggal tertentu. Semuanya diimport, dan minggu atau penggal itu ditulis dalam Catatan.');
          if (d.hariTeka) nota.push('Nama hari dalam fail tidak dikenali. Hari pertama dianggap Isnin.');
          panel.innerHTML = nota.map(function (t) { return '<div class="alert warn" style="margin-bottom:8px">' + UI.icon('alert') + '<div class="grow">' + esc(t) + '</div></div>'; }).join('') +
            bahagian('Padankan guru', d.guru, asc.guru, barisG, 'Dalam Smart eRPH', 'guru sudah dipadankan') + '<div id="ims-ganda" class="hint" style="color:var(--red)"></div>' +
            bahagian('Padankan subjek', d.subjek, asc.subjek, barisS, 'Dalam Smart eRPH', 'subjek sudah dipadankan') +
            '<h3 style="margin:18px 0 6px">Semak masa</h3><p class="hint" style="margin:0 0 8px">Masa di bawah diambil daripada fail. aSc mungkin tidak menyertakan masa Jumaat atau masa rehat yang berbeza, jadi betulkan di sini jika perlu.</p>' +
            '<div class="row" style="margin-bottom:8px">' + (d.letak.some(function (o) { return +o.hari === 5; }) ? '<label style="font-weight:500;margin:0"><input type="checkbox" data-set="jumaat"' + (asc.jumaat ? ' checked' : '') + '> Masa Jumaat berbeza</label>' : '') +
            '<label style="font-weight:500;margin:0"><input type="checkbox" data-set="tahap"' + (asc.tahap ? ' checked' : '') + '> Masa Tahap 1 dan Tahap 2 berbeza</label></div><div id="ims-masa">' + jadualMasa() + '</div>' +
            '<p style="margin:14px 0"><button class="btn primary" type="button" data-semak-asc>Semak jadual</button></p>';
          ganda();
        }
        function ganda() {
          var k = {}, l = []; asc.d.guru.forEach(function (g) { var e = asc.guru[g.id].emel; if (e) (k[e] = k[e] || []).push(g.nama); });
          Object.keys(k).forEach(function (e) { if (k[e].length > 1) l.push(ERPH.guruNama(e) + ' dipilih untuk ' + k[e].join(' dan ')); });
          panel.querySelector('#ims-ganda').textContent = l.length ? l.join('. ') + '. Jadual mereka akan digabungkan. Betulkan jika ini tidak sengaja.' : '';
        }
        panel.addEventListener('change', function (e) {
          var t = e.target, a; e.stopPropagation(); if (!asc) return; batal();
          if ((a = t.getAttribute('data-guru'))) { asc.guru[a].emel = t.value; ganda(); }
          else if ((a = t.getAttribute('data-subjek'))) asc.subjek[a].nama = t.value;
          else if ((a = t.getAttribute('data-masa'))) {
            a = a.split('|'); var lama = asc.masa[a[0]][a[1]][a[2]]; asc.masa[a[0]][a[1]][a[2]] = t.value;
            // lajur yang belum dipaparkan mengikut lajur asas
            var st = setMasa(); ['1j', '2n', '2j'].forEach(function (s) { if (a[0] === '1n' && st.indexOf(s) < 0 && asc.masa[s][a[1]][a[2]] === lama) asc.masa[s][a[1]][a[2]] = t.value; });
          } else if ((a = t.getAttribute('data-set'))) { asc[a] = t.checked; panel.querySelector('#ims-masa').innerHTML = jadualMasa(); }
        });
        UI.on(prev, 'click', '[data-lihat]', function (e, b) {
          var em = b.getAttribute('data-lihat');
          UI.modal({ title: 'Jadual daripada fail: ' + ERPH.guruNama(em), wide: true, body: '<div class="tbl-wrap">' + staticTable(parsed.filter(function (r) { return r.emel === em; }), ERPH.guruNama(em), 'Belum disimpan') + '</div>', footer: '<button class="btn" data-close type="button">Tutup</button>' });
        });
        UI.on(panel, 'click', '[data-semak-asc]', function () {
          batal();
          var g = {}, s = {}, kurang = {}; Object.keys(asc.guru).forEach(function (k) { g[k] = asc.guru[k].emel; }); Object.keys(asc.subjek).forEach(function (k) { s[k] = asc.subjek[k].nama; });
          asc.d.letak.forEach(function (o) { if (!g[o.guru] || !s[o.subjek]) return; var t = masaAsc(o.hari, o.tahun, o.waktu); if (!t[0] || !t[1] || t[1] <= t[0]) kurang[o.waktu] = 1; });
          if (Object.keys(kurang).length) return gagal(new Error('Semak masa bagi waktu ' + Object.keys(kurang).join(', ') + '. Masa mula dan tamat perlu diisi, dan masa tamat mesti selepas masa mula.'));
          parsed = barisAsc(asc.d, g, s, masaAsc);
          if (!parsed.length) return gagal(new Error('Belum ada guru yang dipadankan. Pilih guru dalam senarai Padankan guru dahulu.'));
          semak();
        });
        function mod() { return m.el.querySelector('input[name=mods]:checked').value; }
        function gagal(e) { h = null; go.disabled = true; go.textContent = 'Import'; prev.innerHTML = '<div class="alert err">' + UI.icon('alert') + '<div class="grow">' + esc(e.message) + '</div></div>'; }
        function ralatHtml(r) {
          if (!r.bil_ralat) return '';
          return '<h3 style="margin:16px 0 6px">' + r.bil_ralat + (asc ? ' slot' : ' baris') + ' tidak akan dimasukkan</h3><div class="tbl-wrap" style="max-height:220px;overflow:auto"><table class="tbl"><thead><tr><th>Baris</th><th>Guru</th><th>Sebab</th></tr></thead><tbody>' +
            r.ralat.map(function (x) { return '<tr><td>' + x.baris + '</td><td>' + esc(x.guru) + '</td><td>' + esc(x.sebab) + '</td></tr>'; }).join('') + '</tbody></table></div>' + (r.bil_ralat > r.ralat.length ? '<div class="hint">' + r.ralat.length + ' baris pertama dipaparkan.</div>' : '');
        }
        async function semak() {
          if (!parsed.length) return;
          var k = ++n; h = null; go.disabled = true; prev.innerHTML = '<div class="loading"><span class="spin"></span></div>';
          try {
            var r = await ERPH.api('jadual.semakSemua', { rows: parsed, mod: mod() });
            if (k !== n) return;
            h = r;
            var ada = {}; r.guru.forEach(function (g) { if (g.baru && !g.kekal) ada[g.emel] = 1; });
            var tiada = optGuru.filter(function (g) { return !ada[g.emel] && !bil[g.emel]; });
            go.disabled = !r.ditambah; go.textContent = r.ditambah ? 'Import ' + r.ditambah + ' slot untuk ' + r.bil_guru + ' guru' : 'Import';
            prev.innerHTML = '<h3 style="margin:4px 0 6px">Semakan fail</h3>' +
              (asc && mod() === 'tambah' && r.guru.some(function (g) { return g.sedia && g.baru; }) ? '<div class="alert warn" style="margin-bottom:8px">' + UI.icon('alert') + '<div class="grow">Ada guru yang sudah mempunyai jadual. Pilih “Gantikan jadual guru dalam fail” jika jadual aSc ini yang terkini, supaya slot lama tidak bertindih.</div></div>' : '') + (r.guru.length ? '<div class="tbl-wrap" style="max-height:300px;overflow:auto"><table class="tbl"><thead><tr><th>Guru</th><th>Slot sekarang</th><th>Slot dari fail</th><th>Catatan</th></tr></thead><tbody>' +
              r.guru.map(function (g) {
                var c = [g.dilangkau ? g.dilangkau + ' berulang, dilangkau' : '', g.ralat ? g.ralat + ' baris bermasalah' : '', g.kekal ? 'jadual lama dikekalkan' : mod() === 'ganti' && g.sedia ? 'jadual lama diganti' : ''].filter(Boolean).join('; ');
                return '<tr><td>' + esc(g.nama) + (asc ? '<div><button type="button" class="btn sm" data-lihat="' + esc(g.emel) + '" aria-label="' + esc('Lihat jadual ' + g.nama) + '" style="margin-top:4px">Lihat jadual</button></div>' : '') + '</td><td>' + g.sedia + '</td><td>' + g.baru + '</td><td' + (g.ralat ? ' style="color:var(--red)"' : '') + '>' + esc(c) + '</td></tr>';
              }).join('') + '</tbody></table></div>' : '') + ralatHtml(r) +
              (tiada.length ? '<p class="hint" style="margin-top:12px"><b>Masih tiada jadual selepas import ini (' + tiada.length + '):</b> ' + tiada.map(function (g) { return esc(g.nama); }).join('; ') + '</p>' : '');
          } catch (e) { if (k === n) gagal(e); }
        }
        inp.addEventListener('change', async function () {
          if (!inp.files[0]) return;
          batal(); asc = null; panel.innerHTML = '';
          try {
            if (/\.xml$/i.test(inp.files[0].name)) { await bukaAsc(inp.files[0]); return; }
            var rows = await readFile(inp.files[0]);
            if (!rows.length) throw new Error('Fail kosong.');
            var p = mapImport(rows);
            if (!p.length) throw new Error('Tiada slot dalam fail ini. Isi sekurang-kurangnya hari, masa dan subjek.');
            if (!bilGuru(p)) throw new Error('Lajur Emel atau Guru tidak ditemui. Gunakan templat supaya sistem tahu jadual itu milik siapa.');
            parsed = p;
          } catch (e) { gagal(e); return; }
          semak();
        });
        m.el.addEventListener('change', function (e) { if (e.target.name === 'mods') semak(); });
        UI.on(m.el, 'click', '[data-tpl-semua]', function (e) {
          e.preventDefault();
          UI.download('templat-jadual-semua-guru.csv', UI.toCSV([['Emel', 'Guru', 'Hari', 'Masa Mula', 'Masa Tamat', 'Subjek', 'Kelas', 'Catatan']].concat(optGuru.map(function (g) { return [g.emel, g.nama, '', '', '', '', '', '']; }))), 'text/csv;charset=utf-8');
        });
        go.addEventListener('click', async function () {
          if (!h) return;
          var md = mod(), hilang = md === 'ganti' ? h.guru.filter(function (g) { return !g.kekal && g.sedia; }).length : 0;
          if (hilang && !(await UI.confirm({ title: 'Gantikan jadual', message: 'Jadual sedia ada bagi ' + hilang + ' guru akan dipadam dan digantikan dengan slot daripada fail. Teruskan?', ok: 'Gantikan', danger: true }))) return;
          UI.run(go, async function () {
            var r = await ERPH.api('jadual.importSemua', { rows: parsed, mod: md });
            if (asc) {   // ingat padanan pada pelayar ini supaya import seterusnya tidak perlu dipadankan semula
              var ing = ingatan(); ing.guru = ing.guru || {}; ing.subjek = ing.subjek || {};
              asc.d.guru.forEach(function (g) { var e = asc.guru[g.id].emel; if (e) ing.guru[nkx(g.nama)] = e; else delete ing.guru[nkx(g.nama)]; });
              asc.d.subjek.forEach(function (s) { ing.subjek[kunciSubjek(s)] = asc.subjek[s.id].nama; });
              try { localStorage.setItem(KUNCI, JSON.stringify(ing)); } catch (e) { }
            }
            m.close(); bil = await ERPH.api('jadual.ringkas', {});
            UI.toast(r.ditambah + ' slot dimasukkan untuk ' + r.bil_guru + ' guru' + (r.bil_ralat ? '. ' + r.bil_ralat + ' baris tidak dimasukkan' : '') + '.', r.bil_ralat ? '' : 'ok');
            await load();
          }).catch(function () { });
        });
      }

      // ---- eksport
      function title() { return 'Jadual Waktu — ' + ERPH.guruNama(target); }
      function html() { return staticTable(slots, title(), S.tetapan.nama_sekolah); }
      async function exportAs(kind, btn) {
        if (!slots.length) { UI.toast('Tiada slot untuk dieksport.', 'err'); return; }
        var fname = Templates.safeName(title());
        if (kind === 'csv') {
          var rows = [['Hari', 'Masa Mula', 'Masa Tamat', 'Subjek', 'Tahun', 'Kelas', 'Catatan']].concat(slots.map(function (s) { return [UI.HARI[s.hari], s.masa_mula, s.masa_tamat, s.subjek, s.tahun, s.kelas, s.catatan]; }));
          UI.download(fname + '.csv', UI.toCSV(rows), 'text/csv;charset=utf-8'); return;
        }
        if (kind === 'print') { Templates.print(html(), title()); return; }
        await UI.run(btn, async function () {
          var host = document.createElement('div');
          host.style.cssText = 'position:fixed;left:-10000px;top:0;background:#fff;padding:24px;width:1100px';
          host.innerHTML = html(); document.body.appendChild(host);
          try {
            var cv = await Templates.toCanvas(host, 2);
            if (kind === 'png') cv.toBlob(function (b) { UI.download(fname + '.png', b); }, 'image/png');
            else { var pdf = await Templates.canvasToPdf(cv, 'l'); pdf.save(fname + '.pdf'); }
          } finally { host.remove(); }
        }).catch(function () { });
      }

      UI.on(v, 'click', '[data-add]', function () { openSlot(null); });
      UI.on(v, 'click', '[data-edit]', function (e, b) {
        if (!bolehUbah()) return;
        openSlot(slots.filter(function (s) { return s.id === b.getAttribute('data-edit'); })[0]);
      });
      UI.on(v, 'click', '[data-import]', openImport);
      UI.on(v, 'click', '[data-import-semua]', openImportSemua);
      UI.on(v, 'click', '[data-x]', function (e, b) { exportAs(b.getAttribute('data-x'), b); });
      UI.on(v, 'click', '[data-tpl]', function (e) {
        e.preventDefault();
        UI.download('templat-jadual-waktu.csv', UI.toCSV([['Hari', 'Masa Mula', 'Masa Tamat', 'Subjek', 'Kelas', 'Catatan'], ['Isnin', '07:30', '08:30', 'Bahasa Melayu', '1 Alamanda', ''], ['Selasa', '08:30', '09:30', 'Matematik', '1 Bestari', 'Makmal']]), 'text/csv;charset=utf-8');
      });
      UI.on(v, 'click', '[data-clear]', async function (e, b) {
        if (!(await UI.confirm({ title: 'Kosongkan jadual', message: 'Padam SEMUA slot dalam jadual waktu ' + (owner() ? 'anda' : ERPH.guruNama(target)) + '?', ok: 'Kosongkan', danger: true }))) return;
        UI.run(b, async function () {
          await ERPH.api('jadual.padamSemua', { guru: target });
          UI.toast('Jadual dikosongkan.', 'ok'); await load();
        }).catch(function () { });
      });
      v.addEventListener('change', function (e) { if (e.target.id === 'sel-guru') { target = e.target.value; load(); } });

      await load();
    }
  };
})();
