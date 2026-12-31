/* Halaman: Dashboard */
(function () {
  'use strict';
  var esc = UI.esc;

  ERPH.pages.dashboard = {
    render: async function (v) {
      var S = ERPH.S, d = await ERPH.api('dashboard', {}), u = S.user, m = d.minggu;
      var p = d.prestasi, sy = d.saya;
      var skopLabel = d.skop === 'sekolah' ? 'Seluruh sekolah' : d.skop === 'selia' ? 'Guru di bawah seliaan anda' : 'Anda';
      var maxHari = Math.max(1, Math.max.apply(null, d.hari.map(function (x) { return x.jumlah; }).concat([1])));

      var alerts = '', kembali = d.dikembalikan || [], rb = d.relief_belum || [], rf = d.refleksi_belum || [];
      ERPH.lencana(kembali.length, rb.length);
      function barisRph(x) { return '<b style="display:inline">' + esc(x.subjek) + '</b> ' + esc(x.kelas) + ' <span class="muted">· ' + esc(UI.fmtDayName(x.tarikh)) + ', ' + esc(UI.fmtShort(x.tarikh)) + ' · ' + esc(x.masa_mula) + (x.minggu_no ? ' · Minggu ' + esc(x.minggu_no) : '') + '</span>'; }
      function senaraiKerja(l, had, butang) {
        return l.slice(0, had).map(function (x, i) { return '<div class="row between" style="margin-top:8px;flex-wrap:nowrap;align-items:flex-start"><div class="small" style="min-width:0">' + barisRph(x) + (x.ulasan ? '<div style="margin-top:2px">' + esc(x.disemak_oleh) + ': ' + esc(x.ulasan) + '</div>' : '') + (x.asal_nama ? '<div style="margin-top:2px">Menggantikan ' + esc(x.asal_nama) + '</div>' : '') + '</div>' + butang(x, i) + '</div>'; }).join('') +
          (l.length > had ? '<div class="small" style="margin-top:8px">dan ' + (l.length - had) + ' lagi</div>' : '');
      }
      if (kembali.length) {
        alerts += '<div class="alert err" style="margin-bottom:14px">' + UI.icon('undo') + '<div class="grow"><b>' + kembali.length + ' RPH dikembalikan untuk dibaiki</b>Baiki mengikut ulasan, kemudian hantar semula.' +
          senaraiKerja(kembali, 6, function (x) { return '<a class="btn sm" href="#/rph?m=' + encodeURIComponent(x.minggu_id) + '&baiki=' + encodeURIComponent(x.id) + '">Baiki</a>'; }) + '</div></div>';
      }
      if (d.tertunggak.length) {
        alerts += '<div class="alert err" style="margin-bottom:14px">' + UI.icon('alert') + '<div class="grow"><b>RPH tertunggak</b>' +
          d.tertunggak.map(function (id) { var mm = ERPH.mingguById(id); return mm ? 'Minggu ' + mm.no : ''; }).join(', ') +
          ' telah ditutup tetapi RPH anda belum lengkap dihantar. Sila lengkapkan segera.</div><a class="btn sm" href="#/rph">Isi RPH</a></div>';
      }
      if (d.perlu_hantar && d.lepas_akhir && m && d.tertunggak.indexOf(m.id) < 0) {
        alerts += '<div class="alert err" style="margin-bottom:14px">' + UI.icon('clock') + '<div class="grow"><b>Tarikh akhir RPH Minggu ' + esc(m.no) + ' sudah lepas</b>Tarikh akhir ialah ' + esc(UI.fmtMasa(d.tarikh_akhir)) + '. Hantar sekarang; ia akan ditanda lewat.</div><a class="btn sm" href="#/rph">Buka RPH</a></div>';
      }
      if (rb.length) {
        alerts += '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('users') + '<div class="grow"><b>' + rb.length + ' RPH relief perlu dibuat</b>Anda ditugaskan sebagai guru relief bagi kelas ini.' +
          senaraiKerja(rb, 5, function (x, i) { return '<button class="btn sm" data-relief="' + i + '" type="button">Isi RPH</button>'; }) + '</div></div>';
      }
      if (d.bil_refleksi) {
        alerts += '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('message') + '<div class="grow"><b>' + d.bil_refleksi + ' refleksi belum diisi</b>Kelas ini sudah berlalu.' +
          senaraiKerja(rf, 4, function (x) { return '<a class="btn sm" href="#/rph?m=' + encodeURIComponent(x.minggu_id) + '&refleksi=' + encodeURIComponent(x.id) + '">Isi</a>'; }).replace(/dan \d+ lagi/, 'dan ' + (d.bil_refleksi - 4) + ' lagi') + '</div></div>';
      }
      if (d.menunggu_semak) {
        alerts += '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('shield') + '<div class="grow"><b>' + d.menunggu_semak + ' RPH menunggu pengesahan anda</b>Semak dan sahkan atau kembalikan dengan ulasan.</div><a class="btn sm" href="#/pengesahan">Buka pengesahan</a></div>';
      }

      if (d.tiada_gb) {
        alerts += '<div class="alert warn" style="margin-bottom:14px">' + UI.icon('shield') + '<div class="grow"><b>Belum ada akaun Guru Besar</b>Admin tidak mengesahkan RPH. Daftarkan emel Guru Besar dan pilih peranan Guru Besar, supaya RPH GPK dan guru tanpa penyelia dapat disahkan.</div><a class="btn sm" href="#/tetapan">Buka Tetapan</a></div>';
      }
      if (u.peranan === 'admin' && !u.sistem && u.jawatan === 'Guru Besar') {
        alerts += '<div class="alert info" style="margin-bottom:14px">' + UI.icon('user') + '<div class="grow"><b>Akaun admin ini masih tercatat sebagai Guru Besar</b>Jika akaun ini hanya mengurus sistem, pilih Pentadbir Sistem pada Kegunaan akaun dalam Profil.</div><a class="btn sm" href="#/profil">Buka Profil</a></div>';
      }

      if (d.minggu_cuti) alerts += '<div class="alert info" style="margin-bottom:14px">' + UI.icon('calendar') + '<div class="grow"><b>Minggu ' + esc(m.no) + ' cuti</b>Tiada RPH perlu dihantar minggu ini.</div></div>';

      var hariBars = d.hari.map(function (x) {
        var h = Math.round(x.jumlah / maxHari * 100);
        return '<div class="d"><div class="col" style="height:' + (x.jumlah ? Math.max(h, 8) : 4) + '%" title="' + esc(UI.fmtDayName(x.tarikh)) + ': ' + x.jumlah + ' RPH' + (x.cuti ? ' · Cuti: ' + esc(x.cuti) : '') + '">' +
          (x.disahkan ? '<span class="s-sah" style="flex:' + x.disahkan + '"></span>' : '') + (x.menunggu ? '<span class="s-hantar" style="flex:' + x.menunggu + '"></span>' : '') +
          (x.betul ? '<span class="s-betul" style="flex:' + x.betul + '"></span>' : '') + (x.draf ? '<span class="s-draf" style="flex:' + x.draf + '"></span>' : '') +
          '</div><small>' + (x.cuti ? 'Cuti' : esc(UI.HARI_S[x.hari])) + '</small></div>';
      }).join('');

      var sched = '';
      if (!d.jadual_hari_ini.length) {
        sched = '<div class="empty">' + UI.icon('calendar') + (d.cuti_hari_ini ? 'Hari ini cuti: ' + esc(d.cuti_hari_ini) + '.' : d.hujung_minggu ? 'Hari ini hujung minggu — tiada sesi pengajaran.' : 'Tiada slot pada jadual anda hari ini. <a href="#/jadual">Isi Jadual Waktu</a>') + '</div>';
      } else {
        sched = d.jadual_hari_ini.map(function (s) {
          var act = '';
          if (s.jenis === 'relief' && s.rph_id) act = '<span class="chip amber">Relief</span> ' + UI.statusChip(s.rph_status);
          else if (s.jenis === 'relief') act = '<button class="btn sm" data-relief-id="' + esc(s.relief_id) + '" type="button">' + UI.icon('plus') + 'Isi RPH relief</button>';
          else if (s.rph_id) act = UI.statusChip(s.rph_status);
          else act = '<button class="btn sm" data-prefill type="button" data-mula="' + esc(s.masa_mula) + '" data-tamat="' + esc(s.masa_tamat) + '" data-subjek="' + esc(s.subjek) + '" data-kelas="' + esc(s.kelas) + '">' + UI.icon('plus') + 'Isi RPH</button>';
          return '<div class="sched-row"><div class="t">' + esc(s.masa_mula) + '<small>' + esc(s.masa_tamat) + '</small></div><div><b>' + esc(s.subjek || 'Slot') + '</b>' +
            '<div class="sub">' + esc([s.kelas, s.catatan].filter(Boolean).join(' · ')) + (UI.durasi(s.masa_mula, s.masa_tamat) ? ' · ' + UI.durasi(s.masa_mula, s.masa_tamat) : '') + '</div></div><div>' + act + '</div></div>';
        }).join('');
      }

      v.innerHTML = alerts +
        '<div class="dash-top">' +
        '<div class="card welcome">' + UI.avatar(u, '') + '<div><div class="eyebrow">Selamat datang</div><h1>SMART eRPH ' + esc(S.tetapan.nama_sekolah) + '</h1>' +
        '<div class="meta"><b>' + esc(u.nama) + '</b>' + (u.sistem ? '' : '<span class="chip">' + esc(u.jawatan) + '</span>') + (u.peranan !== 'guru' && !u.sistem && UI.jawatanPeranan(u.peranan) !== u.jawatan ? '<span class="chip teal">' + UI.jawatanPeranan(u.peranan) + '</span>' : '') + '</div></div></div>' +
        '<div class="card weekcard"><div class="eyebrow">Minggu persekolahan</div>' + (m ? '<b>Minggu ' + esc(m.no) + '</b><small>' + esc(UI.fmtRange(m.mula, m.tamat)) + (m.status === 'Tutup' ? ' · Ditutup' : '') + '</small>' + (d.tarikh_akhir ? '<small style="display:block;margin-top:4px">Hantar sebelum ' + esc(UI.fmtMasa(d.tarikh_akhir)) + '</small>' : '') : '<b>—</b><small>Belum ditetapkan</small>') + '</div>' +
        '<div class="card"><div class="eyebrow">Hari ini</div><b style="font-size:20px;color:var(--navy);display:block;margin:4px 0 2px">' + esc(UI.fmtDayName(d.hari_ini)) + '</b><small class="muted">' + esc(UI.fmtDate(d.hari_ini)) + (d.cuti_hari_ini ? ' · Cuti: ' + esc(d.cuti_hari_ini) : '') + '</small></div>' +
        '</div>' +

        '<div class="tiles">' + (u.sistem ?
        '<a class="tile" href="#/tetapan"><span class="ti">' + UI.icon('settings') + '</span><b>Tetapan</b><small>Guru, minggu, murid dan DSKP</small></a>' +
        '<a class="tile" href="#/jadual"><span class="ti">' + UI.icon('calendar') + '</span><b>Jadual Waktu</b><small>Isi jadual setiap guru</small></a>' +
        '<a class="tile" href="#/relief"><span class="ti">' + UI.icon('users') + '</span><b>Guru Relief</b><small>Senarai tugasan ganti</small></a>' :
        '<a class="tile" href="#/rph"><span class="ti">' + UI.icon('edit') + '</span><b>Isi RPH</b><small>' + (m ? 'Minggu ' + esc(m.no) : 'Rancangan harian') + '</small></a>' +
        '<a class="tile" href="#/jadual"><span class="ti">' + UI.icon('calendar') + '</span><b>Jadual Waktu</b><small>Urus slot mengajar</small></a>' +
        '<a class="tile" href="#/relief">' + (d.relief_hari_ini ? '<span class="count">' + d.relief_hari_ini + '</span>' : '') + '<span class="ti">' + UI.icon('users') + '</span><b>Guru Relief</b><small>' + (d.relief_hari_ini ? d.relief_hari_ini + ' tugasan hari ini' : 'Tugasan ganti') + '</small></a>') +
        (ERPH.isReviewer() ? '<a class="tile" href="#/laporan"><span class="ti">' + UI.icon('chart') + '</span><b>Laporan</b><small>Analisis penghantaran</small></a>' :
          '<a class="tile" href="#/pbd"><span class="ti">' + UI.icon('clipboard') + '</span><b>Perkembangan Murid</b><small>Isi TP murid</small></a>') +
        '</div>' +

        '<div class="dash-mid">' +
        '<div class="card perf"><span class="eyebrow">' + (d.skop === 'peribadi' ? 'Gambaran peribadi' : 'Gambaran sekolah · ' + esc(skopLabel)) + '</span><h2>Prestasi RPH Minggu Ini</h2>' +
        '<div class="perf-grid">' +
        '<div class="perf-box"><div class="lbl">RPH disahkan</div><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div class="bignum">' + p.disahkan + '</div>' +
        '<div class="ring" style="--p:' + p.peratus + '"><i>' + p.peratus + '%</i></div></div>' +
        '<div class="small" style="color:#b7cbdc;margin-top:8px">' + (m ? 'Minggu ' + esc(m.no) + ' · ' : '') + p.guru_hantar + ' daripada ' + p.guru_jumlah + ' guru telah menghantar RPH seminggu penuh</div></div>' +
        '<div class="perf-box"><div class="lbl">Penyemakan mengikut hari</div>' + (d.hari.length ? '<div class="daybars">' + hariBars + '</div>' : '<div class="small" style="color:#9fc4d8;margin-top:10px">Tiada minggu aktif.</div>') + '</div>' +
        '<div class="perf-box" style="grid-column:1/-1"><div class="lbl">Pengesahan</div><div class="trio"><div><b>' + p.disahkan + '</b><small>Disahkan</small></div><div><b>' + p.menunggu + '</b><small>Menunggu</small></div><div><b>' + p.betul + '</b><small>Pembetulan</small></div></div></div>' +
        '</div><div class="perf-foot"><span>' + esc(u.nama) + '</span><span>' + p.jumlah + ' RPH minggu ini</span></div></div>' +

        '<div class="stack">' +
        (u.sistem ? '' : '<div class="card"><div class="card-h"><h2>Status RPH Minggu Ini</h2><span class="chip">' + sy.jumlah + ' RPH</span></div>' +
        '<div class="statgrid"><div class="stat"><small>Jumlah RPH</small><b>' + sy.jumlah + '</b></div><div class="stat"><small>Draf</small><b>' + sy.draf + '</b></div>' +
        '<div class="stat s-sah"><small>Disahkan</small><b>' + sy.disahkan + '</b></div><div class="stat s-hantar"><small>Menunggu pengesahan</small><b>' + sy.menunggu + '</b></div>' +
        '<div class="stat s-betul"><small>Perlu pembetulan</small><b>' + sy.betul + '</b></div><div class="stat dark"><small>Tugas relief hari ini</small><b>' + d.relief_hari_ini + '</b></div></div></div>') +
        '<div class="card"><div class="card-h"><h2>Pengumuman</h2>' + UI.icon('megaphone') + '</div>' +
        (d.pengumuman.length ? '<div class="stack-s">' + d.pengumuman.map(function (a) {
          return '<div class="ann"><b>' + esc(a.tajuk) + '</b>' + (a.kandungan ? '<p>' + esc(a.kandungan) + '</p>' : '') + '<small>' + esc(UI.fmtStamp(a.tarikh)) + ' · ' + esc(a.oleh) + '</small></div>';
        }).join('') + '</div>' : '<div class="empty" style="padding:14px">Tiada pengumuman buat masa ini.</div>') + '</div>' +
        '</div></div>' +

        (d.penyelia_status ? '<div class="card" style="margin-bottom:14px"><div class="card-h"><div><h2>' + (d.skop === 'sekolah' ? 'Pengesahan oleh Penyelia' : 'Status Pengesahan Saya') + (m ? ' — Minggu ' + esc(m.no) : '') + '</h2>' +
          '<div class="small muted">' + (d.skop === 'sekolah' ? 'Penyelia (GPK) yang masih ada RPH guru bawahan menunggu pengesahan.' : 'RPH guru di bawah seliaan anda.') + '</div></div><a class="eyebrow" href="#/laporan">Butiran →</a></div>' +
          (d.skop === 'sekolah' && d.penyelia_status.some(function (x) { return x.status === 'belum_sahkan'; })
            ? '<div class="alert warn" style="margin-bottom:10px">' + UI.icon('alert') + '<div class="grow"><b>' + d.penyelia_status.filter(function (x) { return x.status === 'belum_sahkan'; }).length + ' penyelia belum selesai mengesahkan RPH minggu ini</b>' + d.penyelia_status.filter(function (x) { return x.status === 'belum_sahkan'; }).map(function (x) { return esc(x.nama); }).join('; ') + '</div></div>' : '') +
          UI.penyeliaStatus(d.penyelia_status) + '</div>' : '') +

        (u.sistem ? '' : '<div class="card"><div class="card-h"><h2>Jadual Hari Ini</h2><a class="eyebrow" href="#/jadual">Buka jadual →</a></div>' + sched + '</div>');

      UI.on(v, 'click', '[data-prefill]', function (e, b) {
        ERPH.isiRph({ tarikh: d.hari_ini, masa_mula: b.dataset.mula, masa_tamat: b.dataset.tamat, subjek: b.dataset.subjek, kelas: b.dataset.kelas, minggu_id: m ? m.id : '' });
      });
      UI.on(v, 'click', '[data-relief]', function (e, b) { ERPH.isiRelief(rb[+b.dataset.relief]); });
      UI.on(v, 'click', '[data-relief-id]', function (e, b) {
        var s = d.jadual_hari_ini.filter(function (x) { return x.relief_id === b.dataset.reliefId; })[0];
        ERPH.isiRelief(Object.assign({}, s, { id: s.relief_id, tarikh: d.hari_ini, minggu_id: m && d.hari_ini >= m.mula && d.hari_ini <= m.tamat ? m.id : '' }));
      });
    }
  };
})();
