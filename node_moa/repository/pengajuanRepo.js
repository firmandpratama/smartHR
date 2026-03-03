const db = require("../worker/db");

async function getPengajuanWithDetail(kodePengajuan) {
  const [rows] = await db.query(
    `
    SELECT 
      p.no_customer,
      p.diskon_normal,
      p.diskon_customer,
      p.tanggal_pengajuan,
      p.permohonan_setting_ending_date,
      d.nama_item,
      d.sku,
      d.jumlah,
      d.diskon_produk,
      d.uom
    FROM tbl_pengajuan p
    JOIN tbl_detail_pengajuan d 
      ON d.kode_pengajuan = p.kode_pengajuan
    WHERE p.kode_pengajuan = ?
  `,
    [kodePengajuan],
  );

  return rows;
}

module.exports = { getPengajuanWithDetail };
