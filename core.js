/**
 * SMART eRPH — TERAS LOGIK (Core.gs)
 * --------------------------------------------------------------------------
 * Fail ini DIKONGSI:
 *   1) Apps Script  → data sebenar disimpan dalam Google Sheets (lihat Code.gs)
 *   2) Pelayar      -> salinan yang sama sebagai core.js di GitHub
 *
 * PERHATIAN: Jangan guna API khusus Apps Script (SpreadsheetApp dll.) di sini.
 * Semua akses data melalui objek `store`. Jika fail ini diubah, salin kandungan yang SAMA
 * ke Core.gs (Apps Script) dan core.js (GitHub).
 */
var ERPH_CORE = (function () {
  'use strict';

  var VERSI = '1.18.0';

  var S = { DRAF: 'Draf', HANTAR: 'Dihantar', SAH: 'Disahkan', BETUL: 'Perlu Pembetulan' };
  var JAWATAN = ['Guru Besar', 'GPK1', 'GPK HEM', 'GPK Kokurikulum', 'Guru Biasa', 'Guru Agama'];
  // admin = urus sistem (bukan jawatan sekolah); gb = Guru Besar: melihat semua guru & mengesahkan RPH, tanpa Tetapan
  var PERANAN = ['admin', 'gb', 'penyelia', 'guru'];
  var NAMA_SISTEM = 'Pentadbir Sistem';   // nama dan jawatan akaun admin yang hanya mengurus sistem
  var TULISAN = ['Rumi', 'Arab', 'Jawi'];
  var TEMPLAT = ['BM', 'BI', 'JAWI', 'ARAB'];
  var HARI = ['', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu', 'Ahad'];

  /** Struktur setiap tab dalam Google Sheets (susunan lajur = susunan tajuk). */
  var SCHEMA = {
    Guru: ['emel', 'nama', 'telefon', 'jawatan', 'peranan', 'penyelia', 'subjek_diajar', 'kelas_diajar', 'gambar_url', 'aktif', 'dicipta', 'tandatangan',
      // kategori_relief = kategori yang ditetapkan admin ('' = automatik); relief_kecuali = 'ya' jika dikecualikan sepenuhnya buat sementara
      'kategori_relief', 'relief_kecuali'],
    Minggu: ['id', 'no', 'mula', 'tamat', 'status'],
    Cuti: ['id', 'mula', 'tamat', 'nama'],
    Jadual: ['id', 'guru', 'hari', 'masa_mula', 'masa_tamat', 'subjek', 'tahun', 'kelas', 'catatan'],
    RPH: ['id', 'minggu_id', 'guru', 'tarikh', 'masa_mula', 'masa_tamat', 'subjek', 'tahun', 'kelas', 'tulisan', 'templat',
      'standard_kandungan', 'standard_pembelajaran', 'objektif', 'kriteria', 'aktiviti', 'refleksi',
      'status', 'ulasan', 'disemak_oleh', 'tarikh_semak', 'pdf_url', 'dicipta', 'dikemaskini',
      'tajuk', 'aktiviti_pengembangan', 'disemak_emel',
      // tarikh_hantar = kali pertama dihantar; lewat = 'ya' jika selepas tarikh akhir pada masa itu; relief_id/relief_untuk = RPH bagi tugas relief
      'tarikh_hantar', 'lewat', 'relief_id', 'relief_untuk'],
    PBD: ['id', 'rph_id', 'murid_id', 'tp', 'evidens_url', 'catatan', 'dikemaskini'],
    Murid: ['id', 'nama', 'kelas', 'aktif', 'agama'],
    // Susunan lajur mengikut Sheet DSKP: UID, SUBJEK, TAHUN, SK, SP, TEMA/BIDANG/TERAS, TEMA, TAJUK/KEMAHIRAN/NILAI TERAS, TAJUK
    // (+ bahasa = BM/BI/JAWI/BA/BC/BT daripada tab TRANSLATE, menentukan templat PDF)
    Pustaka: ['id', 'subjek', 'tahun', 'bahasa', 'standard_kandungan', 'standard_pembelajaran', 'bidang', 'tema', 'kemahiran', 'tajuk'],
    Pengumuman: ['id', 'tajuk', 'kandungan', 'sasaran', 'tarikh', 'oleh', 'aktif'],
    Relief: ['id', 'tarikh', 'guru_asal', 'guru_relief', 'masa_mula', 'masa_tamat', 'subjek', 'kelas', 'catatan', 'dicipta', 'sebab_khas'],
    // Hantaran seminggu seorang guru (id = "emel|minggu_id"). lengkap = 'ya' apabila setiap waktu dalam Jadual Waktu ada RPH atau sebab;
    // disimpan pada masa itu supaya perubahan Jadual Waktu kemudian tidak menjejaskan minggu lepas. sebab = JSON waktu tanpa RPH.
    Hantaran: ['id', 'guru', 'minggu_id', 'masa', 'lengkap', 'sebab', 'pdf_url', 'pdf_versi', 'lewat'],
    Tetapan: ['kunci', 'nilai'],
    Log: ['masa', 'pengguna', 'aksi', 'butiran']
  };

  var TETAPAN_ASAL = {
    nama_sekolah: 'Nama Sekolah Anda',
    moto: '',
    auto_drive: 'ya',
    akhir_hari: '',        // tarikh akhir hantar: '' = tiada; '5' = Jumaat minggu itu; '-5' = Jumaat sebelum minggu bermula
    akhir_jam: '15:00',
    // Had relief (bilangan waktu). relief_minit = panjang satu waktu
    relief_minit: '30', relief_mmi: '3', relief_gbk_hari: '2', relief_gbk_minggu: '8', relief_gpm_hari: '2',
    // Waktu rehat Tahap 1 (Tahun 1-3) dan Tahap 2 (Tahun 4-6); rehat1j/rehat2j = Jumaat jika berbeza. '' = tidak ditetapkan
    rehat1_mula: '', rehat1_tamat: '', rehat2_mula: '', rehat2_tamat: '', rehat1j_mula: '', rehat1j_tamat: '', rehat2j_mula: '', rehat2j_tamat: '',
    senarai_subjek: [
      'Bahasa Melayu', 'Bahasa Inggeris', 'Matematik', 'Sains', 'Pendidikan Islam', 'Pendidikan Islam (Jawi)',
      'Pendidikan Islam (Quran)', 'Tasmik', 'Pendidikan Moral', 'Bahasa Arab', 'Pendidikan Jasmani',
      'Pendidikan Kesihatan', 'Pendidikan Seni Visual', 'Pendidikan Muzik', 'Reka Bentuk dan Teknologi',
      'Bahasa Cina', 'Bahasa Tamil', 'Pendidikan Khas'
    ].join('\n')
  };

  /** Aksi yang tidak mengubah data (tidak perlu kunci tulis). */
  var BACA = {
    'jadual.senarai': 1, 'jadual.ringkas': 1, 'jadual.semakSemua': 1, 'pustaka.cari': 1, 'pustaka.ringkas': 1, 'pustaka.tajuk': 1, 'rph.senarai': 1, 'rph.satu': 1,
    'rph.pdfInfo': 1, 'minggu.pdfInfo': 1, 'pbd.senarai': 1, 'pbd.muat': 1, 'pbd.rumusan': 1, 'evidens.info': 1, 'murid.senarai': 1, 'laporan': 1, 'laporan.ajar': 1, 'dashboard': 1,
    'pengumuman.senarai': 1, 'relief.senarai': 1, 'relief.slot': 1, 'relief.cadang': 1, 'guru.senarai': 1, 'sistem.kiraan': 1, 'sistem.adminCek': 1
  };

  // ------------------------------------------------------------------ utiliti
  function str(v) { return v === null || v === undefined ? '' : String(v); }
  function lc(v) { return str(v).toLowerCase().trim(); }
  function clean(v, max) {
    var s = str(v).replace(/\u0000/g, '').replace(/\s+/g, ' ').trim();
    max = max || 300;
    return s.length > max ? s.slice(0, max) : s;
  }
  function text(v, max) {
    var s = str(v).replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim();
    max = max || 8000;
    return s.length > max ? s.slice(0, max) : s;
  }
  function err(code, msg) { var e = new Error(msg); e.code = code; return e; }
  function uid(p) { return (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function findBy(arr, k, v) { for (var i = 0; i < arr.length; i++) { if (arr[i][k] === v) return arr[i]; } return null; }
  function indexBy(arr, k) { var o = {}; arr.forEach(function (r) { o[r[k]] = r; }); return o; }
  function copy(o) { var c = {}; for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) c[k] = o[k]; } return c; }
  function uniq(a) { var s = {}, o = []; a.forEach(function (x) { if (!s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function nk(k) { return lc(k).replace(/\s+/g, ' '); }
  function sortBy(arr, fn) { return arr.slice().sort(function (a, b) { var x = fn(a), y = fn(b); return x < y ? -1 : x > y ? 1 : 0; }); }

  // Tarikh dikendali sebagai teks YYYY-MM-DD (UTC) supaya tidak terkesan zon masa.
  function dn(iso) { var p = String(iso).split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000); }
  function fromDn(n) { var d = new Date(n * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function addDays(iso, k) { return fromDn(dn(iso) + k); }
  function weekday(iso) { var w = new Date(dn(iso) * 86400000).getUTCDay(); return w === 0 ? 7 : w; }
  function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(dn(s)); }

  function normTime(t) {
    var s = lc(t).replace('.', ':');
    if (/^0?\.\d+$/.test(lc(t)) || /^\d?\.\d{4,}$/.test(lc(t))) { // pecahan hari (Excel)
      var mm = Math.round(parseFloat(lc(t)) * 1440);
      return pad(Math.floor(mm / 60) % 24) + ':' + pad(mm % 60);
    }
    var m = /^(\d{1,2})(?::?(\d{2}))?(?::\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?$/.exec(s);
    if (!m) return '';
    var h = +m[1], mi = m[2] ? +m[2] : 0;
    if (m[3]) { var pm = m[3].charAt(0) === 'p'; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    if (h > 23 || mi > 59) return '';
    return pad(h) + ':' + pad(mi);
  }
  function toMin(t) { var m = /^(\d{2}):(\d{2})$/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : NaN; }

  var NAMA_HARI = {
    isnin: 1, isn: 1, monday: 1, mon: 1, selasa: 2, sel: 2, tuesday: 2, tue: 2, rabu: 3, rab: 3, wednesday: 3, wed: 3,
    khamis: 4, kha: 4, thursday: 4, thu: 4, jumaat: 5, jum: 5, friday: 5, fri: 5, sabtu: 6, sab: 6, saturday: 6, sat: 6,
    ahad: 7, aha: 7, sunday: 7, sun: 7
  };
  function parseHari(v) {
    var s = lc(v);
    if (/^[1-7]$/.test(s)) return +s;
    return NAMA_HARI[s] || NAMA_HARI[s.slice(0, 3)] || 0;
  }
  function tahunDariKelas(k) {
    var m = /^\s*(\d)/.exec(str(k));
    if (m) return m[1];
    if (/^\s*pra/i.test(str(k))) return 'Prasekolah';
    return '';
  }
  function teka_templat(subjek) {
    var s = lc(subjek);
    if (s.indexOf('inggeris') >= 0 || s.indexOf('english') >= 0) return 'BI';
    if (s.indexOf('arab') >= 0 || s.indexOf('اللغة العربية') >= 0) return 'ARAB';
    if (s.indexOf('jawi') >= 0 || s.indexOf('quran') >= 0 || s.indexOf('tasmik') >= 0 || s.indexOf('islam') >= 0) return 'JAWI';
    if (/[؀-ۿ]/.test(s)) return 'JAWI'; // nama subjek bertulisan Jawi (cth: ڤنديديقن اسلام, تسميع)
    return 'BM';
  }
  /**
   * Prompt untuk AI percuma pilihan guru (ChatGPT / Gemini / Claude) bagi menulis "Aktiviti PdPc",
   * atau Objektif + Kriteria Kejayaan + Aktiviti sekali gus (o.penuh). Jawapan penuh diasingkan oleh asingkanAI().
   * Hanya subjek, tahun, tajuk dan standard dihantar — tiada nama murid atau maklumat peribadi.
   * r = medan RPH; o = { penuh, pendekatan, catatan } (pilihan).
   */
  function promptAktiviti(r, o) {
    r = r || {}; o = o || {};
    var mula = toMin(r.masa_mula), tamat = toMin(r.masa_tamat);
    var minit = (mula === mula && tamat === tamat && tamat > mula) ? tamat - mula : 0;
    var templat = r.templat || teka_templat(r.subjek);
    var bahasa = r.tulisan === 'Arab' ? 'Bahasa Arab (tulisan Arab)'
      : r.tulisan === 'Jawi' ? 'Bahasa Melayu bertulisan Jawi'
      : templat === 'BI' ? 'Bahasa Inggeris (English)' : 'Bahasa Melayu';
    var tahun = str(r.tahun).trim();
    var tahunTeks = !tahun ? '' : (/^\d$/.test(tahun) ? 'Tahun ' + tahun : tahun);
    var L = [];
    function ringkas(v, n) { return str(v).trim().replace(/\s*\n\s*/g, '; ').slice(0, n || 600); }
    function add(k, v, n) { var t = ringkas(v, n); if (t) L.push('- ' + k + ': ' + t); }
    L.push('Anda ialah guru berpengalaman dan pakar pedagogi sekolah rendah di Malaysia yang arif dengan DSKP KSSR (Semakan 2017). Bantu saya menulis bahagian ' + (o.penuh ? '"Objektif Pembelajaran", "Kriteria Kejayaan" dan "Aktiviti PdPc"' : '"Aktiviti PdPc"') + ' bagi Rancangan Pengajaran Harian (RPH).');
    L.push('');
    L.push('MAKLUMAT PENGAJARAN');
    add('Mata pelajaran', r.subjek, 150);
    add('Tahun / Kelas', tahunTeks, 40);
    if (minit) L.push('- Tempoh: ' + minit + ' minit (' + r.masa_mula + ' hingga ' + r.masa_tamat + ')');
    add('Tajuk / Tema', r.tajuk, 300);
    add('Standard Kandungan', r.standard_kandungan);
    add('Standard Pembelajaran', r.standard_pembelajaran);
    add('Objektif Pembelajaran', r.objektif);
    add('Kriteria Kejayaan', r.kriteria);
    add('Pendekatan / kaedah pilihan guru', o.pendekatan, 150);
    add('Catatan tambahan guru', o.catatan, 400);
    L.push('');
    L.push('ARAHAN');
    var n = 1;
    function arah(t) { L.push((n++) + '. ' + t); }
    if (o.penuh) {
      arah('Tulis tiga bahagian yang saling berkait: kriteria mengukur objektif, dan aktiviti membawa murid mencapai objektif itu.');
      arah('Objektif: 1 hingga 2 objektif yang terus berdasarkan Standard Pembelajaran di atas, boleh dicapai dalam satu sesi, dan bermula dengan kata kerja yang boleh diperhatikan (bukan "memahami" atau "mengetahui").');
      arah('Kriteria kejayaan: 2 hingga 3 kriteria yang boleh diukur (sebut bilangan atau tahap, contohnya "sekurang-kurangnya 3 daripada 5") dan sepadan dengan objektif.');
      if (str(r.objektif).trim() || str(r.kriteria).trim()) arah('Objektif atau kriteria yang sudah diberi di atas ialah draf guru. Kekalkan maksudnya dan kemaskan ayatnya sahaja.');
      arah('Jangan ubah, tambah atau reka nombor standard DSKP.');
    }
    arah('Tulis aktiviti PdPc dari awal hingga akhir dalam satu aliran: set induksi, aktiviti utama langkah demi langkah, dan penutup / rumusan.');
    if (minit) arah('Letakkan anggaran minit bagi setiap peringkat; jumlahnya mesti sama dengan tempoh pengajaran (' + minit + ' minit).');
    arah('Aktiviti mesti terus mencapai Standard Pembelajaran dan objektif' + (o.penuh ? '' : ' di atas') + ', dan murid terlibat secara aktif (bukan guru bercakap sepanjang masa).');
    arah('Sesuai untuk murid' + (tahunTeks ? ' ' + tahunTeks : '') + ' dan guna bahan yang mudah didapati di bilik darjah (papan putih, kad, buku teks, lembaran kerja).');
    arah('Bahasa jawapan: ' + bahasa + '.');
    arah('Gunakan teks biasa sahaja dengan penomboran 1., 2., 3. Jangan guna jadual, tanda ** atau #, atau emoji.');
    arah((o.penuh ? 'Aktiviti ringkas' : 'Ringkas') + ' dan padat, tidak melebihi 250 patah perkataan supaya muat dalam ruang RPH.');
    arah(o.penuh ? 'Jangan tambah refleksi atau bahagian lain. Jangan reka nama murid atau sekolah.'
      : 'Tulis aktiviti sahaja. Jangan tambah objektif, penilaian, refleksi atau tajuk lain. Jangan reka nama murid atau sekolah.');
    arah('Jika maklumat tidak lengkap, teruskan dengan andaian yang munasabah tanpa bertanya soalan.');
    if (o.penuh) {
      L.push('', 'FORMAT JAWAPAN');
      L.push('Ikut format ini dengan tepat. Kekalkan tiga penanda dalam kurungan siku seperti di bawah (jangan terjemah), setiap satu pada barisnya sendiri. Jangan tulis ayat pembuka atau penutup.', '');
      L.push('[OBJEKTIF]', '(tulis objektif di sini)', '', '[KRITERIA]', '(tulis kriteria kejayaan di sini)', '', '[AKTIVITI]', '(tulis aktiviti PdPc di sini)');
    }
    return L.join('\n');
  }
  /**
   * Asingkan jawapan AI kepada { objektif, kriteria, aktiviti } mengikut penanda [OBJEKTIF] [KRITERIA] [AKTIVITI].
   * Jika tiada penanda, tajuk biasa pada baris sendiri diterima (BM, Inggeris, Jawi, Arab). Bahagian yang tidak dijumpai tidak disertakan.
   */
  var TAJUK_AI = [
    ['objektif', '(?:objektif(?: pembelajaran)?|(?:learning )?objectives?|او?بجيکتي[فۏ](?: ڤمبلاجرن)?|(?:ال)?[أا]هداف(?: التعلم| التعليمية)?|(?:ال)?هدف)'],
    ['kriteria', '(?:kriteria(?: kejayaan)?|success criteria|کر[ي]?تريا(?: کجاياءن)?|معايير النجاح)'],
    ['aktiviti', '(?:aktiviti(?: pdpc| pdp| pengajaran dan pembelajaran)?|(?:learning )?activit(?:y|ies)|اکتي[ۏف]يتي(?: ڤ\\.?د\\.?ڤ\\.?(?:چ\\.?)?)?|(?:ال)?[أا]نشطة(?: التعليمية)?)']
  ];
  function asingkanAI(t) {
    // samakan kaf Arab (U+0643) dengan kaf Jawi (U+06A9) hanya semasa mengecam tajuk
    var baris = buangMarkdown(t).split('\n'), mula = '^[\\s\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]*(?:(?:\\d+|[a-c])[.)]\\s*)?', ekor = '[\\s\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069]*';
    function cuba(kurung) {
      var o = {}, kini = '', jumpa = false;
      baris.forEach(function (b) {
        var uji = b.replace(/\u0643/g, '\u06a9'), i, m;
        for (i = 0; i < TAJUK_AI.length; i++) {
          m = new RegExp(mula + (kurung ? '\\\\?[\\[\\u3010]\\s*' + TAJUK_AI[i][1] + '\\s*\\\\?[\\]\\u3011]' + ekor + ':?' : TAJUK_AI[i][1] + ekor + '(?::|$)'), 'i').exec(uji);
          if (m && !(TAJUK_AI[i][0] in o)) { kini = TAJUK_AI[i][0]; o[kini] = [b.slice(m[0].length)]; jumpa = true; return; }
        }
        if (kini) o[kini].push(b);
      });
      if (!jumpa) return null;
      Object.keys(o).forEach(function (k) { var s = o[k].join('\n').replace(/\n{3,}/g, '\n\n').trim(); if (s) o[k] = s; else delete o[k]; });
      return o;
    }
    return cuba(true) || cuba(false) || {};
  }
  /** Bersihkan jawapan AI daripada tanda markdown supaya kemas dalam RPH/PDF. */
  function bersihkanAI(t) {
    return buangMarkdown(t).replace(/^aktiviti( pdpc| pdp)?[ \t]*:?[ \t]*\n+/i, '').trim(); // tajuk "Aktiviti PdPc" yang sering ditulis AI di baris pertama
  }
  function buangMarkdown(t) {
    var s = String(t === null || t === undefined ? '' : t).replace(/\r\n?/g, '\n');
    s = s.replace(/```[a-z]*\n?/gi, '');
    s = s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1');
    s = s.replace(/^[ \t]{0,3}#{1,6}[ \t]*/gm, '');
    s = s.replace(/^[ \t]*[*•▪●][ \t]+/gm, '- ');
    s = s.replace(/^[ \t]*-{3,}[ \t]*$/gm, '');
    s = s.replace(/\*(\S[^*\n]*?)\*/g, '$1');
    return s.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  }
  /** Agama murid: 'Islam' | 'Bukan Islam' | '' (belum ditetapkan). Menerima Muslim/Moral/Kristian/Buddha/Hindu/Sikh/Lain dsb. */
  function normAgama(v) {
    var s = lc(v);
    if (!s) return '';
    if (/^(islam|muslim|muslimah|i)$/.test(s)) return 'Islam';
    if (/^(-|tiada|tidak diketahui|n\/a)$/.test(s)) return '';
    return 'Bukan Islam'; // moral, bukan islam, bukan muslim, kristian, buddha, hindu, sikh, lain-lain
  }
  /**
   * Kumpulan murid yang mengikuti subjek: 'Islam' (Pendidikan Islam, Jawi, Quran, Tasmik, Arab ...),
   * 'Bukan Islam' (Pendidikan Moral) atau '' (semua murid kelas).
   */
  function kumpulanSubjek(subjek) {
    var s = lc(subjek);
    if (!s) return '';
    if (s.indexOf('moral') >= 0) return 'Bukan Islam';
    if (/islam|quran|qur'an|tasmik|tilawah|hafazan|jawi|arab|akidah|ibadah|sirah|\bqaf\b|j-qaf|[؀-ۿ]/.test(s)) return 'Islam';
    return '';
  }
  /** Tasmik (termasuk ejaan Jawi/Arab DSKP) tidak mempunyai rekod PBD: guru hanya membuat RPH dan refleksi. */
  function tiadaPbd(subjek) { return /tasmi[kq]|تسميع/.test(lc(subjek).replace(/[\u064B-\u065F\u0640]/g, '')); }
  /**
   * Refleksi yang bermula dengan "PdPc ditangguhkan ..." (cth program sekolah, cuti, berkursus, haji): kelas tidak diajar.
   * RPH dan refleksi tetap wajib, tetapi PBD tidak dituntut. Ejaan Jawi turut dikenali.
   */
  function ditangguh(r) {
    var t = lc(r && r.refleksi).replace(/\s+/g, ' ');
    return /^(sesi )?(pdpc|pdp)( (ini|telah|hari ini))? (di ?tangguh|postponed)/.test(t) || /^.{0,20}دتڠ[ݢڬگ]وه/.test(t);
  }
  /** Lajur "bahasa" dalam Sheet DSKP (tab TRANSLATE) -> templat RPH. BC/BT tiada templat -> BM. */
  var BAHASA_TEMPLAT = { BM: 'BM', BI: 'BI', JAWI: 'JAWI', BA: 'ARAB' };
  function templatDariBahasa(b) { return BAHASA_TEMPLAT[str(b).trim().toUpperCase()] || ''; }
  /** Padanan tahun DSKP ("2", "2&3", "PRA SEKOLAH", "") dengan tahun pilihan guru. */
  function tahunPadan(rt, t) {
    t = str(t).trim(); if (!t) return true;
    rt = str(rt).trim(); if (!rt || lc(rt) === 'semua') return true;
    if (lc(t) === 'prasekolah') return /pra/i.test(rt);
    if (rt === t) return true;
    return rt.split(/[&,\/]/).map(function (x) { return x.trim(); }).indexOf(t) >= 0;
  }

  // ------------------------------------------------------------------ data
  function getTetapan(store) {
    var t = copy(TETAPAN_ASAL);
    store.all('Tetapan').forEach(function (r) { t[r.kunci] = r.nilai; });
    return t;
  }
  function setTetapan(store, k, v) {
    var ex = findBy(store.all('Tetapan'), 'kunci', k);
    if (ex) { ex.nilai = v; store.put('Tetapan', 'kunci', ex); } else { store.add('Tetapan', { kunci: k, nilai: v }); }
  }
  function sortedMinggu(store) { return sortBy(store.all('Minggu'), function (m) { return m.mula; }); }
  function getMinggu(store, id) {
    var m = findBy(store.all('Minggu'), 'id', str(id));
    if (!m) throw err('TIADA', 'Minggu persekolahan tidak ditemui.');
    return m;
  }
  function currentMinggu(list, today) {
    var i, best = null;
    for (i = 0; i < list.length; i++) { if (today >= list[i].mula && today <= addDays(list[i].tamat, 2)) return list[i]; }
    for (i = 0; i < list.length; i++) { if (list[i].mula <= today) best = list[i]; }
    return best || list[0] || null;
  }
  // ---- kalendar cuti: { 'YYYY-MM-DD': 'nama cuti' } bagi setiap hari cuti sekolah
  function cutiPeta(store) {
    var o = {};
    store.all('Cuti').forEach(function (c) {
      if (!isDate(str(c.mula)) || !isDate(str(c.tamat))) return;
      for (var n = dn(c.mula), h = Math.min(dn(c.tamat), n + 366); n <= h; n++) o[fromDn(n)] = c.nama;
    });
    return o;
  }
  function cutiMinggu(peta, m) {
    var out = [];
    for (var n = dn(m.mula), h = dn(m.tamat); n <= h; n++) { var t = fromDn(n); if (peta[t]) out.push({ tarikh: t, nama: peta[t] }); }
    return out;
  }
  /** Semua hari persekolahan minggu itu cuti? (Sabtu/Ahad diabaikan jika julat minggu lebih 5 hari.) */
  function mingguCuti(peta, m) {
    var hari = 0, cuti = 0, a = dn(m.mula), b = dn(m.tamat), panjang = b - a + 1 > 5;
    for (var n = a; n <= b; n++) {
      var t = fromDn(n);
      if (panjang && weekday(t) > 5) continue;
      hari++; if (peta[t]) cuti++;
    }
    return hari > 0 && cuti === hari;
  }
  /**
   * Adakah guru ini perlu menghantar RPH bagi minggu m? Tidak, jika semua hari mengajarnya jatuh pada cuti.
   * mine = RPH guru itu dalam minggu m; jika sudah ada RPH, ia tetap perlu dihantar.
   */
  function wajibHantar(store, emel, m, mine, peta) {
    // Guru Besar yang tidak mengajar tidak perlu menghantar RPH
    if (!mine.length && !store.all('Jadual').some(function (j) { return j.guru === emel; })) {
      var pg = findBy(store.all('Guru'), 'emel', emel);
      if (pg && pg.peranan === 'gb') return false;
    }
    if (tanpaRelief(mine).length || !m || !cutiMinggu(peta, m).length) return true;
    if (mingguCuti(peta, m)) return false;
    var slot = store.all('Jadual').filter(function (j) { return j.guru === emel; });
    if (!slot.length) return true;
    return slot.some(function (j) {
      var t = addDays(m.mula, (+j.hari - weekday(m.mula) + 7) % 7);
      return t <= m.tamat && !peta[t];
    });
  }

  function pubGuru(g) {
    return { emel: g.emel, nama: g.nama, jawatan: g.jawatan, peranan: g.peranan, penyelia: g.penyelia, gambar_url: g.gambar_url, boleh_sahkan: bolehSahkan(g) };
  }
  function fullGuru(g) {
    var o = pubGuru(g);
    o.telefon = g.telefon; o.subjek_diajar = g.subjek_diajar; o.kelas_diajar = g.kelas_diajar; o.aktif = g.aktif;
    o.kategori_relief = g.kategori_relief || ''; o.relief_kecuali = g.relief_kecuali || ''; o.kategori_auto = kategoriRelief(Object.assign({}, g, { kategori_relief: '' }));
    o.sistem = akaunSistem(g); o.lihat_semua = lihatSemua(g); o.sah_sendiri = sahSendiri(g);
    o.ada_tandatangan = g.tandatangan ? 'ya' : ''; // imej tandatangan sendiri TIDAK disertakan di sini
    return o;
  }
  /** Boleh melihat laporan dan RPH guru lain. */
  function isReviewer(u) { return u.peranan === 'admin' || u.peranan === 'gb' || u.peranan === 'penyelia'; }
  function lihatSemua(u) { return u.peranan === 'admin' || u.peranan === 'gb'; }
  /** Mengesahkan RPH ialah tugas GB dan GPK. Admin hanya mengurus sistem, kecuali jika dia sendiri GB/GPK (jawatan admin ditetapkan oleh admin itu). */
  function bolehSahkan(u) { return u.peranan === 'gb' || u.peranan === 'penyelia' || (u.peranan === 'admin' && /^(Guru Besar|GPK)/.test(str(u.jawatan))); }
  /** Guru Besar tiada penyelia di atasnya dalam sekolah, jadi beliau mengesahkan RPH sendiri. GPK tidak boleh. */
  function sahSendiri(u) { return u.peranan === 'gb' || (u.peranan === 'admin' && /^Guru Besar/.test(str(u.jawatan))); }
  function needSahkan(u) { if (!bolehSahkan(u)) throw err('IZIN', u.peranan === 'admin' ? 'Akaun admin hanya mengurus sistem. RPH disahkan oleh Guru Besar dan GPK.' : 'Hanya Guru Besar dan penyelia (GPK) boleh melakukan tindakan ini.'); }
  /** Akaun admin yang tidak mengajar: tiada nama atau jawatan guru, dan tidak disenaraikan sebagai guru. */
  function akaunSistem(g) { return g.peranan === 'admin' && g.jawatan === NAMA_SISTEM; }
  function jadiSistem(store, g) {
    g.nama = g.jawatan = NAMA_SISTEM; g.penyelia = ''; g.kategori_relief = ''; g.relief_kecuali = ''; g.subjek_diajar = ''; g.kelas_diajar = '';
    store.all('Guru').forEach(function (x) { if (x.penyelia === g.emel && x.emel !== g.emel) { x.penyelia = ''; store.put('Guru', 'emel', x); } });
  }
  function adaRekodGuru(store, g) {
    return store.all('Jadual').some(function (j) { return j.guru === g.emel; }) || store.all('RPH').some(function (r) { return r.guru === g.emel; }) ||
      store.all('Relief').some(function (l) { return l.guru_relief === g.emel || l.guru_asal === g.emel; });
  }
  /** Akaun yang belum pernah digunakan sebagai guru atau penyemak: selamat dijadikan akaun sistem secara automatik. */
  function belumDiguna(store, g) {
    return !g.tandatangan && !adaRekodGuru(store, g) && !store.all('Guru').some(function (x) { return x.penyelia === g.emel; }) &&
      !store.all('RPH').some(function (r) { return r.disemak_emel === g.emel || (r.disemak_oleh && r.disemak_oleh === g.nama); });
  }
  function needAdmin(u) { if (u.peranan !== 'admin') throw err('IZIN', 'Hanya pentadbir (admin) boleh melakukan tindakan ini.'); }
  function needReviewer(u) { if (!isReviewer(u)) throw err('IZIN', 'Hanya pentadbir/penyelia boleh melakukan tindakan ini.'); }

  /** lama = true: sertakan juga guru yang disekat (berpindah) yang masih ada RPH, supaya rekodnya boleh disemak dan dicetak. */
  function scopeEmails(store, u, lama) {
    var ada = {}; if (lama) store.all('RPH').forEach(function (r) { ada[r.guru] = 1; });
    var gs = store.all('Guru').filter(function (g) { return (g.aktif !== 'tidak' || ada[g.emel]) && !akaunSistem(g); });
    if (lihatSemua(u)) return gs.map(function (g) { return g.emel; });
    if (u.peranan === 'penyelia') return gs.filter(function (g) { return g.emel === u.emel || g.penyelia === u.emel; }).map(function (g) { return g.emel; });
    return [u.emel];
  }
  function inScope(store, u, email) {
    if (email === u.emel) return true;
    if (lihatSemua(u)) return true;
    if (u.peranan === 'penyelia') { var g = findBy(store.all('Guru'), 'emel', email); return !!g && g.penyelia === u.emel; }
    return false;
  }

  function dekor(r, gmap, mmap) {
    var o = copy(r), g = gmap[r.guru], m = mmap[r.minggu_id];
    o.guru_nama = g ? g.nama : r.guru;
    o.minggu_no = m ? m.no : '';
    return o;
  }
  function dekorList(store, list) {
    var gmap = indexBy(store.all('Guru'), 'emel'), mmap = indexBy(store.all('Minggu'), 'id');
    return list.map(function (r) { return dekor(r, gmap, mmap); });
  }

  /** RPH guru itu sendiri. RPH relief dipantau berasingan dan tidak dikira sebagai RPH Jadual Waktu guru itu. */
  function tanpaRelief(list) { return list.filter(function (r) { return !r.relief_id; }); }

  // ---- tarikh akhir menghantar RPH seminggu
  /** 'YYYY-MM-DDTHH:MM' atau '' jika sekolah tidak menetapkan tarikh akhir. */
  function tarikhAkhir(tet, m) {
    var n = +tet.akhir_hari, w = Math.abs(n), wd;
    if (!m || !n || w > 7) return '';
    wd = weekday(m.mula);
    var t = n > 0 ? addDays(m.mula, (w - wd + 7) % 7) : addDays(m.mula, -(((wd - w + 7) % 7) || 7));
    return t + 'T' + (normTime(tet.akhir_jam) || '23:59');
  }
  function sudahLewat(store, ctx, m) { var a = tarikhAkhir(getTetapan(store), m); return !!a && str(ctx.nowIso).slice(0, 16) > a; }
  /** Seminggu dikira lewat jika hantaran itu, atau mana-mana RPHnya, dibuat selepas tarikh akhir. Ditetapkan semasa menghantar, jadi menukar tarikh akhir tidak mengubah rekod lama. */
  function mingguLewat(h, mine) { return !!(h && h.lewat === 'ya') || mine.some(function (r) { return r.lewat === 'ya'; }); }
  /** Bila hantaran seminggu selesai: masa terkini antara hantaran minggu dan RPHnya. */
  function masaHantar(h, mine) {
    var t = h ? str(h.masa) : ''; tanpaRelief(mine).forEach(function (r) { if (str(r.tarikh_hantar) > t) t = str(r.tarikh_hantar); });
    return t;
  }

  // ---- kerja selepas mengajar & tugas relief
  function lepasAjar(r, ctx) { return r.tarikh < ctx.today || (r.tarikh === ctx.today && r.masa_tamat <= str(ctx.nowIso).slice(11, 16)); }
  function mingguTarikh(ms, t) { return ms.filter(function (m) { return t >= m.mula && t <= m.tamat; })[0] || null; }
  function ringkasRph(r, mmap) {
    var m = mmap[r.minggu_id];
    return { id: r.id, minggu_id: r.minggu_id, minggu_no: m ? m.no : '', tarikh: r.tarikh, masa_mula: r.masa_mula, masa_tamat: r.masa_tamat, subjek: r.subjek, kelas: r.kelas };
  }
  /** RPH yang dikembalikan penyelia, daripada SEMUA minggu. */
  function dikembalikan(store, u) {
    var mmap = indexBy(store.all('Minggu'), 'id');
    return sortBy(store.all('RPH').filter(function (r) { return r.guru === u.emel && r.status === S.BETUL; }), function (r) { return r.tarikh + r.masa_mula; })
      .map(function (r) { var o = ringkasRph(r, mmap); o.ulasan = clean(r.ulasan, 200); o.disemak_oleh = r.disemak_oleh; return o; });
  }
  /** Kelas sudah berlalu, RPH sudah dihantar, tetapi refleksi masih kosong. Bermula daripada tarikh semakan dimulakan (semak_slot_dari). */
  function refleksiBelum(store, ctx, u) {
    var dari = str(getTetapan(store).semak_slot_dari), mmap = indexBy(store.all('Minggu'), 'id');
    if (!dari) return [];
    return sortBy(store.all('RPH').filter(function (r) { return r.guru === u.emel && r.status !== S.DRAF && r.tarikh >= dari && lepasAjar(r, ctx) && !str(r.refleksi).trim(); }), function (r) { return r.tarikh + r.masa_mula; })
      .map(function (r) { return ringkasRph(r, mmap); });
  }
  /** Tugas relief yang belum ada RPH relief. ada(emel) menentukan guru yang disertakan. */
  function reliefBelum(store, ada) {
    var dari = str(getTetapan(store).semak_slot_dari), sudah = {}, gmap = indexBy(store.all('Guru'), 'emel'), ms = store.all('Minggu');
    if (!dari) return [];
    store.all('RPH').forEach(function (r) { if (r.relief_id) sudah[r.relief_id] = 1; });
    return sortBy(store.all('Relief').filter(function (l) { return l.tarikh >= dari && !sudah[l.id] && ada(l.guru_relief); }), function (l) { return l.tarikh + l.masa_mula; })
      .map(function (l) {
        var m = mingguTarikh(ms, l.tarikh);
        return { id: l.id, guru: l.guru_relief, minggu_id: m ? m.id : '', tarikh: l.tarikh, masa_mula: l.masa_mula, masa_tamat: l.masa_tamat, subjek: l.subjek, kelas: l.kelas,
          asal_nama: gmap[l.guru_asal] ? gmap[l.guru_asal].nama : l.guru_asal };
      });
  }
  function bertindih(a, b) { return toMin(a.masa_mula) < toMin(b.masa_tamat) && toMin(b.masa_mula) < toMin(a.masa_tamat); }

  function rphMinggu(rphs, email, mid) { return rphs.filter(function (r) { return r.guru === email && r.minggu_id === mid; }); }
  function bacaSebab(h) {
    try { var l = JSON.parse((h && h.sebab) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
  }
  /** Tanda versi RPH seminggu: berubah apabila RPH ditambah, dibuang, disemak atau refleksinya diisi. */
  function versiMinggu(mine) {
    var akhir = ''; mine.forEach(function (r) { if (str(r.dikemaskini) > akhir) akhir = str(r.dikemaskini); });
    return mine.length + '|' + akhir;
  }
  /**
   * Pemeriksa kelengkapan: bandingkan RPH seminggu dengan Jadual Waktu guru. mine = RPH guru itu dalam minggu m.
   * Hanya minggu yang tamat pada atau selepas tetapan "semak_slot_dari" disemak; minggu sebelum itu mengikut peraturan lama.
   */
  function pemeriksa(store) {
    var dari = str(getTetapan(store).semak_slot_dari), peta = cutiPeta(store), slot = {}, hant = indexBy(store.all('Hantaran'), 'id');
    store.all('Jadual').forEach(function (j) { if (str(j.kelas).trim()) (slot[j.guru] = slot[j.guru] || []).push(j); }); // slot tanpa kelas (cth perhimpunan) tidak perlu RPH
    var ganti = {}; store.all('Relief').forEach(function (l) { (ganti[l.guru_asal] = ganti[l.guru_asal] || []).push(l); });
    function rekod(emel, m) { return hant[emel + '|' + m.id] || null; }
    function disemak(m) { return !!dari && m.tamat >= dari; }
    /** Waktu dalam Jadual Waktu yang belum ada RPH (hari cuti dilangkau). [{kunci, tarikh, masa_mula, masa_tamat, subjek, kelas, sebab}] */
    function kosong(emel, m, mine) {
      var h = rekod(emel, m);
      if (!disemak(m) || (h && h.lengkap === 'ya')) return [];
      var baki = [], guna = {}, lama = {};
      mine = tanpaRelief(mine);
      function tindih(r, s) { return r.tarikh === s.tarikh && bertindih(r, s); }
      (slot[emel] || []).forEach(function (j) {
        var t = addDays(m.mula, (+j.hari - weekday(m.mula) + 7) % 7);
        if (t > m.tamat || peta[t]) return;
        var s = { tarikh: t, masa_mula: j.masa_mula, masa_tamat: j.masa_tamat, subjek: j.subjek, kelas: j.kelas }, ada = false;
        // 1) subjek & kelas sama: satu RPH boleh merangkumi beberapa waktu berturutan
        mine.forEach(function (r) { if (tindih(r, s) && nk(r.kelas) === nk(s.kelas) && nk(r.subjek) === nk(s.subjek)) { guna[r.id] = 1; ada = true; } });
        if (!ada) baki.push(s);
      });
      // 2) nama subjek/kelas ditulis berbeza: satu RPH pada masa itu dikira untuk satu waktu sahaja
      baki = sortBy(baki, function (s) { return s.tarikh + s.masa_mula; }).filter(function (s) {
        var r = mine.filter(function (x) { return !guna[x.id] && tindih(x, s); })[0];
        if (r) guna[r.id] = 1;
        return !r;
      });
      bacaSebab(h).forEach(function (x) { lama[x.kunci] = x.sebab; });
      return baki.map(function (s) {
        s.kunci = kunciRph(s);
        // pentadbir sudah menetapkan guru relief bagi waktu ini: sebabnya diisi sendiri
        s.sebab = lama[s.kunci] || ((ganti[emel] || []).some(function (l) { return tindih(l, s); }) ? 'Diganti guru relief' : '');
        return s;
      });
    }
    function lengkap(emel, m, mine) {
      var h = rekod(emel, m);
      return (h && h.lengkap === 'ya') || (tanpaRelief(mine).length > 0 && !kosong(emel, m, mine).length);
    }
    var K = {
      peta: peta, rekod: rekod, kosong: kosong,
      adaJadual: function (emel) { return !!(slot[emel] || []).length; },
      /** Telah menghantar seminggu penuh: tiada draf dan setiap waktu ada RPH atau sebab. */
      dihantar: function (emel, m, mine) { return tanpaRelief(mine).every(function (r) { return r.status !== S.DRAF; }) && lengkap(emel, m, mine); },
      /** Siap: seperti di atas dan tiada yang dikembalikan untuk pembetulan. */
      siap: function (emel, m, mine) { return tanpaRelief(mine).every(function (r) { return r.status === S.HANTAR || r.status === S.SAH; }) && lengkap(emel, m, mine); },
      /** Semua RPH disahkan: PDF rasmi seminggu boleh disimpan. */
      disahkan: function (emel, m, mine) { return mine.length > 0 && mine.every(function (r) { return r.status === S.SAH; }) && lengkap(emel, m, mine); },
      waktuTanpaRph: function (emel, m) { var h = rekod(emel, m); return h && h.lengkap === 'ya' ? bacaSebab(h) : []; },
      /** PDF rasmi seminggu belum disimpan, atau RPH berubah selepas ia disimpan (cth refleksi baru diisi). */
      pdfTertunda: function (emel, m, mine) {
        var h = rekod(emel, m);
        return disemak(m) && K.disahkan(emel, m, mine) && !(h && h.pdf_url && h.pdf_versi === versiMinggu(mine));
      }
    };
    return K;
  }
  /** Minggu ditutup: hanya guru yang belum siap boleh terus mengisi. Pulangkan sebab jika terkunci. */
  function sebabKunci(store, u, m) {
    if (m.status !== 'Tutup') return '';
    if (pemeriksa(store).siap(u.emel, m, rphMinggu(store.all('RPH'), u.emel, m.id))) {
      return 'Minggu ' + m.no + ' telah ditutup. RPH anda sudah lengkap dihantar, jadi hanya boleh dilihat.';
    }
    return '';
  }
  /** Minggu ditutup yang belum disiapkan guru — hanya dikira bagi minggu selepas akaun guru dicipta. */
  function tertunggakUntuk(store, m, g, rphs, K) {
    var sejak = str(g && g.dicipta).slice(0, 10);
    if (m.status !== 'Tutup' || (sejak && m.tamat < sejak)) return false;
    var mine = rphMinggu(rphs, g.emel, m.id);
    return !K.siap(g.emel, m, mine) && wajibHantar(store, g.emel, m, mine, K.peta);
  }
  function tertunggakMinggu(store, u) {
    if (akaunSistem(u)) return [];
    var rphs = store.all('RPH').filter(function (r) { return r.guru === u.emel; }), K = pemeriksa(store);
    return sortedMinggu(store).filter(function (m) { return tertunggakUntuk(store, m, u, rphs, K); }).map(function (m) { return m.id; });
  }
  /** PDF rasmi mingguan yang perlu disimpan oleh pelayar pengguna ini: minggu sendiri, dan (penyemak) guru berpindah yang tidak lagi log masuk. */
  function pdfTertundaSenarai(store, u) {
    var gs = store.all('Guru').filter(function (g) { return g.emel === u.emel || (g.aktif === 'tidak' && isReviewer(u) && inScope(store, u, g.emel)); });
    var ems = {}, per = {}, K = pemeriksa(store), out = [];
    gs.forEach(function (g) { ems[g.emel] = 1; });
    store.all('RPH').forEach(function (r) { if (ems[r.guru]) { var k = r.guru + '|' + r.minggu_id; (per[k] = per[k] || []).push(r); } });
    sortedMinggu(store).forEach(function (m) {
      gs.forEach(function (g) { var mine = per[g.emel + '|' + m.id]; if (mine && K.pdfTertunda(g.emel, m, mine)) out.push({ guru: g.emel, minggu_id: m.id }); });
    });
    return out.slice(0, 20);
  }

  // ------------------------------------------------------------------ pengguna
  /**
   * Kenal pasti pengguna. PENDAFTARAN TERTUTUP: hanya emel yang sudah ada dalam tab Guru (didaftarkan oleh pentadbir)
   * atau dalam ADMIN_EMAILS dibenarkan. Akaun Google/DELIMa yang sah sahaja TIDAK mencukupi.
   * tulis = false semasa aksi baca (tiada kunci tulis dipegang): tiada apa-apa disimpan.
   */
  function ensureUser(store, ctx, tulis) {
    var email = lc(ctx.email);
    if (!email) throw err('AUTH', 'Identiti pengguna tidak sah.');
    var admins = (ctx.adminEmails || []).map(lc);
    var gurus = store.all('Guru');
    var u = findBy(gurus, 'emel', email);
    var listedAdmin = admins.indexOf(email) >= 0;
    var namaEmel = email.split('@')[0].toUpperCase();
    if (u) {
      var ubah = false;
      if (listedAdmin && u.peranan !== 'admin') { u.peranan = 'admin'; ubah = true; }
      // guru yang didaftarkan dengan emel sahaja: lengkapkan nama & gambar daripada akaun Google pada log masuk pertama
      if (u.nama === namaEmel && clean(ctx.nama, 120) && clean(ctx.nama, 120) !== namaEmel) {
        u.nama = clean(ctx.nama, 120); if (!u.gambar_url) u.gambar_url = clean(ctx.gambar, 500); ubah = true;
      }
      if (ubah && tulis) store.put('Guru', 'emel', u);
      return u;
    }
    if (!listedAdmin) {
      if (!admins.length && !gurus.some(function (g) { return g.peranan === 'admin'; })) {
        throw err('DAFTAR', 'Sistem belum mempunyai pentadbir. Isi ADMIN_EMAILS dalam Code.gs, kemudian deploy versi baharu.');
      }
      throw err('DAFTAR', 'Emel ' + email + ' belum didaftarkan. Minta pentadbir sekolah menambah emel ini di Tetapan → Guru & Penyelia.');
    }
    u = {
      emel: email, nama: NAMA_SISTEM,
      telefon: '', jawatan: NAMA_SISTEM, peranan: 'admin', penyelia: '', subjek_diajar: '', kelas_diajar: '',
      gambar_url: clean(ctx.gambar, 500), aktif: 'ya', dicipta: ctx.nowIso
    };
    if (tulis) store.add('Guru', u);
    return u;
  }

  // ------------------------------------------------------------------ pengesahan input RPH
  function sanitizeRph(p, m) {
    var o = {};
    o.tarikh = str(p.tarikh).slice(0, 10);
    if (!isDate(o.tarikh)) throw err('SAH', 'Tarikh tidak sah.');
    if (o.tarikh < m.mula || o.tarikh > m.tamat) {
      throw err('SAH', 'Tarikh mesti dalam Minggu ' + m.no + ' (' + m.mula + ' hingga ' + m.tamat + ').');
    }
    o.masa_mula = normTime(p.masa_mula); o.masa_tamat = normTime(p.masa_tamat);
    if (!o.masa_mula || !o.masa_tamat) throw err('SAH', 'Masa mula dan masa tamat diperlukan.');
    if (toMin(o.masa_tamat) <= toMin(o.masa_mula)) throw err('SAH', 'Masa tamat mesti selepas masa mula.');
    o.subjek = clean(p.subjek, 120);
    if (!o.subjek) throw err('SAH', 'Subjek diperlukan.');
    o.kelas = clean(p.kelas, 60);
    if (!o.kelas) throw err('SAH', 'Kelas diperlukan.');
    o.tahun = clean(p.tahun, 20) || tahunDariKelas(o.kelas);
    o.tulisan = TULISAN.indexOf(p.tulisan) >= 0 ? p.tulisan : 'Rumi';
    o.templat = TEMPLAT.indexOf(p.templat) >= 0 ? p.templat : teka_templat(o.subjek);
    o.tajuk = text(p.tajuk, 500);
    o.standard_kandungan = text(p.standard_kandungan);
    o.standard_pembelajaran = text(p.standard_pembelajaran);
    o.objektif = text(p.objektif);
    o.kriteria = text(p.kriteria);
    // BM/BI: satu medan "Aktiviti PdPc". JAWI/ARAB: "Pendahuluan" (aktiviti) + "Pengembangan" (aktiviti_pengembangan)
    o.aktiviti = text(p.aktiviti, 12000);
    o.aktiviti_pengembangan = text(p.aktiviti_pengembangan, 12000);
    o.refleksi = text(p.refleksi);
    return o;
  }
  function kunciRph(r) { return [r.tarikh, r.masa_mula, nk(r.kelas), nk(r.subjek)].join('|'); }

  function getRph(store, id) {
    var r = findBy(store.all('RPH'), 'id', str(id));
    if (!r) throw err('TIADA', 'RPH tidak ditemui.');
    return r;
  }
  function needOwner(u, r) {
    if (r.guru !== u.emel) throw err('IZIN', 'Anda hanya boleh mengurus RPH sendiri.');
  }
  function perluKunci(store, u, r) {
    if (r.relief_id) return;   // tugas relief boleh diberi selepas guru itu menghantar minggunya
    var m = getMinggu(store, r.minggu_id), s = sebabKunci(store, u, m);
    if (s) throw err('TUTUP', s);
  }

  // ------------------------------------------------------------------ AKSI
  var A = {};

  A['bootstrap'] = function (store, ctx, u) {
    // Semakan Jadual Waktu bermula pada hari versi ini mula digunakan, supaya minggu lama tidak tiba-tiba dikira tidak lengkap
    if (!getTetapan(store).semak_slot_dari) setTetapan(store, 'semak_slot_dari', ctx.today);
    // Sekali sahaja (v1.11.0): akaun admin lama dicatat sebagai "Guru Besar" secara automatik. Yang belum pernah digunakan sebagai guru dijadikan akaun sistem
    if (!getTetapan(store).admin_asing) {
      setTetapan(store, 'admin_asing', 'ya');
      store.all('Guru').forEach(function (g) {
        if (g.peranan !== 'admin' || akaunSistem(g) || !belumDiguna(store, g)) return;
        jadiSistem(store, g); store.put('Guru', 'emel', g);
        if (g.emel === u.emel) u = g;
      });
    }
    var tet = getTetapan(store), ms = sortedMinggu(store), cur = currentMinggu(ms, ctx.today);
    var semuaGuru = store.all('Guru'), gurus = semuaGuru.filter(function (g) { return g.aktif !== 'tidak'; });
    var skop = isReviewer(u) ? scopeEmails(store, u, true) : [];
    var kelas = uniq(store.all('Murid').filter(function (m) { return m.aktif !== 'tidak'; }).map(function (m) { return m.kelas; })).sort();
    return {
      versi: VERSI, hari_ini: ctx.today,
      user: fullGuru(u), tetapan: tet, minggu: ms, minggu_semasa: cur ? cur.id : '',
      cuti: sortBy(store.all('Cuti'), function (c) { return c.mula; }),
      guru: gurus.filter(function (g) { return !akaunSistem(g); }).map(pubGuru), kelas: kelas, jawatan: u.peranan === 'admin' ? [NAMA_SISTEM].concat(JAWATAN) : JAWATAN,
      subjek: tet.senarai_subjek.split('\n').map(function (x) { return clean(x, 120); }).filter(Boolean),
      // guru yang disekat (berpindah) tetapi masih ada RPH: untuk penyemak membuka, mengesahkan dan mencetak rekodnya
      guru_lama: semuaGuru.filter(function (g) { return g.aktif === 'tidak' && skop.indexOf(g.emel) >= 0; }).map(pubGuru),
      tertunggak: tertunggakMinggu(store, u),
      bil_dikembalikan: dikembalikan(store, u).length,
      bil_relief: reliefBelum(store, function (e) { return e === u.emel; }).length,
      pdf_tertunda: tet.auto_drive === 'tidak' ? [] : pdfTertundaSenarai(store, u)
    };
  };

  // ---- profil
  A['profil.simpan'] = function (store, ctx, u, p) {
    if (p.jawatan === NAMA_SISTEM && u.peranan === 'admin') {   // admin yang hanya mengurus sistem: tiada maklumat guru
      if (!akaunSistem(u)) {
        if (adaRekodGuru(store, u)) throw err('SAH', 'Akaun ini mempunyai Jadual Waktu, RPH atau tugas relief, jadi ia masih akaun guru. Padam rekod itu jika ia data ujian, atau gunakan emel lain untuk mengurus sistem.');
        jadiSistem(store, u);
      }
      u.telefon = clean(p.telefon, 30);
      if (p.gambar_url !== undefined) u.gambar_url = clean(p.gambar_url, 600);
      store.put('Guru', 'emel', u);
      return fullGuru(u);
    }
    var nama = clean(p.nama, 120);
    if (!nama || nama === NAMA_SISTEM) throw err('SAH', 'Nama penuh diperlukan.');
    u.nama = nama;
    u.telefon = clean(p.telefon, 30);
    if (JAWATAN.indexOf(p.jawatan) >= 0) u.jawatan = p.jawatan;
    u.subjek_diajar = clean(p.subjek_diajar, 300);
    u.kelas_diajar = clean(p.kelas_diajar, 300);
    if (p.gambar_url !== undefined) u.gambar_url = clean(p.gambar_url, 600);
    store.put('Guru', 'emel', u);
    return fullGuru(u);
  };

  // ---- tandatangan digital penyelia/pentadbir (imej PNG kecil; dimasukkan ke PDF hanya bagi RPH yang beliau sahkan)
  var TANDATANGAN_MAKS = 45000; // had sel Google Sheets ialah 50,000 aksara
  A['tandatangan.saya'] = function (store, ctx, u) {
    if (!u.tandatangan) needReviewer(u); // bekas penyemak masih boleh melihat dan membuang tandatangannya sendiri
    return { data: u.tandatangan || '' };
  };
  A['tandatangan.simpan'] = function (store, ctx, u, p) {
    needSahkan(u);
    var d = str(p.data).trim();
    if (!/^data:image\/png;base64,[A-Za-z0-9+\/]+=*$/.test(d)) throw err('SAH', 'Tandatangan mestilah imej PNG yang sah.');
    if (d.length > TANDATANGAN_MAKS) throw err('SAH', 'Imej tandatangan terlalu besar. Gunakan imej yang lebih kecil atau ringkas.');
    u.tandatangan = d; store.put('Guru', 'emel', u);
    return fullGuru(u);
  };
  A['tandatangan.buang'] = function (store, ctx, u) {
    if (!u.tandatangan) needReviewer(u);
    u.tandatangan = ''; store.put('Guru', 'emel', u);
    return fullGuru(u);
  };
  /**
   * Tandatangan hanya untuk RPH berstatus Disahkan, milik penyemak yang mengesahkannya (bukan sesiapa lain).
   * Peranan semasa penyemak TIDAK disemak: RPH hanya boleh disahkan oleh penyemak, jadi pengesahan lama kekal sah walaupun beliau kini guru biasa.
   * Pulangkan peta { emel_penyemak: {data, nama, jawatan} } dan tetapkan r.disemak_emel (RPH lama: padan melalui nama penyemak).
   */
  function tandatanganPeta(store, list) {
    var gs = store.all('Guru'), peta = {};
    list.forEach(function (r) {
      if (r.status !== S.SAH) return;
      var g = r.disemak_emel ? findBy(gs, 'emel', r.disemak_emel) : null;
      if (!g && r.disemak_oleh) {
        var sama = gs.filter(function (x) { return x.nama === r.disemak_oleh && (isReviewer(x) || x.tandatangan); }); // hanya penyemak pernah boleh menyimpan tandatangan
        if (sama.length === 1) g = sama[0];
      }
      if (!g || !g.tandatangan) return;
      r.disemak_emel = g.emel;
      // akaun yang kini hanya mengurus sistem: kekalkan nama semasa RPH itu disahkan
      peta[g.emel] = akaunSistem(g) ? { data: g.tandatangan, nama: r.disemak_oleh, jawatan: '' } : { data: g.tandatangan, nama: g.nama, jawatan: g.jawatan };
    });
    return peta;
  }

  // ---- jadual waktu
  function sanitizeSlot(p) {
    var o = { hari: parseHari(p.hari), masa_mula: normTime(p.masa_mula), masa_tamat: normTime(p.masa_tamat) };
    if (!o.hari) throw err('SAH', 'Hari tidak sah.');
    if (!o.masa_mula || !o.masa_tamat) throw err('SAH', 'Masa mula dan tamat diperlukan.');
    if (toMin(o.masa_tamat) <= toMin(o.masa_mula)) throw err('SAH', 'Masa tamat mesti selepas masa mula.');
    o.subjek = clean(p.subjek, 120);
    if (!o.subjek) throw err('SAH', 'Subjek diperlukan.');
    o.kelas = clean(p.kelas, 60);
    o.tahun = clean(p.tahun, 20) || tahunDariKelas(o.kelas);
    o.catatan = clean(p.catatan, 200);
    return o;
  }
  A['jadual.senarai'] = function (store, ctx, u, p) {
    var g = p.guru ? lc(p.guru) : u.emel;
    if (!inScope(store, u, g)) throw err('IZIN', 'Anda tiada kebenaran melihat jadual guru ini.');
    return sortBy(store.all('Jadual').filter(function (s) { return s.guru === g; }), function (s) { return s.hari + s.masa_mula; });
  };
  /** Bilangan slot setiap guru, supaya admin tahu jadual siapa yang belum diisi. */
  A['jadual.ringkas'] = function (store, ctx, u) {
    needReviewer(u);
    var kira = {}; scopeEmails(store, u).forEach(function (e) { kira[e] = 0; });
    store.all('Jadual').forEach(function (s) { if (s.guru in kira) kira[s.guru]++; });
    return kira;
  };
  /** Guru mengurus jadual sendiri; admin boleh mengurus jadual mana-mana guru (p.guru). */
  function pemilikJadual(store, u, p) {
    var e = p && p.guru ? lc(p.guru) : u.emel, g = e === u.emel ? u : findBy(store.all('Guru'), 'emel', e);
    if (e !== u.emel && u.peranan !== 'admin') throw err('IZIN', 'Hanya guru itu sendiri dan admin boleh mengubah jadual ini.');
    if (!g || g.aktif === 'tidak') throw err('TIADA', 'Guru tidak ditemui atau tidak lagi aktif.');
    if (akaunSistem(g)) throw err('IZIN', 'Akaun Pentadbir Sistem tiada jadual sendiri. Pilih guru dahulu.');
    return e;
  }
  A['jadual.simpan'] = function (store, ctx, u, p) {
    var pemilik = pemilikJadual(store, u, p), o = sanitizeSlot(p), ex = p.id ? findBy(store.all('Jadual'), 'id', p.id) : null;
    if (p.id && (!ex || ex.guru !== pemilik)) throw err('TIADA', 'Slot jadual tidak ditemui.');
    if (ex) { for (var k in o) ex[k] = o[k]; store.put('Jadual', 'id', ex); return ex; }
    o.id = uid('j'); o.guru = pemilik;
    store.add('Jadual', o);
    return o;
  };
  A['jadual.padam'] = function (store, ctx, u, p) {
    var pemilik = pemilikJadual(store, u, p), ex = findBy(store.all('Jadual'), 'id', str(p.id));
    if (!ex || ex.guru !== pemilik) throw err('TIADA', 'Slot jadual tidak ditemui.');
    store.del('Jadual', 'id', ex.id);
    return { id: ex.id };
  };
  A['jadual.padamSemua'] = function (store, ctx, u, p) {
    var n = 0, pemilik = pemilikJadual(store, u, p);
    store.delWhere('Jadual', function (s) { var ok = s.guru === pemilik; if (ok) n++; return ok; });
    return { dipadam: n };
  };
  A['jadual.import'] = function (store, ctx, u, p) {
    var rows = p.rows || [], baru = [], ralat = [], dilangkau = 0, sedia = {}, pemilik = pemilikJadual(store, u, p);
    if (!rows.length) throw err('SAH', 'Tiada data untuk diimport.');
    if (rows.length > 300) throw err('SAH', 'Maksimum 300 baris sekali import.');
    var ganti = p.mod === 'ganti';
    if (!ganti) store.all('Jadual').filter(function (s) { return s.guru === pemilik; }).forEach(function (s) { sedia[s.hari + '|' + s.masa_mula + '|' + nk(s.kelas) + '|' + nk(s.subjek)] = 1; });
    rows.forEach(function (r, i) {
      try {
        var o = sanitizeSlot(r), key = o.hari + '|' + o.masa_mula + '|' + nk(o.kelas) + '|' + nk(o.subjek);
        if (sedia[key]) { dilangkau++; return; }
        sedia[key] = 1; o.id = uid('j') + i; o.guru = pemilik; baru.push(o);
      } catch (e) { ralat.push({ baris: i + 1, sebab: e.message }); }
    });
    if (ganti && !baru.length) throw err('SAH', 'Tiada baris sah untuk menggantikan jadual sedia ada.');
    simpanJadual(store, baru, ganti ? [pemilik] : []);
    return { ditambah: baru.length, dilangkau: dilangkau, ralat: ralat };
  };
  /** Tambah slot baharu DAHULU, kemudian barulah buang slot lama guru yang digantikan, supaya kegagalan di tengah jalan tidak menghilangkan jadual. */
  function simpanJadual(store, baru, gantiGuru) {
    var lama = {}; store.all('Jadual').forEach(function (s) { if (gantiGuru.indexOf(s.guru) >= 0) lama[s.id] = 1; });
    if (baru.length) store.addMany('Jadual', baru);
    if (Object.keys(lama).length) store.delWhere('Jadual', function (s) { return lama[s.id] === 1; });
  }

  /**
   * Satu fail untuk jadual semua guru (admin). Setiap baris mempunyai emel atau nama guru.
   * Mod "ganti" hanya menyentuh guru yang ada dalam fail, dan melangkau guru yang barisnya bermasalah.
   */
  function bacaJadualSemua(store, u, p) {
    needAdmin(u);
    var rows = p.rows || [], ganti = p.mod === 'ganti', gs = store.all('Guru'), pe = indexBy(gs, 'emel'), pn = {}, sedia = {}, per = {}, turutan = [], ralat = [];
    if (!rows.length) throw err('SAH', 'Tiada data untuk diimport.');
    if (rows.length > 4000) throw err('SAH', 'Maksimum 4,000 baris sekali import.');
    gs.forEach(function (g) { if (g.aktif !== 'tidak' && !akaunSistem(g)) (pn[nk(g.nama)] = pn[nk(g.nama)] || []).push(g); });
    store.all('Jadual').forEach(function (s) { (sedia[s.guru] = sedia[s.guru] || []).push(s); });
    function kunci(o) { return o.hari + '|' + o.masa_mula + '|' + nk(o.kelas) + '|' + nk(o.subjek); }
    rows.forEach(function (r, i) {
      var baris = +r.baris || i + 1, em = lc(r.emel), nm = nk(r.guru), g = null, sebab = '';
      if (em) { g = pe[em]; if (!g) sebab = 'Emel ini tiada dalam Guru & Penyelia.'; }
      else if (nm) {
        var l = pn[nm] || [];
        if (l.length === 1) g = l[0]; else sebab = l.length ? 'Lebih daripada seorang guru bernama ini. Isi emelnya.' : 'Nama ini tiada dalam Guru & Penyelia. Semak ejaan atau isi emelnya.';
      } else sebab = 'Tiada emel atau nama guru.';
      if (g && g.aktif === 'tidak') sebab = 'Guru ini tidak lagi aktif.';
      else if (g && akaunSistem(g)) sebab = 'Akaun Pentadbir Sistem tiada jadual.';
      if (sebab) { ralat.push({ baris: baris, guru: clean(r.emel || r.guru, 120), sebab: sebab }); return; }
      var x = per[g.emel];
      if (!x) {
        x = per[g.emel] = { emel: g.emel, nama: g.nama, sedia: (sedia[g.emel] || []).length, slot: [], dilangkau: 0, ralat: 0, k: {} };
        turutan.push(x);
        if (!ganti) (sedia[g.emel] || []).forEach(function (s) { x.k[kunci(s)] = 1; });
      }
      try {
        var o = sanitizeSlot(r), key = kunci(o);
        if (x.k[key]) { x.dilangkau++; return; }
        x.k[key] = 1; o.guru = g.emel; x.slot.push(o);
      } catch (e) { x.ralat++; ralat.push({ baris: baris, guru: g.nama, sebab: e.message }); }
    });
    turutan.forEach(function (x) { x.kekal = ganti && (x.ralat > 0 || !x.slot.length); });
    return { senarai: turutan, ralat: ralat, ganti: ganti };
  }
  function ringkasJadualSemua(h) {
    var jadi = h.senarai.filter(function (x) { return !x.kekal && x.slot.length; });
    return {
      guru: h.senarai.map(function (x) { return { emel: x.emel, nama: x.nama, sedia: x.sedia, baru: x.slot.length, dilangkau: x.dilangkau, ralat: x.ralat, kekal: x.kekal }; }),
      ralat: h.ralat.slice(0, 200), bil_ralat: h.ralat.length, bil_guru: jadi.length, ditambah: jadi.reduce(function (n, x) { return n + x.slot.length; }, 0)
    };
  }
  A['jadual.semakSemua'] = function (store, ctx, u, p) { return ringkasJadualSemua(bacaJadualSemua(store, u, p)); };
  A['jadual.importSemua'] = function (store, ctx, u, p) {
    var h = bacaJadualSemua(store, u, p), out = ringkasJadualSemua(h), baru = [], ganti = [];
    if (!out.ditambah) throw err('SAH', 'Tiada slot baharu yang sah untuk diimport.');
    h.senarai.forEach(function (x) {
      if (x.kekal || !x.slot.length) return;
      if (h.ganti) ganti.push(x.emel);
      x.slot.forEach(function (o) { o.id = uid('j') + baru.length; baru.push(o); });
    });
    simpanJadual(store, baru, ganti);
    return out;
  };

  // ---- pustaka standard (DSKP) — susunan lajur mengikut Sheet DSKP sekolah
  function sanitizePustaka(p) {
    var o = {
      subjek: clean(p.subjek, 120), tahun: clean(p.tahun, 20) || 'Semua', bahasa: clean(p.bahasa, 10).toUpperCase(),
      standard_kandungan: text(p.standard_kandungan, 2000), standard_pembelajaran: text(p.standard_pembelajaran, 2000),
      bidang: clean(p.bidang, 300), tema: clean(p.tema, 300), kemahiran: clean(p.kemahiran, 300), tajuk: clean(p.tajuk, 300)
    };
    if (!o.subjek) throw err('SAH', 'Mata pelajaran diperlukan.');
    if (!o.standard_kandungan && !o.standard_pembelajaran) throw err('SAH', 'Isi sekurang-kurangnya satu standard.');
    return o;
  }
  function kunciPustaka(o) { return [nk(o.subjek), o.tahun, nk(o.tajuk), nk(o.standard_kandungan), nk(o.standard_pembelajaran)].join('|'); }
  A['pustaka.ringkas'] = function (store) {
    var m = {}, order = [];
    store.all('Pustaka').forEach(function (r) {
      var k = r.subjek + '||' + r.tahun;
      if (!m[k]) { m[k] = { subjek: r.subjek, tahun: r.tahun, bahasa: r.bahasa, templat: templatDariBahasa(r.bahasa) || teka_templat(r.subjek), bilangan: 0 }; order.push(k); }
      m[k].bilangan++;
    });
    return order.sort().map(function (k) { return m[k]; });
  };
  /** Senarai tajuk (mengikut susunan DSKP) bagi subjek + tahun. */
  A['pustaka.tajuk'] = function (store, ctx, u, p) {
    var s = nk(p.subjek), seen = {}, out = [];
    store.all('Pustaka').forEach(function (r) {
      if (s && nk(r.subjek) !== s) return;
      if (!tahunPadan(r.tahun, p.tahun)) return;
      var k = r.tajuk || '(tanpa tajuk)';
      if (!seen[k]) { seen[k] = { tajuk: k, bilangan: 0 }; out.push(seen[k]); }
      seen[k].bilangan++;
    });
    return out;
  };
  A['pustaka.cari'] = function (store, ctx, u, p) {
    var s = nk(p.subjek), t = clean(p.tahun, 20), q = lc(p.q), tj = str(p.tajuk), out = [];
    var all = store.all('Pustaka');
    for (var i = 0; i < all.length && out.length < 400; i++) {
      var r = all[i];
      if (s && nk(r.subjek) !== s) continue;
      if (!tahunPadan(r.tahun, t)) continue;
      if (tj && (r.tajuk || '(tanpa tajuk)') !== tj) continue;
      if (q && (lc(r.tajuk + ' ' + r.standard_kandungan + ' ' + r.standard_pembelajaran).indexOf(q) < 0)) continue;
      out.push(r);
    }
    return out;
  };
  A['pustaka.tambah'] = function (store, ctx, u, p) {
    needAdmin(u);
    var o = sanitizePustaka(p); o.id = uid('p');
    store.add('Pustaka', o);
    return o;
  };
  A['pustaka.import'] = function (store, ctx, u, p) {
    needAdmin(u);
    var rows = p.rows || [], baru = [], ralat = [], kemaskini = 0;
    if (rows.length > 2000) throw err('SAH', 'Maksimum 2000 baris sekali import. Untuk DSKP penuh gunakan "Import daripada Google Sheet".');
    var sedia = {}, all = store.all('Pustaka');
    all.forEach(function (r) { sedia[kunciPustaka(r)] = r; });
    rows.forEach(function (r, i) {
      try {
        var o = sanitizePustaka(r), key = kunciPustaka(o);
        if (sedia[key] && sedia[key].id) { o.id = sedia[key].id; store.put('Pustaka', 'id', o); kemaskini++; }
        else { o.id = uid('p') + i; sedia[key] = o; baru.push(o); }
      } catch (e) { ralat.push({ baris: i + 1, sebab: e.message }); }
    });
    if (baru.length) store.addMany('Pustaka', baru);
    return { ditambah: baru.length, dikemaskini: kemaskini, ralat: ralat };
  };
  A['pustaka.padam'] = function (store, ctx, u, p) {
    needAdmin(u);
    if (p.id) { store.del('Pustaka', 'id', str(p.id)); return { dipadam: 1 }; }
    if (p.subjek) {
      var s = nk(p.subjek), t = clean(p.tahun, 20), n = 0;
      store.delWhere('Pustaka', function (r) { var ok = nk(r.subjek) === s && (!t || r.tahun === t); if (ok) n++; return ok; });
      return { dipadam: n };
    }
    throw err('SAH', 'Nyatakan standard untuk dipadam.');
  };
  // ---- minggu persekolahan (admin)
  A['minggu.simpan'] = function (store, ctx, u, p) {
    needAdmin(u);
    var no = clean(p.no, 6), mula = str(p.mula), tamat = str(p.tamat);
    if (!/^\d{1,3}$/.test(no)) throw err('SAH', 'Nombor minggu mesti angka.');
    if (!isDate(mula) || !isDate(tamat)) throw err('SAH', 'Tarikh mula dan tamat diperlukan.');
    if (tamat < mula) throw err('SAH', 'Tarikh tamat mesti selepas tarikh mula.');
    var all = store.all('Minggu'), ex = p.id ? findBy(all, 'id', p.id) : null;
    if (p.id && !ex) throw err('TIADA', 'Minggu tidak ditemui.');
    var bertindih = all.filter(function (m) { return (!ex || m.id !== ex.id) && !(tamat < m.mula || mula > m.tamat); })[0];
    if (bertindih) throw err('SAH', 'Tarikh bertindih dengan Minggu ' + bertindih.no + '.');
    if (ex) {
      if (ex.mula !== mula || ex.tamat !== tamat) {
        var luar = store.all('RPH').filter(function (r) { return r.minggu_id === ex.id && (r.tarikh < mula || r.tarikh > tamat); }).length;
        if (luar) throw err('SAH', luar + ' RPH berada di luar julat tarikh baharu. Laraskan RPH tersebut dahulu.');
      }
      ex.no = Number(no); ex.mula = mula; ex.tamat = tamat;
      store.put('Minggu', 'id', ex); return ex;
    }
    var m = { id: uid('w'), no: Number(no), mula: mula, tamat: tamat, status: 'Buka' };
    store.add('Minggu', m);
    return m;
  };
  A['minggu.status'] = function (store, ctx, u, p) {
    needAdmin(u);
    var m = getMinggu(store, p.id);
    if (p.status !== 'Buka' && p.status !== 'Tutup') throw err('SAH', 'Status tidak sah.');
    m.status = p.status; store.put('Minggu', 'id', m);
    return m;
  };
  A['minggu.padam'] = function (store, ctx, u, p) {
    needAdmin(u);
    var m = getMinggu(store, p.id);
    var n = store.all('RPH').filter(function (r) { return r.minggu_id === m.id; }).length;
    if (n) throw err('SAH', 'Minggu ' + m.no + ' mempunyai ' + n + ' RPH. Minggu hanya boleh dipadam jika tiada RPH.');
    store.del('Minggu', 'id', m.id);
    store.delWhere('Hantaran', function (h) { return h.minggu_id === m.id; });
    return { id: m.id };
  };

  // ---- kalendar cuti (admin)
  A['cuti.simpan'] = function (store, ctx, u, p) {
    needAdmin(u);
    var nama = clean(p.nama, 80), mula = str(p.mula), tamat = str(p.tamat) || mula;
    if (!nama) throw err('SAH', 'Nama cuti diperlukan.');
    if (!isDate(mula) || !isDate(tamat)) throw err('SAH', 'Tarikh cuti diperlukan.');
    if (tamat < mula) throw err('SAH', 'Tarikh tamat mesti pada atau selepas tarikh mula.');
    if (dn(tamat) - dn(mula) > 120) throw err('SAH', 'Tempoh cuti terlalu panjang (maksimum 120 hari). Semak tahun pada tarikh.');
    var all = store.all('Cuti'), ex = p.id ? findBy(all, 'id', str(p.id)) : null;
    if (p.id && !ex) throw err('TIADA', 'Cuti tidak ditemui.');
    var tindih = all.filter(function (c) { return (!ex || c.id !== ex.id) && !(tamat < c.mula || mula > c.tamat); })[0];
    if (tindih) throw err('SAH', 'Tarikh bertindih dengan cuti "' + tindih.nama + '".');
    var c = ex || { id: uid('c') };
    c.mula = mula; c.tamat = tamat; c.nama = nama;
    if (ex) store.put('Cuti', 'id', c); else store.add('Cuti', c);
    // RPH yang sudah wujud pada tarikh ini tidak disentuh; admin dimaklumkan bilangannya
    var n = store.all('RPH').filter(function (r) { return r.tarikh >= mula && r.tarikh <= tamat; }).length;
    return { id: c.id, mula: mula, tamat: tamat, nama: nama, rph_sedia_ada: n };
  };
  A['cuti.padam'] = function (store, ctx, u, p) {
    needAdmin(u);
    if (!findBy(store.all('Cuti'), 'id', str(p.id))) throw err('TIADA', 'Cuti tidak ditemui.');
    store.del('Cuti', 'id', str(p.id));
    return { id: str(p.id) };
  };

  // ---- RPH
  A['rph.senarai'] = function (store, ctx, u, p) {
    var g = p.guru ? lc(p.guru) : u.emel;
    if (!inScope(store, u, g)) throw err('IZIN', 'Anda tiada kebenaran melihat RPH guru ini.');
    var mid = str(p.minggu_id);
    var list = store.all('RPH').filter(function (r) { return r.guru === g && (!mid || r.minggu_id === mid); });
    list = sortBy(list, function (r) { return r.tarikh + r.masa_mula; });
    var res = { rph: dekorList(store, list), kunci: '', tertunggak: false };
    res.tandatangan = tandatanganPeta(store, res.rph);
    if (mid) {
      var m = getMinggu(store, mid), me = g === u.emel, K = pemeriksa(store), peta = K.peta, h = K.rekod(g, m);
      res.kunci = me ? sebabKunci(store, u, m) : '';
      res.tertunggak = tertunggakUntuk(store, m, findBy(store.all('Guru'), 'emel', g) || { emel: g }, list, K);
      res.slot_kosong = K.kosong(g, m, list);          // waktu dalam Jadual Waktu yang belum ada RPH
      res.tanpa_rph = K.waktuTanpaRph(g, m);           // waktu tanpa RPH yang sudah diberi sebab
      res.ada_jadual = K.adaJadual(g);
      res.versi = versiMinggu(list);
      res.disahkan_semua = K.disahkan(g, m, list);
      res.tarikh_akhir = tarikhAkhir(getTetapan(store), m);
      res.lepas_akhir = sudahLewat(store, ctx, m);
      res.dihantar_pada = K.dihantar(g, m, list) ? masaHantar(h, list) : '';
      res.lewat = mingguLewat(h, list);
      res.pdf_minggu = h && h.pdf_url && h.pdf_versi === res.versi ? h.pdf_url : '';
      res.cuti = cutiMinggu(peta, m);
      res.minggu_cuti = mingguCuti(peta, m);
      res.draf_cuti = list.filter(function (r) { return peta[r.tarikh] && drafKosong(r); }).length;
      res.draf_lapuk = me ? drafLapuk(store, g, m, list, peta).map(function (r) { return { id: r.id, tarikh: r.tarikh, masa_mula: r.masa_mula, masa_tamat: r.masa_tamat, subjek: r.subjek, kelas: r.kelas }; }) : [];
    }
    return res;
  };
  A['rph.satu'] = function (store, ctx, u, p) {
    var r = getRph(store, p.id);
    if (!inScope(store, u, r.guru)) throw err('IZIN', 'Tiada kebenaran.');
    return dekorList(store, [r])[0];
  };
  A['rph.simpan'] = function (store, ctx, u, p) {
    var ex = p.id ? getRph(store, p.id) : null, tugas = null, m;
    if (ex) needOwner(u, ex);
    if (!ex && p.relief_id) {
      // RPH relief: tarikh, masa dan kelas mengikut tugas yang ditetapkan pentadbir
      tugas = findBy(store.all('Relief'), 'id', str(p.relief_id));
      if (!tugas) throw err('TIADA', 'Tugas relief ini tidak ditemui. Mungkin sudah dibatalkan oleh pentadbir.');
      if (tugas.guru_relief !== u.emel) throw err('IZIN', 'Tugas relief ini bukan tugas anda.');
      if (store.all('RPH').some(function (r) { return r.relief_id === tugas.id; })) throw err('SAH', 'RPH relief bagi tugas ini sudah dibuat.');
      m = mingguTarikh(store.all('Minggu'), tugas.tarikh);
      if (!m) throw err('SAH', 'Tarikh relief ini tiada dalam mana-mana minggu persekolahan. Minta pentadbir menambah minggu itu.');
    } else m = getMinggu(store, ex ? ex.minggu_id : p.minggu_id);
    var tetap = tugas || (ex && ex.relief_id ? ex : null);
    if (tetap) { p = copy(p); p.tarikh = tetap.tarikh; p.masa_mula = tetap.masa_mula; p.masa_tamat = tetap.masa_tamat; if (tetap.kelas) p.kelas = tetap.kelas; }
    var o = sanitizeRph(p, m);
    if (ex) {
      if (ex.status !== S.DRAF && ex.status !== S.BETUL) {
        throw err('STATUS', 'RPH berstatus "' + ex.status + '" tidak boleh dikemaskini. Tarik balik terlebih dahulu jika perlu pindaan.');
      }
      for (var k in o) ex[k] = o[k];
      ex.dikemaskini = ctx.nowIso;
      store.put('RPH', 'id', ex);
      return dekorList(store, [ex])[0];
    }
    var s = tugas ? '' : sebabKunci(store, u, m);
    if (s) throw err('TUTUP', s);
    var r = copy(o), asal = tugas ? findBy(store.all('Guru'), 'emel', tugas.guru_asal) : null;
    r.tarikh_hantar = ''; r.lewat = ''; r.relief_id = tugas ? tugas.id : ''; r.relief_untuk = tugas ? (asal ? asal.nama : tugas.guru_asal) : '';
    r.id = uid('r'); r.minggu_id = m.id; r.guru = u.emel; r.status = S.DRAF;
    r.ulasan = ''; r.disemak_oleh = ''; r.disemak_emel = ''; r.tarikh_semak = ''; r.pdf_url = '';
    r.dicipta = ctx.nowIso; r.dikemaskini = ctx.nowIso;
    store.add('RPH', r);
    return dekorList(store, [r])[0];
  };
  /** Draf yang belum diisi apa-apa (cth hasil "Jana dari Jadual"). */
  function drafKosong(r) {
    return r.status === S.DRAF && !['tajuk', 'standard_kandungan', 'standard_pembelajaran', 'objektif', 'kriteria', 'aktiviti', 'aktiviti_pengembangan', 'refleksi']
      .some(function (k) { return str(r[k]).trim(); });
  }
  /**
   * Draf KOSONG yang tidak lagi sepadan dengan mana-mana slot Jadual Waktu semasa (cth jadual bertukar selepas draf dijana).
   * Tidak termasuk: RPH yang sudah berisi atau ada PBD, RPH relief, hari cuti (dikendali berasingan), dan guru tanpa Jadual Waktu.
   */
  function drafLapuk(store, emel, m, list, peta) {
    var slot = store.all('Jadual').filter(function (j) { return j.guru === emel; }), ada = {}, pbd = {};
    if (!slot.length) return [];
    function kunci(r) { return kunciRph(r) + '|' + r.masa_tamat; }
    slot.forEach(function (j) { ada[kunci({ tarikh: addDays(m.mula, (+j.hari - weekday(m.mula) + 7) % 7), masa_mula: j.masa_mula, masa_tamat: j.masa_tamat, kelas: j.kelas, subjek: j.subjek })] = 1; });
    var calon = list.filter(function (r) { return !r.relief_id && !peta[r.tarikh] && drafKosong(r) && !ada[kunci(r)]; });
    if (calon.length) store.all('PBD').forEach(function (b) { pbd[b.rph_id] = 1; });
    return calon.filter(function (r) { return !pbd[r.id]; });
  }
  /**
   * Buang draf KOSONG milik guru sendiri dalam satu minggu. RPH yang sudah berisi tidak disentuh.
   * Lalai: draf yang jatuh pada hari cuti. p.jadual = true: draf yang tidak lagi sepadan dengan Jadual Waktu.
   */
  A['rph.buangDrafCuti'] = function (store, ctx, u, p) {
    var m = getMinggu(store, p.minggu_id), peta = cutiPeta(store), ids = {}, n = 0, mine = rphMinggu(store.all('RPH'), u.emel, m.id);
    (p.jadual ? drafLapuk(store, u.emel, m, mine, peta) : mine.filter(function (r) { return peta[r.tarikh] && drafKosong(r); })).forEach(function (r) { ids[r.id] = 1; n++; });
    if (n) {
      store.delWhere('PBD', function (x) { return !!ids[x.rph_id]; });
      store.delWhere('RPH', function (r) { return !!ids[r.id]; });
    }
    return { dibuang: n };
  };
  /** Medan wajib yang belum diisi sebelum RPH boleh dihantar. */
  function kekuranganRph(r) {
    var tiada = [];
    if (!r.kelas) tiada.push('Kelas');
    if (!r.standard_kandungan && !r.standard_pembelajaran) tiada.push('Standard Kandungan/Pembelajaran');
    if (!r.objektif) tiada.push('Objektif Pembelajaran');
    if (!r.kriteria) tiada.push('Kriteria Kejayaan');
    if (!r.aktiviti && !r.aktiviti_pengembangan) tiada.push('Aktiviti PdPc');
    return tiada;
  }
  /** Tarikh hantar pertama dikekalkan apabila RPH dikembalikan untuk pembetulan, supaya guru tidak dikira lewat kerana membaikinya. */
  function tanda(r, ctx, lewat) {
    if (!r.tarikh_hantar) { r.tarikh_hantar = ctx.nowIso; r.lewat = lewat && !r.relief_id && r.status !== S.BETUL ? 'ya' : ''; }
    r.status = S.HANTAR; r.tarikh_semak = ''; r.disemak_oleh = ''; r.disemak_emel = ''; r.dikemaskini = ctx.nowIso; }
  A['rph.hantar'] = function (store, ctx, u, p) {
    var r = getRph(store, p.id); needOwner(u, r);
    if (r.status !== S.DRAF && r.status !== S.BETUL) throw err('STATUS', 'RPH ini sudah dihantar.');
    var tiada = kekuranganRph(r);
    if (tiada.length) throw err('SAH', 'Lengkapkan dahulu sebelum menghantar: ' + tiada.join(', ') + '.');
    tanda(r, ctx, sudahLewat(store, ctx, getMinggu(store, r.minggu_id)));
    store.put('RPH', 'id', r);
    return dekorList(store, [r])[0];
  };
  function ringkasSlot(s) { return str(s.tarikh).slice(8, 10) + '/' + str(s.tarikh).slice(5, 7) + ' ' + s.masa_mula + ' ' + s.subjek + ' ' + s.kelas; }
  /**
   * Hantar semua RPH guru bagi satu minggu sekali gus (Draf + Perlu Pembetulan). Semuanya atau tiada:
   * jika ada RPH yang belum lengkap, tiada satu pun dihantar dan RPH bermasalah disenaraikan.
   * Setiap waktu dalam Jadual Waktu mesti ada RPH; jika tidak, sebab diperlukan: p.sebab = [{kunci, sebab}] (kod ralat 'SLOT').
   * Guru yang tidak mengajar langsung minggu itu boleh menghantar dengan sebab sahaja.
   */
  A['rph.hantarMinggu'] = function (store, ctx, u, p) {
    var m = getMinggu(store, p.minggu_id);
    var mine = store.all('RPH').filter(function (r) { return r.guru === u.emel && r.minggu_id === m.id; });
    var kosong = pemeriksa(store).kosong(u.emel, m, mine), beri = {};
    (Array.isArray(p.sebab) ? p.sebab : []).forEach(function (x) { if (x) beri[str(x.kunci)] = clean(x.sebab, 200); });
    if (!mine.length && !(kosong.length && Object.keys(beri).length)) throw err('SAH', 'Tiada RPH untuk Minggu ' + m.no + '. Tambah RPH dahulu.');
    var hantar = sortBy(mine.filter(function (r) { return r.status === S.DRAF || r.status === S.BETUL; }), function (r) { return r.tarikh + r.masa_mula; });
    if (!hantar.length && !kosong.length) throw err('STATUS', 'Semua RPH Minggu ' + m.no + ' sudah dihantar.');
    var masalah = [];
    hantar.forEach(function (r) {
      var t = kekuranganRph(r);
      if (t.length) masalah.push(str(r.tarikh).slice(8, 10) + '/' + str(r.tarikh).slice(5, 7) + ' ' + r.subjek + ' ' + r.kelas + ' (' + t.join(', ') + ')');
    });
    if (masalah.length) {
      throw err('SAH', 'Minggu ' + m.no + ' belum boleh dihantar. Lengkapkan dahulu: ' + masalah.slice(0, 6).join('; ') + (masalah.length > 6 ? '; dan ' + (masalah.length - 6) + ' lagi' : '') + '.');
    }
    kosong.forEach(function (s) { if (beri[s.kunci] !== undefined) s.sebab = beri[s.kunci]; });
    var tanpaSebab = kosong.filter(function (s) { return s.sebab.length < 3; });
    if (tanpaSebab.length) {
      throw err('SLOT', tanpaSebab.length + ' waktu dalam Jadual Waktu belum ada RPH: ' + tanpaSebab.slice(0, 6).map(ringkasSlot).join('; ') +
        (tanpaSebab.length > 6 ? '; dan ' + (tanpaSebab.length - 6) + ' lagi' : '') + '. Isi RPH atau nyatakan sebab bagi setiap waktu.');
    }
    var lewat = sudahLewat(store, ctx, m);
    hantar.forEach(function (r) { tanda(r, ctx, lewat); store.put('RPH', 'id', r); });
    simpanHantaran(store, u.emel, m.id, function (h) {
      if (h.lengkap === 'ya') return;   // tambahan selepas minggu dihantar: sebab yang sudah diberi kekal
      if (!h.masa) { h.masa = ctx.nowIso; h.lewat = lewat ? 'ya' : ''; }
      h.lengkap = 'ya'; h.sebab = kosong.length ? JSON.stringify(kosong) : '';
    });
    return { minggu_id: m.id, minggu_no: m.no, lewat: lewat, dihantar: hantar.length, jumlah: mine.length, tanpa_rph: kosong.length, rph: dekorList(store, hantar) };
  };
  /** Ubah (atau cipta) baris Hantaran seorang guru bagi satu minggu. */
  function simpanHantaran(store, emel, mid, fn) {
    var id = emel + '|' + mid, h = findBy(store.all('Hantaran'), 'id', id), baru = !h;
    if (baru) h = { id: id, guru: emel, minggu_id: mid, masa: '', lengkap: '', sebab: '', pdf_url: '', pdf_versi: '', lewat: '' };
    fn(h);
    if (baru) store.add('Hantaran', h); else store.put('Hantaran', 'id', h);
    return h;
  }
  A['rph.tarik'] = function (store, ctx, u, p) {
    var r = getRph(store, p.id); needOwner(u, r);
    if (r.status !== S.HANTAR) throw err('STATUS', 'Hanya RPH berstatus "Dihantar" boleh ditarik balik.');
    perluKunci(store, u, r);
    r.status = S.DRAF; r.dikemaskini = ctx.nowIso;
    if (!r.ulasan) { r.tarikh_hantar = ''; r.lewat = ''; }   // ditarik sebelum disemak: tarikh hantar dikira semula
    store.put('RPH', 'id', r);
    return dekorList(store, [r])[0];
  };
  A['rph.refleksi'] = function (store, ctx, u, p) {
    var r = getRph(store, p.id); needOwner(u, r);
    r.refleksi = text(p.refleksi); r.dikemaskini = ctx.nowIso;
    store.put('RPH', 'id', r);
    return dekorList(store, [r])[0];
  };
  A['rph.padam'] = function (store, ctx, u, p) {
    var r = getRph(store, p.id);
    if (u.peranan !== 'admin') {
      needOwner(u, r);
      if (r.status !== S.DRAF && r.status !== S.BETUL) throw err('STATUS', 'RPH yang sudah dihantar/disahkan tidak boleh dipadam. Tarik balik dahulu.');
    }
    store.delWhere('PBD', function (x) { return x.rph_id === r.id; });
    store.del('RPH', 'id', r.id);
    // minggu yang sudah dikira lengkap disemak semula dengan Jadual Waktu (sebab yang pernah diberi dikekalkan)
    if (findBy(store.all('Hantaran'), 'id', r.guru + '|' + r.minggu_id)) simpanHantaran(store, r.guru, r.minggu_id, function (h) { h.lengkap = ''; });
    return { id: r.id };
  };
  A['rph.salin'] = function (store, ctx, u, p) {
    var ms = sortedMinggu(store), to = getMinggu(store, p.ke), idx = ms.map(function (m) { return m.id; }).indexOf(to.id);
    var from = p.dari ? getMinggu(store, p.dari) : (idx > 0 ? ms[idx - 1] : null);
    if (!from) throw err('TIADA', 'Tiada minggu sebelumnya untuk disalin.');
    if (from.id === to.id) throw err('SAH', 'Minggu sumber dan destinasi sama.');
    var s = sebabKunci(store, u, to); if (s) throw err('TUTUP', s);
    var diff = dn(to.mula) - dn(from.mula), all = store.all('RPH'), ada = {}, baru = [], peta = cutiPeta(store), cuti = 0;
    all.filter(function (r) { return r.guru === u.emel && r.minggu_id === to.id; }).forEach(function (r) { ada[kunciRph(r)] = 1; });
    var sumber = all.filter(function (r) { return r.guru === u.emel && r.minggu_id === from.id && !r.relief_id; });   // RPH relief tidak berulang
    sumber.forEach(function (r, i) {
      var t = addDays(r.tarikh, diff);
      if (t < to.mula || t > to.tamat) return;
      if (peta[t]) { cuti++; return; }
      var n = copy(r); n.tarikh = t;
      if (ada[kunciRph(n)]) return;
      n.id = uid('r') + i; n.minggu_id = to.id; n.status = S.DRAF; n.refleksi = ''; n.ulasan = ''; n.disemak_oleh = ''; n.disemak_emel = '';
      n.tarikh_semak = ''; n.pdf_url = ''; n.tarikh_hantar = ''; n.lewat = ''; n.dicipta = ctx.nowIso; n.dikemaskini = ctx.nowIso;
      ada[kunciRph(n)] = 1; baru.push(n);
    });
    if (baru.length) store.addMany('RPH', baru);
    return { disalin: baru.length, dilangkau: sumber.length - baru.length - cuti, cuti: cuti, dari: from.no };
  };
  A['rph.jana'] = function (store, ctx, u, p) {
    var m = getMinggu(store, p.minggu_id), s = sebabKunci(store, u, m);
    if (s) throw err('TUTUP', s);
    var slots = store.all('Jadual').filter(function (j) { return j.guru === u.emel; });
    if (!slots.length) throw err('TIADA', 'Jadual waktu anda masih kosong. Isi Jadual Waktu dahulu.');
    var ada = {}, baru = [], peta = cutiPeta(store), cuti = 0, mine = rphMinggu(store.all('RPH'), u.emel, m.id), hanya = null;
    mine.forEach(function (r) { ada[kunciRph(r)] = 1; });
    if (p.kosong) { hanya = {}; pemeriksa(store).kosong(u.emel, m, mine).forEach(function (s) { hanya[s.kunci] = 1; }); }   // hanya waktu yang belum ada RPH
    slots.forEach(function (j, i) {
      var t = addDays(m.mula, (+j.hari - weekday(m.mula) + 7) % 7);
      if (t < m.mula || t > m.tamat) return;
      if (peta[t]) { cuti++; return; }
      var n = {
        id: uid('r') + i, minggu_id: m.id, guru: u.emel, tarikh: t, masa_mula: j.masa_mula, masa_tamat: j.masa_tamat,
        subjek: j.subjek, tahun: j.tahun || tahunDariKelas(j.kelas), kelas: j.kelas, tulisan: 'Rumi', templat: teka_templat(j.subjek),
        tajuk: '', standard_kandungan: '', standard_pembelajaran: '', objektif: '', kriteria: '', aktiviti: '', aktiviti_pengembangan: '', refleksi: '',
        status: S.DRAF, ulasan: '', disemak_oleh: '', disemak_emel: '', tarikh_semak: '', pdf_url: '', dicipta: ctx.nowIso, dikemaskini: ctx.nowIso
      };
      if (ada[kunciRph(n)] || (hanya && !hanya[kunciRph(n)])) return;
      ada[kunciRph(n)] = 1; baru.push(n);
    });
    if (baru.length) store.addMany('RPH', baru);
    return { dijana: baru.length, dilangkau: slots.length - baru.length - cuti, cuti: cuti };
  };
  A['rph.pdfInfo'] = function (store, ctx, u, p) {
    var r = getRph(store, p.id);
    if (!inScope(store, u, r.guru)) throw err('IZIN', 'Tiada kebenaran.');
    var g = findBy(store.all('Guru'), 'emel', r.guru), m = getMinggu(store, r.minggu_id);
    return { guru_nama: g ? g.nama : r.guru, minggu_no: m.no, tarikh: r.tarikh, masa_mula: r.masa_mula, masa_tamat: r.masa_tamat,
      subjek: r.subjek, kelas: r.kelas, id: r.id, pdf_url: r.pdf_url, relief: !!r.relief_id };
  };
  /** Maklumat untuk menyimpan PDF rasmi seminggu (dipakai oleh Code.gs). Pemilik atau penyemaknya; hanya selepas semua RPH disahkan. */
  A['minggu.pdfInfo'] = function (store, ctx, u, p) {
    var emel = p.guru ? lc(p.guru) : u.emel, m = getMinggu(store, p.minggu_id);
    if (!inScope(store, u, emel)) throw err('IZIN', 'Tiada kebenaran.');
    var mine = rphMinggu(store.all('RPH'), emel, m.id), K = pemeriksa(store), h = K.rekod(emel, m), g = findBy(store.all('Guru'), 'emel', emel);
    if (!K.disahkan(emel, m, mine)) throw err('STATUS', 'PDF rasmi seminggu hanya boleh disimpan selepas semua RPH minggu itu disahkan.');
    if (str(p.versi) !== versiMinggu(mine)) throw err('BERUBAH', 'RPH minggu ini telah berubah. Muat semula halaman dan cuba lagi.');
    return { guru: emel, guru_nama: g ? g.nama : emel, minggu_id: m.id, minggu_no: m.no, versi: versiMinggu(mine), pdf_url: h ? h.pdf_url : '' };
  };
  A['minggu.setPdf'] = function (store, ctx, u, p) {
    var info = A['minggu.pdfInfo'](store, ctx, u, p), url = clean(p.url, 600);
    if (!/^https:\/\/(drive|docs)\.google\.com\//.test(url)) throw err('SAH', 'Pautan PDF tidak sah.');
    simpanHantaran(store, info.guru, info.minggu_id, function (h) { h.pdf_url = url; h.pdf_versi = info.versi; });
    return { guru: info.guru, minggu_id: info.minggu_id, pdf_url: url };
  };
  A['rph.setPdf'] = function (store, ctx, u, p) {
    var r = getRph(store, p.id); needOwner(u, r);
    r.pdf_url = clean(p.url, 600); store.put('RPH', 'id', r);
    return { id: r.id, pdf_url: r.pdf_url };
  };

  // ---- pengesahan pentadbir
  A['pengesahan.senarai'] = function (store, ctx, u, p) {
    needSahkan(u);
    var emels = scopeEmails(store, u, true), mid = str(p.minggu_id), st = str(p.status || S.HANTAR), g = p.guru ? lc(p.guru) : '';
    var list = store.all('RPH').filter(function (r) {
      return emels.indexOf(r.guru) >= 0 && (r.guru !== u.emel || sahSendiri(u)) && (!mid || r.minggu_id === mid) && (!g || r.guru === g) &&
        (st === 'semua' ? r.status !== S.DRAF : r.status === st);
    });
    return dekorList(store, sortBy(list, function (r) { return r.guru + r.tarikh + r.masa_mula; }));
  };
  function semak(store, ctx, u, r, status, ulasan) {
    if (!inScope(store, u, r.guru) || !bolehSahkan(u)) throw err('IZIN', 'Anda bukan penyelia bagi guru ini.');
    if (r.guru === u.emel && !sahSendiri(u)) throw err('IZIN', 'Anda tidak boleh mengesahkan RPH sendiri. RPH anda disahkan oleh Guru Besar atau penyelia anda.');
    r.status = status; r.ulasan = text(ulasan, 1500); r.disemak_oleh = u.nama; r.disemak_emel = u.emel; r.tarikh_semak = ctx.nowIso; r.dikemaskini = ctx.nowIso;
    store.put('RPH', 'id', r);
  }
  A['rph.sahkan'] = function (store, ctx, u, p) {
    needSahkan(u);
    var r = getRph(store, p.id);
    if (r.status !== S.HANTAR) throw err('STATUS', 'Hanya RPH berstatus "Dihantar" boleh disahkan.');
    semak(store, ctx, u, r, S.SAH, p.ulasan);
    return dekorList(store, [r])[0];
  };
  A['rph.kembalikan'] = function (store, ctx, u, p) {
    needSahkan(u);
    var r = getRph(store, p.id);
    if (r.status !== S.HANTAR && r.status !== S.SAH) throw err('STATUS', 'RPH ini belum dihantar.');
    if (!text(p.ulasan)) throw err('SAH', 'Sila nyatakan ulasan/pembetulan yang diperlukan.');
    semak(store, ctx, u, r, S.BETUL, p.ulasan);
    return dekorList(store, [r])[0];
  };
  A['rph.sahkanBanyak'] = function (store, ctx, u, p) {
    needSahkan(u);
    var ids = (p.ids || []).slice(0, 200), n = 0, ralat = 0;
    ids.forEach(function (id) {
      try {
        var r = getRph(store, id);
        if (r.status !== S.HANTAR) { ralat++; return; }
        semak(store, ctx, u, r, S.SAH, p.ulasan || ''); n++;
      } catch (e) { ralat++; }
    });
    return { disahkan: n, dilangkau: ralat };
  };

  // ---- murid (admin)
  A['murid.senarai'] = function (store, ctx, u, p) {
    needAdmin(u);
    var k = nk(p.kelas), q = lc(p.q);
    var list = store.all('Murid').filter(function (m) { return (!k || nk(m.kelas) === k) && (!q || lc(m.nama + ' ' + m.id).indexOf(q) >= 0); });
    list = sortBy(list, function (m) { return nk(m.kelas) + '|' + lc(m.nama); });
    return { jumlah: list.length, murid: list.slice(0, 600), kelas: uniq(store.all('Murid').map(function (m) { return m.kelas; })).sort() };
  };
  A['murid.import'] = function (store, ctx, u, p) {
    needAdmin(u);
    var rows = p.rows || [], baru = [], ralat = [], kemaskini = 0;
    if (!rows.length) throw err('SAH', 'Tiada data untuk diimport.');
    if (rows.length > 2000) throw err('SAH', 'Maksimum 2000 murid sekali import.');
    var sedia = indexBy(store.all('Murid'), 'id'), dalam = {};
    rows.forEach(function (r, i) {
      var nama = clean(r.nama, 150), kelas = clean(r.kelas, 60), id = clean(r.id, 40);
      if (!nama || !kelas) { ralat.push({ baris: i + 1, sebab: 'Nama dan kelas diperlukan.' }); return; }
      if (!id) id = 'M' + uid('') + i;
      if (dalam[id]) { ralat.push({ baris: i + 1, sebab: 'ID berganda dalam fail: ' + id }); return; }
      dalam[id] = 1;
      // Agama: jika tidak dinyatakan dalam baris, kekalkan nilai sedia ada (import ID/Nama/Kelas tidak memadam agama)
      var agama = r.agama !== undefined && r.agama !== null ? normAgama(r.agama) : (sedia[id] ? str(sedia[id].agama) : '');
      var o = { id: id, nama: nama, kelas: kelas, aktif: 'ya', agama: agama };
      if (sedia[id]) { store.put('Murid', 'id', o); kemaskini++; } else { baru.push(o); }
    });
    if (baru.length) store.addMany('Murid', baru);
    return { ditambah: baru.length, dikemaskini: kemaskini, ralat: ralat };
  };
  A['murid.padam'] = function (store, ctx, u, p) {
    needAdmin(u);
    var n = 0;
    if (p.id) { store.del('Murid', 'id', str(p.id)); n = 1; }
    else if (p.kelas) { var k = nk(p.kelas); store.delWhere('Murid', function (m) { var ok = nk(m.kelas) === k; if (ok) n++; return ok; }); }
    else throw err('SAH', 'Nyatakan murid atau kelas.');
    return { dipadam: n };
  };

  // ---- rekod perkembangan murid (PBD)
  function muridKelas(store, kelas) {
    var peta = {}; store.all('Murid').forEach(function (m) { if (m.aktif !== 'tidak') (peta[nk(m.kelas)] = peta[nk(m.kelas)] || []).push(m); });
    return sortBy(ahliKelas(peta, kelas), function (m) { return lc(m.nama); });
  }
  /** Murid bagi satu slot. Kelas bergabung ("1 Alamanda, 1 Akasia", cth. Pendidikan Moral) mengambil murid semua kelas itu. */
  function ahliKelas(peta, kelas) {
    var k = nk(kelas); if (peta[k]) return peta[k];
    var out = []; uniq(k.split(/\s*[,&+]\s*/)).forEach(function (x) { if (x && peta[x]) out = out.concat(peta[x]); });
    return out;
  }
  /** Murid dalam kelas yang mengikuti subjek. Murid yang belum ditetapkan agama sentiasa disertakan supaya tiada yang tercicir. */
  function padanKumpulan(senarai, subjek) {
    var kump = kumpulanSubjek(subjek);
    if (!kump) return senarai;
    return senarai.filter(function (m) { var a = normAgama(m.agama); return !a || a === kump; });
  }
  A['pbd.senarai'] = function (store, ctx, u, p) {
    var mid = str(p.minggu_id), kelas = p.kelas && p.kelas !== 'semua' ? nk(p.kelas) : '';
    var semuaMinggu = mid === 'semua';
    var rphs = store.all('RPH').filter(function (r) { return r.guru === u.emel && !tiadaPbd(r.subjek); });
    var murid = store.all('Murid').filter(function (m) { return m.aktif !== 'tidak'; });
    var murid2kelas = {}; murid.forEach(function (m) { var k = nk(m.kelas); (murid2kelas[k] = murid2kelas[k] || []).push(m); });
    var ids = indexBy(rphs, 'id'), nilai = {}; // nilai[rph_id][murid_id] = 1 jika TP sah
    store.all('PBD').forEach(function (b) { if (ids[b.rph_id] && /^[1-6]$/.test(b.tp)) (nilai[b.rph_id] = nilai[b.rph_id] || {})[b.murid_id] = 1; });
    function kira(r) {
      // Hanya murid dalam kumpulan subjek (cth. murid Islam bagi Pendidikan Islam) dikira
      var ahli = padanKumpulan(ahliKelas(murid2kelas, r.kelas), r.subjek), jum = ahli.length, nl = nilai[r.id] || {};
      var d = ahli.filter(function (m) { return nl[m.id]; }).length;
      var o = dekorList(store, [r])[0]; o.jumlah_murid = jum; o.dinilai = d; o.lengkap = jum > 0 && d >= jum; o.ditangguh = ditangguh(r);
      return o;
    }
    var semua = rphs.map(kira), tertunggak = semua.filter(function (r) { return r.tarikh <= ctx.today && !r.lengkap && r.jumlah_murid > 0 && !r.relief_id && !r.ditangguh; }).length; // PBD tidak wajib bagi kelas relief atau kelas yang ditangguhkan
    var list = semua.filter(function (r) {
      if (semuaMinggu) { if (r.lengkap || r.relief_id || r.ditangguh || r.jumlah_murid === 0 || r.tarikh > ctx.today) return false; }
      else if (mid && r.minggu_id !== mid) return false;
      return !kelas || nk(r.kelas) === kelas;
    });
    var dalamMinggu = semua.filter(function (r) { return semuaMinggu || !mid || r.minggu_id === mid; });
    return {
      rph: sortBy(list, function (r) { return r.tarikh + r.masa_mula; }),
      kelas: uniq(dalamMinggu.map(function (r) { return r.kelas; })).sort(),
      ringkas: {
        jumlah: list.length, siap: list.filter(function (r) { return r.lengkap; }).length,
        belum: list.filter(function (r) { return !r.lengkap && !r.ditangguh; }).length
      },
      tertunggak: tertunggak
    };
  };
  /**
   * Rumusan TP setiap murid bagi satu kelas & subjek, daripada semua RPH guru itu sendiri. p = { kelas, subjek, dari, hingga }.
   * Sistem tidak menetapkan TP akhir: guru menentukannya berdasarkan TP terkini, TP paling kerap dan sejarah penuh.
   */
  A['pbd.rumusan'] = function (store, ctx, u, p) {
    var rphs = store.all('RPH').filter(function (r) { return r.guru === u.emel && !tiadaPbd(r.subjek); }), ids = indexBy(rphs, 'id'), rek = {}, pilihan = {}, susun = [];
    store.all('PBD').forEach(function (b) { if (ids[b.rph_id] && /^[1-6]$/.test(b.tp)) (rek[b.rph_id] = rek[b.rph_id] || {})[b.murid_id] = +b.tp; });
    rphs.forEach(function (r) {
      var k = nk(r.kelas) + '|' + nk(r.subjek);
      if (!pilihan[k]) { pilihan[k] = { kunci: k, kelas: r.kelas, subjek: r.subjek, bilangan: 0 }; susun.push(k); }
      if (rek[r.id]) pilihan[k].bilangan++;
    });
    var senarai = susun.sort().map(function (k) { return pilihan[k]; }), out = { pilihan: senarai, kunci: '', sesi: [], murid: [], tanpa_nama: 0 };
    var pilih = pilihan[nk(p.kelas) + '|' + nk(p.subjek)] || senarai.filter(function (x) { return x.bilangan; })[0] || senarai[0];
    if (!pilih) return out;
    var dari = isDate(str(p.dari)) ? p.dari : '', hingga = isDate(str(p.hingga)) ? p.hingga : '', mmap = indexBy(store.all('Minggu'), 'id');
    var sesi = sortBy(rphs.filter(function (r) { return rek[r.id] && nk(r.kelas) + '|' + nk(r.subjek) === pilih.kunci && (!dari || r.tarikh >= dari) && (!hingga || r.tarikh <= hingga); }), function (r) { return r.tarikh + r.masa_mula; });
    var ahli = padanKumpulan(muridKelas(store, pilih.kelas), pilih.subjek), dalam = indexBy(ahli, 'id'), semua = indexBy(store.all('Murid'), 'id'), hilang = {}, lain = [];
    sesi.forEach(function (r) { Object.keys(rek[r.id]).forEach(function (id) { if (dalam[id]) return; if (!semua[id]) { hilang[id] = 1; return; } dalam[id] = semua[id]; lain.push(semua[id]); }); });
    out.kunci = pilih.kunci; out.kelas = pilih.kelas; out.subjek = pilih.subjek; out.tanpa_nama = Object.keys(hilang).length;
    out.sesi = sesi.map(function (r) { var o = ringkasRph(r, mmap); o.tajuk = clean(r.tajuk, 120); o.standard = clean(r.standard_pembelajaran, 200); return o; });
    out.murid = ahli.concat(sortBy(lain, function (m) { return lc(m.nama); })).map(function (m) {
      var tp = sesi.map(function (r) { return rek[r.id][m.id] || ''; }), ada = tp.filter(Boolean), kira = [0, 0, 0, 0, 0, 0], kerap = '';
      ada.forEach(function (t) { kira[t - 1]++; });
      kira.forEach(function (n, i) { if (n && (!kerap || n >= kira[kerap - 1])) kerap = i + 1; });   // seri: TP yang lebih tinggi
      if (kerap && kira[kerap - 1] === 1 && ada.length > 1) kerap = '';   // tiada TP yang berulang: tidak bermakna
      return { id: m.id, nama: m.nama, pindah: lain.indexOf(m) >= 0, tp: tp, kira: kira, dinilai: ada.length, terkini: ada.length ? ada[ada.length - 1] : '', kerap: kerap };
    });
    return out;
  };
  /** Rekod perkembangan murid dan evidens ialah milik guru yang mengisinya: penyelia dan admin pun tidak boleh membukanya dalam sistem. */
  function needPemilikPbd(u, r) {
    if (r.guru !== u.emel) throw err('IZIN', 'Rekod Perkembangan Murid hanya boleh dibuka oleh guru yang mengisinya.');
    if (tiadaPbd(r.subjek)) throw err('SAH', 'Tasmik tidak memerlukan rekod PBD.');
  }
  /** Maklumat untuk menyimpan/membaca gambar evidens (dipakai oleh Code.gs). Hanya pemilik RPH; murid_id pilihan. */
  A['evidens.info'] = function (store, ctx, u, p) {
    var r = getRph(store, p.rph_id); needPemilikPbd(u, r);
    var d = dekorList(store, [r])[0], murid = '';
    if (p.murid_id) {
      var m = findBy(muridKelas(store, r.kelas), 'id', str(p.murid_id));
      if (!m) throw err('TIADA', 'Murid tidak ditemui dalam kelas ini.');
      murid = m.nama;
    }
    return {
      rph_id: r.id, guru_nama: d.guru_nama, minggu_no: d.minggu_no, tarikh: r.tarikh, hari: HARI[weekday(r.tarikh)] || '',
      masa_mula: r.masa_mula, masa_tamat: r.masa_tamat, subjek: r.subjek, kelas: r.kelas, murid_nama: murid,
      dipakai: store.all('PBD').filter(function (b) { return b.rph_id === r.id && b.evidens_url; }).map(function (b) { return b.evidens_url; })
    };
  };
  A['pbd.muat'] = function (store, ctx, u, p) {
    var r = getRph(store, p.rph_id); needPemilikPbd(u, r);
    var rek = {}; store.all('PBD').forEach(function (b) { if (b.rph_id === r.id) rek[b.murid_id] = b; });
    var kelas = muridKelas(store, r.kelas), kump = kumpulanSubjek(r.subjek), semua = !!p.semua;
    var ahli = semua ? kelas : padanKumpulan(kelas, r.subjek);
    var murid = ahli.map(function (m) {
      var b = rek[m.id] || {};
      return { id: m.id, nama: m.nama, agama: normAgama(m.agama), tp: b.tp || '', evidens_url: b.evidens_url || '', catatan: b.catatan || '' };
    });
    return {
      rph: dekorList(store, [r])[0], murid: murid, boleh_isi: r.guru === u.emel, tp_huraian: {},
      kumpulan: kump, semua: semua, jumlah_kelas: kelas.length,
      tanpa_agama: kump ? kelas.filter(function (m) { return !normAgama(m.agama); }).length : 0
    };
  };
  A['pbd.simpan'] = function (store, ctx, u, p) {
    var r = getRph(store, p.rph_id); needPemilikPbd(u, r);
    var sah = {}; muridKelas(store, r.kelas).forEach(function (m) { sah[m.id] = 1; });
    var ada = {}; store.all('PBD').forEach(function (b) { if (b.rph_id === r.id) ada[b.murid_id] = b; });
    var baru = [], n = 0, padam = 0;
    (p.rekod || []).forEach(function (x) {
      if (!sah[x.murid_id]) return;
      var tp = str(x.tp).trim(); if (!/^[1-6]$/.test(tp)) tp = '';
      var ev = clean(x.evidens_url, 700), cat = clean(x.catatan, 300);
      var id = r.id + '|' + x.murid_id;
      if (!tp && !ev && !cat) { if (ada[x.murid_id]) { store.del('PBD', 'id', id); padam++; } return; }
      var o = { id: id, rph_id: r.id, murid_id: x.murid_id, tp: tp, evidens_url: ev, catatan: cat, dikemaskini: ctx.nowIso };
      if (ada[x.murid_id]) store.put('PBD', 'id', o); else baru.push(o);
      n++;
    });
    if (baru.length) store.addMany('PBD', baru);
    return { disimpan: n, dipadam: padam };
  };

  // ---- pengumuman
  A['pengumuman.senarai'] = function (store, ctx, u, p) {
    var semua = p && p.semua && u.peranan === 'admin';
    var list = store.all('Pengumuman').filter(function (a) {
      if (semua) return true;
      if (a.aktif === 'tidak') return false;
      if (a.sasaran === 'Pentadbir') return isReviewer(u);
      if (a.sasaran === 'Guru') return u.peranan === 'guru';
      return true;
    });
    return sortBy(list, function (a) { return a.tarikh; }).reverse();
  };
  A['pengumuman.simpan'] = function (store, ctx, u, p) {
    needAdmin(u);
    var tajuk = clean(p.tajuk, 150), isi = text(p.kandungan, 3000);
    if (!tajuk) throw err('SAH', 'Tajuk diperlukan.');
    var sasaran = ['Semua', 'Guru', 'Pentadbir'].indexOf(p.sasaran) >= 0 ? p.sasaran : 'Semua';
    var a = { id: uid('a'), tajuk: tajuk, kandungan: isi, sasaran: sasaran, tarikh: ctx.nowIso, oleh: u.nama, aktif: 'ya' };
    store.add('Pengumuman', a);
    return a;
  };
  A['pengumuman.padam'] = function (store, ctx, u, p) {
    needAdmin(u); store.del('Pengumuman', 'id', str(p.id)); return { id: p.id };
  };

  // ---- guru relief
  /**
   * Guru Besar (gb), GPK1 / GPK HEM / GPK Kokurikulum (penyelia) dan admin mengurus relief bagi seluruh sekolah, bukan guru seliaan sahaja.
   * Berdasarkan PERANAN 'penyelia' yang diberi admin, bukan medan jawatan: jawatan boleh ditukar oleh guru sendiri di Profil.
   */
  function bolehRelief(u) { return isReviewer(u); }
  function needRelief(u) { if (!bolehRelief(u)) throw err('IZIN', 'Hanya Guru Besar dan GPK (peranan Guru Besar atau Penyelia) boleh mengurus tugas relief.'); }
  A['relief.senarai'] = function (store, ctx, u, p) {
    var dari = isDate(str(p.dari)) ? p.dari : addDays(ctx.today, -7), hingga = isDate(str(p.hingga)) ? p.hingga : addDays(ctx.today, 60);
    var gmap = indexBy(store.all('Guru'), 'emel'), ms = store.all('Minggu'), rmap = {}, mulaSemak = str(getTetapan(store).semak_slot_dari);
    store.all('RPH').forEach(function (r) { if (r.relief_id) rmap[r.relief_id] = r; });
    var list = store.all('Relief').filter(function (r) {
      if (r.tarikh < dari || r.tarikh > hingga) return false;
      return bolehRelief(u) || r.guru_relief === u.emel || r.guru_asal === u.emel;
    });
    return sortBy(list, function (r) { return r.tarikh + r.masa_mula; }).map(function (r) {
      var o = copy(r); o.asal_nama = gmap[r.guru_asal] ? gmap[r.guru_asal].nama : r.guru_asal;
      o.relief_nama = gmap[r.guru_relief] ? gmap[r.guru_relief].nama : r.guru_relief;
      // hanya status RPH relief dipaparkan kepada guru lain, bukan kandungannya
      var x = rmap[r.id], m = mingguTarikh(ms, r.tarikh);
      o.rph_status = x ? x.status : ''; o.rph_id = x && x.guru === u.emel ? x.id : ''; o.minggu_id = m ? m.id : '';
      o.perlu_rph = !x && !!mulaSemak && r.tarikh >= mulaSemak;
      if (!bolehRelief(u)) o.sebab_khas = '';
      return o;
    });
  };
  A['relief.slot'] = function (store, ctx, u, p) {
    needRelief(u);
    if (!isDate(str(p.tarikh))) throw err('SAH', 'Tarikh tidak sah.');
    var wd = weekday(p.tarikh), g = lc(p.guru);
    return sortBy(store.all('Jadual').filter(function (j) { return j.guru === g && +j.hari === wd; }), function (j) { return j.masa_mula; });
  };
  /**
   * Halangan bagi setiap guru pada satu waktu: mengajar kelas sendiri, sudah ada relief, atau dia sendiri tidak hadir.
   * Pulangkan fungsi(emel) -> [sebab].
   */
  function halanganRelief(store, tarikh, mm, mt) {
    var w = { masa_mula: mm, masa_tamat: mt }, wd = weekday(tarikh), gmap = indexBy(store.all('Guru'), 'emel');
    var jadual = store.all('Jadual').filter(function (j) { return +j.hari === wd && bertindih(j, w); });
    var relief = store.all('Relief').filter(function (l) { return l.tarikh === tarikh && bertindih(l, w); });
    function jam(x) { return x.masa_mula + '–' + x.masa_tamat; }
    return function (emel) {
      var out = [];
      relief.forEach(function (l) {
        if (l.guru_relief === emel) out.push('sudah menggantikan ' + (gmap[l.guru_asal] ? gmap[l.guru_asal].nama : l.guru_asal) + ' (' + jam(l) + (l.kelas ? ', ' + l.kelas : '') + ')');
        if (l.guru_asal === emel) out.push('tidak hadir pada waktu itu');
      });
      jadual.forEach(function (j) { if (j.guru === emel) out.push('mengajar ' + [j.subjek, j.kelas].filter(Boolean).join(' ') + ' (' + jam(j) + ')'); });
      return uniq(out);
    };
  }
  // ---- peraturan relief mengikut kategori guru
  var KATEGORI_RELIEF = [
    { v: 'akademik', l: 'Guru Akademik Biasa' }, { v: 'gbk', l: 'Guru Bimbingan & Kaunseling' }, { v: 'ppki', l: 'Guru Pendidikan Khas (PPKI)' },
    { v: 'pemulihan', l: 'Guru Pemulihan Khas' }, { v: 'pra', l: 'Guru Prasekolah' }, { v: 'pentadbir', l: 'Guru Besar & GPK' }, { v: 'gpm', l: 'GPM & Guru Data' }
  ];
  /** Kategori yang ditetapkan admin. Tanpa tetapan: GB/GPK yang juga diberi peranan pentadbir/penyelia, selebihnya akademik (jawatan sahaja boleh ditukar sendiri). */
  function kategoriRelief(g) {
    if (KATEGORI_RELIEF.some(function (k) { return k.v === g.kategori_relief; })) return g.kategori_relief;
    return g.peranan === 'gb' || isReviewer(g) && /^(Guru Besar|GPK)/.test(str(g.jawatan)) ? 'pentadbir' : 'akademik';
  }
  function jenisKelasRelief(kelas, subjek, asal) {
    var k = asal ? kategoriRelief(asal) : '';
    if (/\bpra(sekolah)?\b/i.test(str(kelas)) || k === 'pra') return 'pra';
    if (/\bppki\b|pendidikan khas/i.test(str(kelas) + ' ' + str(subjek)) || k === 'ppki') return 'ppki';
    return 'perdana';
  }
  /** Waktu rehat pada satu hari: { 1: {masa_mula, masa_tamat} | null, 2: ... }. Jumaat guna waktu sendiri jika ditetapkan. */
  function waktuRehat(t, wd) {
    function ambil(k) { var a = normTime(t[k + '_mula']), b = normTime(t[k + '_tamat']); return a && b && toMin(b) > toMin(a) ? { masa_mula: a, masa_tamat: b } : null; }
    return { 1: (wd === 5 && ambil('rehat1j')) || ambil('rehat1'), 2: (wd === 5 && ambil('rehat2j')) || ambil('rehat2') };
  }
  function tahapKelas(kelas) { var n = +tahunDariKelas(kelas); return n >= 1 && n <= 3 ? 1 : n >= 4 && n <= 6 ? 2 : 0; }
  /**
   * Nilai semua guru bagi satu waktu relief. Pulangkan fungsi(guru) -> { tahap, sebab: [...], ... }:
   *   halang = tidak dibenarkan; khas = hanya dengan sebab kelulusan; timbang = boleh selepas membaca amaran; layak = tiada halangan.
   */
  function nilaiRelief(store, w) {
    var t = getTetapan(store);
    function had(k) { var n = Math.round(+t[k]); return n > 0 ? n : +TETAPAN_ASAL[k]; }
    var minit = had('relief_minit'), mmi = had('relief_mmi'), wd = weekday(w.tarikh), isnin = addDays(w.tarikh, 1 - wd), ahad = addDays(isnin, 6), thn = w.tarikh.slice(0, 4);
    var rehatHari = {};
    function rehatPada(h) { return rehatHari[h] || (rehatHari[h] = waktuRehat(t, h)); }
    /** Bahagian slot yang benar-benar mengajar [[mula, tamat]...]: rehat tahap kelas itu sendiri dikeluarkan. */
    function mengajar(x, h) {
      var a = toMin(x.masa_mula), b = toMin(x.masa_tamat), r = rehatPada(h)[tahapKelas(x.kelas)], p, q;
      if (!r) return [[a, b]];
      p = toMin(r.masa_mula); q = toMin(r.masa_tamat);
      if (q <= a || p >= b) return [[a, b]];
      return [[a, p], [q, b]].filter(function (s) { return s[1] > s[0]; });
    }
    function waktu(x) { return Math.max(1, Math.ceil(mengajar(x, weekday(x.tarikh)).reduce(function (n, s) { return n + s[1] - s[0]; }, 0) / minit - 0.01)); }
    function pokok(s) { return lc(s).replace(/\s*\(.*$/, ''); }   // "Pendidikan Islam (Jawi)" = panitia yang sama dengan "Pendidikan Islam"
    var baharu = waktu(w), halangan = halanganRelief(store, w.tarikh, w.masa_mula, w.masa_tamat), J = {}, R = {};
    store.all('Jadual').forEach(function (j) { (J[j.guru] = J[j.guru] || []).push(j); });
    store.all('Relief').forEach(function (l) { (R[l.guru_relief] = R[l.guru_relief] || []).push(l); });
    var jenis = jenisKelasRelief(w.kelas, w.subjek, w.asal), cari = pokok(w.subjek), rehat = rehatPada(wd), rehatKelas = rehat[tahapKelas(w.kelas)];
    function jam(r) { return r.masa_mula + '–' + r.masa_tamat; }
    var kelasRehat = rehatKelas && !mengajar(w, wd).length ? 'kelas ' + str(w.kelas) + ' sedang rehat pada waktu ini (' + jam(rehatKelas) + ')' : '';
    return function (g) {
      var k = kategoriRelief(g), jad = J[g.emel] || [], rel = R[g.emel] || [], tindih = halangan(g.emel), halang = [], khas = [], timbang = [];
      var hari = rel.filter(function (l) { return l.tarikh === w.tarikh; }), minggu = rel.filter(function (l) { return l.tarikh >= isnin && l.tarikh <= ahad; });
      function jum(l) { return l.reduce(function (n, x) { return n + waktu(x); }, 0); }
      var wHari = jum(hari), wMinggu = jum(minggu), kelasHari = jad.filter(function (j) { return +j.hari === wd; });
      if (g.relief_kecuali === 'ya') halang.push('dikecualikan daripada relief buat masa ini');
      if (k === 'gbk') {
        if (wHari + baharu > had('relief_gbk_hari')) halang.push('had guru bimbingan ' + had('relief_gbk_hari') + ' waktu sehari (kini ' + wHari + ', tambah ' + baharu + ')');
        if (wMinggu + baharu > had('relief_gbk_minggu')) halang.push('had guru bimbingan ' + had('relief_gbk_minggu') + ' waktu seminggu (kini ' + wMinggu + ', tambah ' + baharu + ')');
        timbang.push('guru bimbingan, pastikan sesi bimbingan tidak terganggu');
      }
      if (k === 'ppki' && jenis !== 'ppki') khas.push('guru PPKI, hanya untuk kelas PPKI');
      if (k === 'pemulihan') khas.push('guru pemulihan, dikecualikan untuk melindungi slot intervensi');
      if (k === 'pra' && jenis !== 'pra') halang.push('guru prasekolah, hanya untuk kelas prasekolah');
      if (k === 'pentadbir') timbang.push('pentadbir sekolah, pilihan terakhir');
      if (k === 'gpm' && wHari + baharu > had('relief_gpm_hari')) timbang.push('melebihi had GPM / guru data ' + had('relief_gpm_hari') + ' waktu sehari');
      // waktu berturut-turut: kelas sendiri dan relief yang bersambung tanpa rehat dengan waktu baharu ini
      var lagi = [], turut = 0, sibuk;
      kelasHari.concat(hari).forEach(function (x) { lagi = lagi.concat(mengajar(x, wd)); });
      mengajar(w, wd).forEach(function (s) {
        var a = s[0], b = s[1], ubah = true;
        while (ubah) {
          ubah = false;
          lagi.forEach(function (x) { if (x[0] <= b && x[1] >= a && (x[0] < a || x[1] > b)) { a = Math.min(a, x[0]); b = Math.max(b, x[1]); ubah = true; } });
        }
        turut = Math.max(turut, Math.ceil((b - a) / minit - 0.01));
      });
      if (turut > mmi) timbang.push('menjadi ' + turut + ' waktu berturut-turut (had ' + mmi + ')');
      if (kelasRehat) timbang.push(kelasRehat);
      // rehat Tahap 1 dan Tahap 2 berbeza: guru perlu sekurang-kurangnya satu daripadanya kosong
      sibuk = lagi.concat(mengajar(w, wd));
      var pilihan = uniq([rehat[1], rehat[2]].filter(Boolean).map(jam)).map(function (x) { return { masa_mula: x.slice(0, 5), masa_tamat: x.slice(6) }; });
      function kena(r, l) { return l.some(function (s) { return s[0] < toMin(r.masa_tamat) && s[1] > toMin(r.masa_mula); }); }
      if (pilihan.some(function (r) { return kena(r, mengajar(w, wd)); }) && pilihan.every(function (r) { return kena(r, sibuk); })) timbang.push('tiada waktu rehat pada hari itu (' + pilihan.map(jam).join(' atau ') + ')');
      var subj = jad.map(function (j) { return pokok(j.subjek); }).concat(str(g.subjek_diajar).split(/[,;\n]/).map(pokok));
      return {
        kategori: k, tahap: halang.length ? 'halang' : khas.length ? 'khas' : tindih.length || timbang.length ? 'timbang' : 'layak',
        halang: halang, khas: khas, amaran: tindih.concat(timbang), lapang: !tindih.length, ada_jadual: !!jad.length, waktu_hari: kelasHari.length,
        subjek_sama: !!cari && subj.indexOf(cari) >= 0, pakar: jenis !== 'perdana' && k === jenis, jenis_kelas: jenis,
        relief_minggu: minggu.length, beban_hari: wHari, beban_minggu: wMinggu, beban_tahun: jum(rel.filter(function (l) { return l.tarikh.slice(0, 4) === thn; }))
      };
    };
  }
  var TURUTAN_TAHAP = { layak: 0, timbang: 1, khas: 2, halang: 3 };
  /**
   * Guru yang boleh menggantikan pada waktu itu, disusun: tahap kelayakan, lapang, pentadbir di hujung, guru khusus bagi kelas prasekolah/PPKI,
   * kemudian beban relief minggu itu. Guru panitia yang sama diberi kelebihan 2 waktu supaya agihan masih seimbang.
   */
  A['relief.cadang'] = function (store, ctx, u, p) {
    needRelief(u);
    var tarikh = str(p.tarikh), mm = normTime(p.masa_mula), mt = normTime(p.masa_tamat), asal = lc(p.guru_asal);
    if (!isDate(tarikh) || !mm || !mt || toMin(mt) <= toMin(mm)) throw err('SAH', 'Isi tarikh dan masa dahulu.');
    var semua = store.all('Guru'), nilai = nilaiRelief(store, { tarikh: tarikh, masa_mula: mm, masa_tamat: mt, kelas: p.kelas, subjek: p.subjek, asal: findBy(semua, 'emel', asal) });
    function mata(g) { return g.beban_minggu - (g.subjek_sama ? 2 : 0); }
    return semua.filter(function (g) { return g.aktif !== 'tidak' && g.emel !== asal && !akaunSistem(g); }).map(function (g) {
      var o = nilai(g); o.emel = g.emel; o.nama = g.nama; o.sebab = o.halang.concat(o.khas, o.amaran).join('; ');
      delete o.halang; delete o.khas; delete o.amaran;
      return o;
    }).sort(function (a, b) {
      return (TURUTAN_TAHAP[a.tahap] - TURUTAN_TAHAP[b.tahap]) || (b.lapang - a.lapang) || ((a.kategori === 'pentadbir') - (b.kategori === 'pentadbir')) || (b.pakar - a.pakar) ||
        (b.ada_jadual - a.ada_jadual) || (mata(a) - mata(b)) || (a.beban_tahun - b.beban_tahun) || (a.waktu_hari - b.waktu_hari) || (lc(a.nama) < lc(b.nama) ? -1 : 1);
    });
  };
  A['relief.simpan'] = function (store, ctx, u, p) {
    needRelief(u);
    var tarikh = str(p.tarikh), asal = lc(p.guru_asal), ganti = lc(p.guru_relief);
    if (!isDate(tarikh)) throw err('SAH', 'Tarikh tidak sah.');
    var gmap = indexBy(store.all('Guru'), 'emel');
    if (!gmap[asal] || !gmap[ganti]) throw err('SAH', 'Pilih guru tidak hadir dan guru relief.');
    if (asal === ganti) throw err('SAH', 'Guru relief mesti berbeza daripada guru yang tidak hadir.');
    var mm = normTime(p.masa_mula), mt = normTime(p.masa_tamat);
    if (!mm || !mt || toMin(mt) <= toMin(mm)) throw err('SAH', 'Masa mula/tamat tidak sah.');
    if (!text(p.subjek) || !text(p.kelas)) throw err('SAH', 'Isi subjek dan kelas supaya guru relief boleh membuat RPH relief.');
    if (gmap[ganti].aktif === 'tidak') throw err('SAH', gmap[ganti].nama + ' tidak lagi aktif.');
    if (akaunSistem(gmap[ganti]) || akaunSistem(gmap[asal])) throw err('SAH', 'Akaun Pentadbir Sistem bukan guru.');
    var n = nilaiRelief(store, { tarikh: tarikh, masa_mula: mm, masa_tamat: mt, kelas: p.kelas, subjek: p.subjek, asal: gmap[asal] })(gmap[ganti]), sebabKhas = clean(p.sebab_khas, 200);
    if (n.halang.length) throw err('HALANG', gmap[ganti].nama + ' tidak boleh diberi relief ini: ' + n.halang.join('; ') + '.');
    // kategori yang dikecualikan: hanya dengan sebab kelulusan yang direkodkan
    if (n.khas.length && sebabKhas.length < 5) throw err('KHAS', gmap[ganti].nama + ': ' + n.khas.concat(n.amaran).join('; ') + '.');
    if (!n.khas.length) sebabKhas = '';
    if (!p.tetap) {   // boleh diteruskan selepas membaca amaran
      var amaran = n.amaran.length ? [gmap[ganti].nama + ': ' + n.amaran.join('; ')] : [];
      store.all('Relief').forEach(function (l) {
        if (l.tarikh === tarikh && l.guru_asal === asal && l.guru_relief !== ganti && bertindih(l, { masa_mula: mm, masa_tamat: mt })) amaran.push('Waktu ini sudah diberi kepada ' + (gmap[l.guru_relief] ? gmap[l.guru_relief].nama : l.guru_relief));
      });
      if (amaran.length) throw err('TINDIH', amaran.join('. ') + '.');
    }
    var r = { id: uid('l'), tarikh: tarikh, guru_asal: asal, guru_relief: ganti, masa_mula: mm, masa_tamat: mt,
      subjek: clean(p.subjek, 120), kelas: clean(p.kelas, 60), catatan: clean(p.catatan, 300), dicipta: ctx.nowIso, sebab_khas: sebabKhas };
    store.add('Relief', r);
    return r;
  };
  A['relief.padam'] = function (store, ctx, u, p) {
    needRelief(u); store.del('Relief', 'id', str(p.id)); return { id: p.id };
  };

  // ---- pengurusan guru (admin)
  A['guru.senarai'] = function (store, ctx, u) {
    needAdmin(u);
    return sortBy(store.all('Guru'), function (g) { return lc(g.nama); }).map(fullGuru);
  };
  A['guru.kemaskini'] = function (store, ctx, u, p) {
    needAdmin(u);
    var all = store.all('Guru'), g = findBy(all, 'emel', lc(p.emel));
    if (!g) throw err('TIADA', 'Guru tidak ditemui.');
    if (p.peranan !== undefined) {
      if (PERANAN.indexOf(p.peranan) < 0) throw err('SAH', 'Peranan tidak sah.');
      if (g.peranan === 'admin' && p.peranan !== 'admin' && all.filter(function (x) { return x.peranan === 'admin' && x.aktif !== 'tidak'; }).length <= 1) {
        throw err('SAH', 'Mesti ada sekurang-kurangnya seorang admin.');
      }
      if (p.peranan !== 'admin' && (ctx.adminEmails || []).map(lc).indexOf(g.emel) >= 0) throw err('SAH', 'Emel ini ada dalam ADMIN_EMAILS (Code.gs), jadi ia sentiasa admin. Buang emel itu di sana dahulu, atau daftarkan emel lain.');
      if (p.peranan !== g.peranan) {
        var asalSistem = akaunSistem(g);
        g.peranan = p.peranan;
        if (asalSistem) { g.nama = g.emel.split('@')[0].toUpperCase(); g.jawatan = 'Guru Biasa'; }   // nama sebenar diisi semula pada log masuk
        if (g.peranan === 'gb') g.jawatan = 'Guru Besar'; else if (g.jawatan === 'Guru Besar') g.jawatan = 'Guru Biasa';
        if (g.peranan === 'admin' && belumDiguna(store, g)) jadiSistem(store, g);
      }
      if (!bolehSahkan(g)) all.forEach(function (x) { if (x.penyelia === g.emel) { x.penyelia = ''; store.put('Guru', 'emel', x); } });
    }
    if (p.penyelia !== undefined) {
      var py = lc(p.penyelia), pg = py ? findBy(all, 'emel', py) : null;
      if (py && (!pg || !bolehSahkan(pg))) throw err('SAH', 'Penyelia mesti berperanan Guru Besar atau Penyelia.');
      if (py === g.emel) throw err('SAH', 'Guru tidak boleh menjadi penyelia kepada diri sendiri.');
      if (pg && pg.penyelia === g.emel) throw err('SAH', pg.nama + ' sudah diselia oleh ' + g.nama + '. Dua penyelia tidak boleh saling menyelia.');
      g.penyelia = py;
    }
    if (p.aktif !== undefined) {
      var sekat = p.aktif === 'tidak' || p.aktif === false;
      if (sekat && g.emel === u.emel) throw err('SAH', 'Anda tidak boleh menyekat akaun sendiri.');
      g.aktif = sekat ? 'tidak' : 'ya';
    }
    if (p.nama !== undefined && clean(p.nama, 120) && !akaunSistem(g)) g.nama = clean(p.nama, 120);
    if (p.kategori_relief !== undefined) {
      if (p.kategori_relief && !KATEGORI_RELIEF.some(function (k) { return k.v === p.kategori_relief; })) throw err('SAH', 'Kategori relief tidak sah.');
      g.kategori_relief = str(p.kategori_relief);
    }
    if (p.relief_kecuali !== undefined) g.relief_kecuali = p.relief_kecuali === 'ya' || p.relief_kecuali === true ? 'ya' : '';
    store.put('Guru', 'emel', g);
    return fullGuru(g);
  };
  /**
   * Tetapkan SENARAI GURU di bawah seorang penyelia sekali gus (admin sahaja).
   * p = { penyelia: emel, emels: [emel guru yang kini di bawah penyelia ini] }.
   * Guru dalam senarai ditetapkan kepada penyelia ini; guru yang sebelum ini di bawahnya tetapi tiada dalam senarai dilepaskan (tanpa penyelia).
   */
  A['guru.tetapSeliaan'] = function (store, ctx, u, p) {
    needAdmin(u);
    var all = store.all('Guru'), py = findBy(all, 'emel', lc(p.penyelia));
    if (!py || py.aktif === 'tidak' || !bolehSahkan(py)) throw err('SAH', 'Penyelia mesti Guru Besar atau Penyelia yang aktif.');
    var pilih = {}; (p.emels || []).slice(0, 500).forEach(function (e) { pilih[lc(e)] = 1; });
    var ditetapkan = 0, dilepas = 0, dilangkau = [];
    all.forEach(function (g) {
      if (g.emel === py.emel || g.aktif === 'tidak' || akaunSistem(g)) return; // guru berpindah: penyelianya kekal supaya rekodnya tidak hilang daripada paparan
      var dalam = !!pilih[g.emel];
      if (dalam && g.penyelia !== py.emel) {
        if (py.penyelia === g.emel) { dilangkau.push(g.nama); return; } // elak penyeliaan bulatan
        g.penyelia = py.emel; store.put('Guru', 'emel', g); ditetapkan++;
      } else if (!dalam && g.penyelia === py.emel) {
        g.penyelia = ''; store.put('Guru', 'emel', g); dilepas++;
      }
    });
    return { penyelia: py.emel, ditetapkan: ditetapkan, dilepas: dilepas, dilangkau: dilangkau, bilangan: all.filter(function (g) { return g.penyelia === py.emel && g.aktif !== 'tidak'; }).length };
  };
  A['guru.tambah'] = function (store, ctx, u, p) {
    needAdmin(u);
    var emel = lc(p.emel), nama = clean(p.nama, 120);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emel)) throw err('SAH', 'Emel tidak sah.');
    if (findBy(store.all('Guru'), 'emel', emel)) throw err('SAH', 'Guru dengan emel ini sudah wujud.');
    var g = { emel: emel, nama: nama || emel.split('@')[0].toUpperCase(), telefon: '', jawatan: 'Guru Biasa', peranan: 'guru', penyelia: '',
      subjek_diajar: '', kelas_diajar: '', gambar_url: '', aktif: 'ya', dicipta: ctx.nowIso };
    store.add('Guru', g);
    return fullGuru(g);
  };

  // ---- tetapan sekolah
  A['tetapan.simpan'] = function (store, ctx, u, p) {
    needAdmin(u);
    if (p.nama_sekolah !== undefined) setTetapan(store, 'nama_sekolah', clean(p.nama_sekolah, 120) || TETAPAN_ASAL.nama_sekolah);
    if (p.moto !== undefined) setTetapan(store, 'moto', clean(p.moto, 160));
    if (p.auto_drive !== undefined) setTetapan(store, 'auto_drive', p.auto_drive === 'tidak' ? 'tidak' : 'ya');
    if (p.akhir_hari !== undefined) setTetapan(store, 'akhir_hari', /^-?[1-7]$/.test(str(p.akhir_hari)) ? str(p.akhir_hari) : '');
    if (p.akhir_jam !== undefined) setTetapan(store, 'akhir_jam', normTime(p.akhir_jam) || TETAPAN_ASAL.akhir_jam);
    [['relief_minit', 10, 120], ['relief_mmi', 1, 20], ['relief_gbk_hari', 1, 20], ['relief_gbk_minggu', 1, 60], ['relief_gpm_hari', 1, 20]].forEach(function (x) {
      if (p[x[0]] === undefined) return;
      var n = +p[x[0]];
      if (!(n >= x[1] && n <= x[2]) || n !== Math.round(n)) throw err('SAH', 'Had relief mesti nombor bulat antara ' + x[1] + ' dan ' + x[2] + '.');
      setTetapan(store, x[0], String(n));
    });
    [['rehat1', 'Tahap 1'], ['rehat2', 'Tahap 2'], ['rehat1j', 'Tahap 1 (Jumaat)'], ['rehat2j', 'Tahap 2 (Jumaat)']].forEach(function (x) {
      if (p[x[0] + '_mula'] === undefined && p[x[0] + '_tamat'] === undefined) return;
      var a = normTime(p[x[0] + '_mula']), b = normTime(p[x[0] + '_tamat']);
      if (!a !== !b || (a && toMin(b) <= toMin(a))) throw err('SAH', 'Waktu rehat ' + x[1] + ': isi masa mula dan masa tamat yang betul, atau kosongkan kedua-duanya.');
      setTetapan(store, x[0] + '_mula', a || ''); setTetapan(store, x[0] + '_tamat', b || '');
    });
    if (p.senarai_subjek !== undefined) {
      var s = text(p.senarai_subjek, 4000).split('\n').map(function (x) { return clean(x, 120); }).filter(Boolean);
      setTetapan(store, 'senarai_subjek', uniq(s).join('\n'));
    }
    return getTetapan(store);
  };
  A['sistem.adminCek'] = function (store, ctx, u) { needAdmin(u); return { ok: true }; };
  A['sistem.kiraan'] = function (store, ctx, u) {
    needAdmin(u);
    var o = {}; Object.keys(SCHEMA).forEach(function (t) { o[t] = store.all(t).length; });
    return o;
  };

  // ---- dashboard
  function kiraStatus(list) {
    var o = { jumlah: list.length, draf: 0, menunggu: 0, disahkan: 0, betul: 0 };
    list.forEach(function (r) {
      if (r.status === S.DRAF) o.draf++; else if (r.status === S.HANTAR) o.menunggu++;
      else if (r.status === S.SAH) o.disahkan++; else if (r.status === S.BETUL) o.betul++;
    });
    return o;
  }
  /**
   * Status pengesahan setiap penyelia (GPK1 / GPK HEM / GPK Kokurikulum dll.) bagi satu minggu.
   * GB/admin melihat semua penyelia + baris "Tanpa penyelia"; penyelia hanya melihat baris sendiri.
   * status: belum_sahkan (masih ada RPH Dihantar menunggu) | selesai | tiada_hantaran (belum ada RPH dihantar oleh guru bawahan).
   */
  function statusPenyelia(store, mid, u) {
    if (!mid) return [];
    var rph = store.all('RPH').filter(function (r) { return r.minggu_id === mid; }), adaRph = {};
    rph.forEach(function (r) { adaRph[r.guru] = 1; });
    var gs = store.all('Guru').filter(function (g) { return (g.aktif !== 'tidak' || adaRph[g.emel]) && !akaunSistem(g); }); // guru berpindah kekal bagi minggu yang ada RPHnya
    var rev = gs.filter(function (g) { return bolehSahkan(g) && g.aktif !== 'tidak'; }), revMap = indexBy(rev, 'emel');
    var K = pemeriksa(store), peta = K.peta, mg = findBy(store.all('Minggu'), 'id', mid);
    function baris(emel, nama, jawatan, bawah, tanpa) {
      var em = bawah.map(function (g) { return g.emel; });
      var mine = rph.filter(function (r) { return em.indexOf(r.guru) >= 0; }), per = {}, tertua = '';
      mine.forEach(function (r) {
        (per[r.guru] = per[r.guru] || []).push(r);
        if (r.status === S.HANTAR) { var d = str(r.dikemaskini).slice(0, 10); if (d && (!tertua || d < tertua)) tertua = d; }
      });
      var k = kiraStatus(mine);
      var menunggu = bawah.map(function (g) { return { nama: g.nama, n: (per[g.emel] || []).filter(function (r) { return r.status === S.HANTAR; }).length }; })
        .filter(function (x) { return x.n > 0; });
      var kini = bawah.filter(function (g) { return g.aktif !== 'tidak'; });
      var belum = mg ? kini.filter(function (g) { var x = per[g.emel] || []; return !K.dihantar(g.emel, mg, x) && wajibHantar(store, g.emel, mg, x, peta); }).map(function (g) { return g.nama; }) : [];
      return {
        emel: emel, nama: nama, jawatan: jawatan, tanpa_penyelia: !!tanpa, bilangan_guru: kini.length,
        menunggu: k.menunggu, disahkan: k.disahkan, betul: k.betul, draf: k.draf, jumlah: k.jumlah, tertua: tertua,
        status: k.menunggu > 0 ? 'belum_sahkan' : (k.jumlah - k.draf > 0 ? 'selesai' : 'tiada_hantaran'),
        senarai_menunggu: menunggu.slice(0, 30), guru_belum_hantar: belum.length, guru_belum_hantar_nama: belum.slice(0, 40)
      };
    }
    var rows = [];
    rev.forEach(function (r) {
      var bawah = gs.filter(function (g) { return g.penyelia === r.emel && g.emel !== r.emel; });
      if (bawah.length) rows.push(baris(r.emel, r.nama, r.jawatan, bawah, false));
    });
    if (lihatSemua(u)) {
      // Pentadbir peringkat atas tidak diselia: dimasukkan hanya jika ada RPH sendiri yang menunggu disahkan
      var tanpa = gs.filter(function (g) {
        if (g.penyelia && revMap[g.penyelia]) return false;
        return !(lihatSemua(g) && bolehSahkan(g)) || rph.some(function (r) { return r.guru === g.emel && r.status === S.HANTAR; });
      });
      if (tanpa.length) rows.push(baris('', 'Tanpa penyelia (disemak Guru Besar)', '', tanpa, true));
    } else {
      rows = rows.filter(function (x) { return x.emel === u.emel; });
    }
    var urut = { belum_sahkan: 0, tiada_hantaran: 1, selesai: 2 };
    return rows.sort(function (a, b) { return (urut[a.status] - urut[b.status]) || (a.tanpa_penyelia - b.tanpa_penyelia) || (lc(a.nama) < lc(b.nama) ? -1 : 1); });
  }

  A['dashboard'] = function (store, ctx, u) {
    var ms = sortedMinggu(store), m = currentMinggu(ms, ctx.today);
    var gurus = store.all('Guru').filter(function (g) { return g.aktif !== 'tidak'; });
    var rphs = store.all('RPH');
    var out = { hari_ini: ctx.today, minggu: m, skop: lihatSemua(u) ? 'sekolah' : u.peranan === 'penyelia' ? 'selia' : 'peribadi' };
    var emels = scopeEmails(store, u);
    var mingguRph = m ? rphs.filter(function (r) { return r.minggu_id === m.id; }) : [];
    var emelsLama = scopeEmails(store, u, true); // termasuk guru berpindah yang masih ada RPH
    var skopRph = mingguRph.filter(function (r) { return emelsLama.indexOf(r.guru) >= 0; });
    out.prestasi = kiraStatus(skopRph);
    // guru dikira "telah menghantar" hanya apabila seluruh RPH minggu itu dihantar (tiada draf)
    var perGuru = {}; skopRph.forEach(function (r) { (perGuru[r.guru] = perGuru[r.guru] || []).push(r); });
    // guru yang semua hari mengajarnya cuti tidak dikira dalam jumlah
    var K = pemeriksa(store), petaCuti = K.peta, wajib = emels.filter(function (e) { return wajibHantar(store, e, m, perGuru[e] || [], petaCuti); }), perlu = wajib.length;
    out.minggu_cuti = m ? mingguCuti(petaCuti, m) : false;
    out.cuti_hari_ini = petaCuti[ctx.today] || '';
    out.prestasi.guru_jumlah = perlu;
    out.prestasi.guru_hantar = m ? wajib.filter(function (e) { return K.dihantar(e, m, perGuru[e] || []); }).length : 0;
    out.prestasi.peratus = perlu ? Math.round(out.prestasi.guru_hantar / perlu * 100) : 0;
    out.hari = [];
    if (m) {
      var n = Math.min(7, dn(m.tamat) - dn(m.mula) + 1);
      for (var i = 0; i < n; i++) {
        var t = addDays(m.mula, i), harian = skopRph.filter(function (r) { return r.tarikh === t; });
        var k = kiraStatus(harian); k.tarikh = t; k.hari = weekday(t); k.cuti = petaCuti[t] || ''; out.hari.push(k);
      }
    }
    out.saya = kiraStatus(mingguRph.filter(function (r) { return r.guru === u.emel; }));
    var wd = weekday(ctx.today);
    var rphHari = rphs.filter(function (r) { return r.guru === u.emel && r.tarikh === ctx.today; });
    var jadual = sortBy(store.all('Jadual').filter(function (j) { return j.guru === u.emel && +j.hari === wd; }), function (j) { return j.masa_mula; });
    out.jadual_hari_ini = jadual.map(function (j) {
      var rp = rphHari.filter(function (r) { return r.masa_mula === j.masa_mula && nk(r.kelas) === nk(j.kelas); })[0];
      return { jenis: 'jadual', masa_mula: j.masa_mula, masa_tamat: j.masa_tamat, subjek: j.subjek, kelas: j.kelas, catatan: j.catatan,
        rph_id: rp ? rp.id : '', rph_status: rp ? rp.status : '' };
    });
    if (out.cuti_hari_ini) out.jadual_hari_ini = out.jadual_hari_ini.filter(function (x) { return x.rph_id; }); // hari cuti: slot tanpa RPH tidak dipaparkan
    var gmap = indexBy(gurus, 'emel');
    var relief = store.all('Relief').filter(function (r) { return r.tarikh === ctx.today && r.guru_relief === u.emel; });
    relief.forEach(function (r) {
      var rr = rphs.filter(function (x) { return x.relief_id === r.id; })[0];
      out.jadual_hari_ini.push({ jenis: 'relief', masa_mula: r.masa_mula, masa_tamat: r.masa_tamat, subjek: r.subjek, kelas: r.kelas,
        catatan: 'Relief ganti ' + (gmap[r.guru_asal] ? gmap[r.guru_asal].nama : r.guru_asal) + (r.catatan ? ' · ' + r.catatan : ''), relief_id: r.id, asal_nama: gmap[r.guru_asal] ? gmap[r.guru_asal].nama : r.guru_asal, rph_id: rr ? rr.id : '', rph_status: rr ? rr.status : '' });
    });
    out.jadual_hari_ini = sortBy(out.jadual_hari_ini, function (x) { return x.masa_mula; });
    out.relief_hari_ini = relief.length;
    out.hujung_minggu = wd > 5;
    out.pengumuman = A['pengumuman.senarai'](store, ctx, u, {}).slice(0, 5);
    out.tertunggak = tertunggakMinggu(store, u);
    out.dikembalikan = dikembalikan(store, u);
    var rb = refleksiBelum(store, ctx, u);
    out.refleksi_belum = rb.slice(0, 30); out.bil_refleksi = rb.length;
    out.relief_belum = reliefBelum(store, function (e) { return e === u.emel; });
    if (m) {
      var milik = rphMinggu(rphs, u.emel, m.id);
      out.tarikh_akhir = tarikhAkhir(getTetapan(store), m);
      out.lepas_akhir = sudahLewat(store, ctx, m);
      // tiada Jadual Waktu dan tiada RPH (cth pentadbir yang tidak mengajar): tiada apa-apa untuk dihantar
      out.perlu_hantar = (K.adaJadual(u.emel) || tanpaRelief(milik).length > 0) && wajibHantar(store, u.emel, m, milik, petaCuti) && !K.dihantar(u.emel, m, milik);
    }
    // tanpa GB, RPH guru yang tiada penyelia (termasuk GPK) tidak dapat disahkan oleh sesiapa
    if (u.peranan === 'admin') out.tiada_gb = !gurus.some(function (g) { return lihatSemua(g) && bolehSahkan(g); });
    if (bolehSahkan(u)) out.menunggu_semak = rphs.filter(function (r) { return r.status === S.HANTAR && (r.guru !== u.emel || sahSendiri(u)) && emelsLama.indexOf(r.guru) >= 0; }).length;
    if (isReviewer(u) && m) {
      out.penyelia_status = statusPenyelia(store, m.id, u).map(function (x) {
        return { emel: x.emel, nama: x.nama, jawatan: x.jawatan, tanpa_penyelia: x.tanpa_penyelia, bilangan_guru: x.bilangan_guru, menunggu: x.menunggu, disahkan: x.disahkan, betul: x.betul, jumlah: x.jumlah, tertua: x.tertua, status: x.status, guru_belum_hantar: x.guru_belum_hantar };
      });
    }
    return out;
  };

  // ---- laporan & analitik
  function adaPenyelia(gmap, x) { var y = x.penyelia && gmap[x.penyelia]; return !!y && bolehSahkan(y) && y.aktif !== 'tidak'; }
  A['laporan'] = function (store, ctx, u, p) {
    needReviewer(u);
    var emels = scopeEmails(store, u, true), gurus = store.all('Guru'), gmap = indexBy(gurus, 'emel');
    var ms = sortedMinggu(store), mmap = indexBy(ms, 'id');
    var skopGuru = emels.map(function (e) { return gmap[e]; }).filter(Boolean).map(function (x) { return { emel: x.emel, nama: x.nama, penyelia: x.penyelia, aktif: x.aktif }; });
    // Hanya GB/admin: tapis mengikut penyelia (emel penyelia, atau '-' = guru tanpa penyelia)
    var py = lc(p.penyelia);
    if (py && lihatSemua(u)) {
      emels = emels.filter(function (e) {
        var x = gmap[e]; if (!x) return false;
        return py === '-' ? !adaPenyelia(gmap, x) : x.penyelia === py && x.emel !== py;
      });
    }
    var mid = str(p.minggu_id), g = p.guru ? lc(p.guru) : '', sub = lc(p.subjek), st = str(p.status);
    var dari = isDate(str(p.dari)) ? p.dari : '', hingga = isDate(str(p.hingga)) ? p.hingga : '';
    var semua = store.all('RPH').filter(function (r) { return emels.indexOf(r.guru) >= 0; });
    var list = semua.filter(function (r) {
      return (!mid || r.minggu_id === mid) && (!g || r.guru === g) && (!sub || lc(r.subjek).indexOf(sub) >= 0) &&
        (!st || (st === 'Lewat' ? r.lewat === 'ya' : r.status === st)) && (!dari || r.tarikh >= dari) && (!hingga || r.tarikh <= hingga);
    });
    var k = kiraStatus(list), gt = {}; list.forEach(function (r) { gt[r.guru] = 1; });
    var kpi = { guru_terlibat: Object.keys(gt).length, rph_dihantar: k.jumlah - k.draf, menunggu: k.menunggu, disahkan: k.disahkan, betul: k.betul, draf: k.draf, jumlah: k.jumlah, lewat: list.filter(function (r) { return r.lewat === 'ya'; }).length };
    var siri = ms.filter(function (m) { return !mid || m.id === mid; }).map(function (m) {
      var x = kiraStatus(list.filter(function (r) { return r.minggu_id === m.id; }));
      return { minggu_id: m.id, no: m.no, mula: m.mula, draf: x.draf, menunggu: x.menunggu, disahkan: x.disahkan, betul: x.betul, jumlah: x.jumlah };
    }).filter(function (x) { return x.jumlah > 0 || mid; });
    var rujuk = mid || (currentMinggu(ms, ctx.today) || {}).id || '';
    var belum = [], K = pemeriksa(store), petaCuti = K.peta, tanpaRph = [], tanpaJadual = [], lewat = [], lepasAkhir = rujuk ? sudahLewat(store, ctx, mmap[rujuk]) : false;
    if (rujuk) {
      emels.forEach(function (e) { var w = K.waktuTanpaRph(e, mmap[rujuk]); if (gmap[e] && w.length && (!g || e === g)) tanpaRph.push({ nama: gmap[e].nama, waktu: w }); });
      gurus.filter(function (x) { return x.aktif !== 'tidak' && emels.indexOf(x.emel) >= 0; }).forEach(function (x) {
        var mine = semua.filter(function (r) { return r.guru === x.emel && r.minggu_id === rujuk; });
        if (mine.length && !K.adaJadual(x.emel)) tanpaJadual.push(x.nama);
        if (K.dihantar(x.emel, mmap[rujuk], mine) && mingguLewat(K.rekod(x.emel, mmap[rujuk]), mine)) lewat.push({ nama: x.nama, masa: masaHantar(K.rekod(x.emel, mmap[rujuk]), mine) });
        if (!K.dihantar(x.emel, mmap[rujuk], mine) && wajibHantar(store, x.emel, mmap[rujuk], mine, petaCuti)) {
          var draf = mine.filter(function (r) { return r.status === S.DRAF; }).length;
          var pn = x.penyelia && gmap[x.penyelia] ? gmap[x.penyelia].nama : '';
          belum.push({ emel: x.emel, nama: x.nama, telefon: x.telefon, jawatan: x.jawatan, penyelia_nama: pn, bilangan_draf: draf, bilangan_jumlah: mine.length, bilangan_dihantar: mine.length - draf, bilangan_kosong: K.kosong(x.emel, mmap[rujuk], mine).length });
        }
      });
    }
    var gm = indexBy(gurus, 'emel'), mr = mmap[rujuk], rlf = {};
    if (mr) reliefBelum(store, function (e) { return emels.indexOf(e) >= 0 && gmap[e] && gmap[e].aktif !== 'tidak' && (!g || e === g); }).forEach(function (l) {
      if (l.tarikh >= mr.mula && l.tarikh <= mr.tamat && lepasAjar(l, ctx)) (rlf[l.guru] = rlf[l.guru] || []).push(l);
    });
    var senarai = sortBy(list, function (r) { return r.tarikh + r.masa_mula; }).reverse().slice(0, 500).map(function (r) { return dekor(r, gm, mmap); });
    return { kpi: kpi, siri: siri, belum_hantar: belum, minggu_rujukan: rujuk, minggu_rujukan_no: rujuk && mmap[rujuk] ? mmap[rujuk].no : '', senarai: senarai, jumlah_senarai: list.length,
      tanpa_rph: tanpaRph, tanpa_jadual: tanpaJadual, hantar_lewat: lewat, tarikh_akhir: tarikhAkhir(getTetapan(store), mr), lepas_akhir: lepasAkhir,
      relief_belum: Object.keys(rlf).map(function (e) { return { nama: gmap[e].nama, tugas: rlf[e] }; }), penyelia_status: statusPenyelia(store, rujuk, u), guru_skop: skopGuru };
  };

  /**
   * Kerja selepas mengajar bagi satu minggu: bilangan refleksi yang diisi dan bilangan RPH yang PBDnya lengkap, bagi setiap guru.
   * BILANGAN sahaja: tiada nama murid, TP, catatan atau gambar. Rekod PBD kekal untuk guru yang mengisinya.
   */
  A['laporan.ajar'] = function (store, ctx, u, p) {
    needReviewer(u);
    var m = findBy(store.all('Minggu'), 'id', str(p.minggu_id)) || currentMinggu(sortedMinggu(store), ctx.today); if (!m) return { minggu_no: '', guru: [] };
    var emels = scopeEmails(store, u), gmap = indexBy(store.all('Guru'), 'emel'), py = lc(p.penyelia), g = lc(p.guru), per = {}, ids = {}, nilai = {}, kelas = {};
    var list = store.all('RPH').filter(function (r) {
      var x = gmap[r.guru];
      return r.minggu_id === m.id && r.status !== S.DRAF && lepasAjar(r, ctx) && emels.indexOf(r.guru) >= 0 && (!g || r.guru === g) && (!py || !lihatSemua(u) || (py === '-' ? !adaPenyelia(gmap, x) : x.penyelia === py));
    });
    list.forEach(function (r) { ids[r.id] = 1; });
    store.all('PBD').forEach(function (b) { if (ids[b.rph_id] && /^[1-6]$/.test(b.tp)) (nilai[b.rph_id] = nilai[b.rph_id] || {})[b.murid_id] = 1; });
    list.forEach(function (r) {
      var o = per[r.guru] = per[r.guru] || { nama: gmap[r.guru].nama, rph: 0, refleksi: 0, pbd_perlu: 0, pbd_siap: 0 }, k = nk(r.kelas);
      o.rph++; if (str(r.refleksi).trim()) o.refleksi++;
      if (r.relief_id || tiadaPbd(r.subjek) || ditangguh(r)) return;
      kelas[k] = kelas[k] || muridKelas(store, r.kelas);
      var ahli = padanKumpulan(kelas[k], r.subjek), n = nilai[r.id] || {};
      if (!ahli.length) return;
      o.pbd_perlu++; if (ahli.every(function (x) { return n[x.id]; })) o.pbd_siap++;
    });
    return { minggu_no: m.no, guru: sortBy(Object.keys(per).map(function (e) { return per[e]; }), function (x) { return lc(x.nama); }) };
  };

  // ------------------------------------------------------------------ pintu masuk
  function handle(store, ctx, action, payload) {
    var fn = A[action];
    if (!fn) throw err('TIADA_AKSI', 'Aksi tidak dikenali: ' + action);
    var u = ensureUser(store, ctx, isWrite(action));
    if (u.aktif === 'tidak') throw err('DISEKAT', 'Akaun anda telah disekat. Sila hubungi pentadbir.');
    if (akaunSistem(u) && KERJA_GURU[action]) throw err('IZIN', 'Akaun ini hanya mengurus sistem. Untuk mengajar, tukar Kegunaan akaun dalam Profil atau gunakan akaun guru.');
    return fn(store, ctx, u, payload || {});
  }
  var KERJA_GURU = { 'rph.simpan': 1, 'rph.salin': 1, 'rph.jana': 1, 'rph.hantar': 1, 'rph.hantarMinggu': 1, 'pbd.simpan': 1 };
  function isWrite(action) { return !BACA[action]; }

  return {
    VERSI: VERSI, SCHEMA: SCHEMA, S: S, JAWATAN: JAWATAN, KATEGORI_RELIEF: KATEGORI_RELIEF, NAMA_SISTEM: NAMA_SISTEM, HARI: HARI, TETAPAN_ASAL: TETAPAN_ASAL,
    handle: handle, isWrite: isWrite, actions: Object.keys(A),
    util: { addDays: addDays, weekday: weekday, normTime: normTime, parseHari: parseHari, tahunDariKelas: tahunDariKelas, teka_templat: teka_templat, templatDariBahasa: templatDariBahasa, tahunPadan: tahunPadan, normAgama: normAgama, kumpulanSubjek: kumpulanSubjek, tiadaPbd: tiadaPbd, ditangguh: ditangguh, promptAktiviti: promptAktiviti, bersihkanAI: bersihkanAI, asingkanAI: asingkanAI, dn: dn }
  };
})();
