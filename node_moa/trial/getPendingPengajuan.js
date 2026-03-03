const db = require("../worker/db");

async function getPendingPengajuan() {
  const [rows] = await db.query(`
    SELECT kode_pengajuan
    FROM tbl_pengajuan
    WHERE status_pengajuan = 'Sedang Proses Otomatisasi Diskon ke BC'
  `);

  return rows;
}

module.exports = getPendingPengajuan;
