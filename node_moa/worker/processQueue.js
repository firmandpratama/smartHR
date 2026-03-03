const db = require("./db");
const bc = require("../services/bcService");
const calculateDiscount = require("../services/calculateDiscount");

function toBCDate(d) {
  if (!d) return null;
  if (typeof d === "string") return d.slice(0, 10);

  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${y}-${m}-${day}`;
}

function buildBCPayload(item) {
  return {
    Type: "Item",
    SalesType: "Customer",
    Code: String(item.Code).trim(),
    SalesCode: String(item.SalesCode).trim(),
    Starting_Date: toBCDate(item.Starting_Date),
    Ending_Date: toBCDate(item.Ending_Date),
    Minimum_Quantity: Number(item.Minimum_Quantity),
    IJA03_Disc_Normal: Number(item.IJA03_Disc_Normal),
    IJA03_Disc_Customer: Number(item.IJA03_Disc_Customer),
    IJA03_Disc_Product: Number(item.IJA03_Disc_Product),
  };
}

async function processQueue(queue) {
  const [items] = await db.query(
    `
    SELECT 
      d.kode_pengajuan,
      d.nama_item,
      d.sku AS Code,
      p.no_customer AS SalesCode,
      p.starting_date AS Starting_Date,
      p.permohonan_setting_ending_date AS Ending_Date,
      d.jumlah AS Minimum_Quantity,
      p.diskon_normal AS IJA03_Disc_Normal,
      p.diskon_customer AS IJA03_Disc_Customer,
      d.diskon_produk AS IJA03_Disc_Product
    FROM tbl_pengajuan p
    JOIN tbl_detail_pengajuan d
      ON d.kode_pengajuan = p.kode_pengajuan
    WHERE p.kode_pengajuan = ?
    `,
    [queue.kode_pengajuan],
  );

  for (const item of items) {
    const { tempDiskonNormal, tempDiskonCustomer } = calculateDiscount(
      item,
      item.IJA03_Disc_Normal,
      item.IJA03_Disc_Customer,
    );

    const payload = {
      Type: "Item",
      SalesType: "Customer",
      Code: String(item.Code).trim(),
      SalesCode: String(item.SalesCode).trim(),
      Starting_Date: toBCDate(item.Starting_Date),
      Ending_Date: toBCDate(item.Ending_Date),
      Minimum_Quantity: Number(item.Minimum_Quantity),
      IJA03_Disc_Normal: tempDiskonNormal,
      IJA03_Disc_Customer: tempDiskonCustomer,
      IJA03_Disc_Product: Number(item.IJA03_Disc_Product),
    };

    try {
      const result = await bc.checkAndInsertDiscount(payload);

      console.log(
        result.action === "SKIP"
          ? `⚠ SKIP (${result.reason}): ${payload.Code}`
          : `✔ INSERT OK: ${payload.Code}`,
      );

      await db.query(
        `
        UPDATE tbl_detail_pengajuan
        SET status_diskon = 'Diskon sudah terbentuk di BC'
        WHERE kode_pengajuan = ?
          AND sku = ?
        `,
        [item.kode_pengajuan, item.Code],
      );
    } catch (err) {
      console.error(
        `✖ REAL ERROR SKU ${item.Code}`,
        err.response?.data || err.message,
      );
      throw err; 
    }
  }
}

module.exports = processQueue;
