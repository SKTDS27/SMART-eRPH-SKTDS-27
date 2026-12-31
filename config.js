/**
 * SMART eRPH - Konfigurasi laman web (SATU fail ini sahaja diubah untuk setiap sekolah).
 * Kunci Supabase di sini mestilah kunci AWAM ("Publishable" sb_publishable_... atau "anon public" eyJ...).
 * JANGAN letak kunci "secret" / "service_role" di sini - fail ini boleh dibaca sesiapa yang membuka laman.
 */
window.ERPH_CONFIG = {
  // ==================== 1. SAMBUNGAN (wajib) ====================
  API_URL: 'https://script.google.com/macros/s/AKfycbyaYOYtYocGJ7_LOGftYPatg-IwGUEJV_jv21waTK0qN1HuDtkGnJqr6wiJmzazlDdfAw/exec',   // URL Web App Apps Script (berakhir /exec)
  SUPABASE_URL: 'https://agbhinstnngcteudhpzb.supabase.co',                      // Supabase -> Settings -> API
  SUPABASE_ANON_KEY: 'sb_publishable_Wz04p2JpDJE5NPwyv0bX6A_z93fIsmG',                   // kunci AWAM sahaja

  // ==================== 2. IDENTITI SEKOLAH (dipaparkan pada skrin log masuk & manual) ====================
  SEKOLAH_NAMA: 'SK TAMAN DESA SKUDAI',      // samakan dengan SEKOLAH_NAMA dalam Code.gs
  SEKOLAH_MOTO: 'Noble Brilliant',                       // pilihan
  DOMAIN_GOOGLE: 'moe-dl.edu.my',         // cadangan domain emel semasa log masuk Google

  // ==================== 3. KREDIT PEMBANGUN (butang kecil di bawah menu) ====================
  // Buang seluruh blok KREDIT (atau jadikan null) jika tidak mahu butang ini dipaparkan.
  KREDIT: { nama: 'Solihin & Fatin', peranan: 'Pembangun sistem', telefon: '013-5102177' },

  // ==================== 4. NAMA BALDI STORAN (jangan ubah jika guna 3-SUPABASE/setup.sql) ====================
  BUCKET_PROFIL: 'profil',
  BUCKET_EVIDENS: 'evidens'
};
