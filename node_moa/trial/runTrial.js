const getPendingPengajuan = require("./getPendingPengajuan");
const getPengajuanDetail = require("./getPengajuanDetail");
const calculateDiscount = require("../services/discountCalculator");
const { checkDiscountExist, sendDiscount } = require("../services/bcService");
const db = require("../worker/db");

(async () => {
  try {
    const pengajuans = await getPendingPengajuan();
    console.log(`Ditemukan ${pengajuans.length} pengajuan pending`);

    for (const p of pengajuans) {
      console.log(`\n▶ Proses kode_pengajuan: ${p.kode_pengajuan}`);

      const items = await getPengajuanDetail(p.kode_pengajuan);
      let successItemCount = 0;

      for (const item of items) {
        const { tempDiskonNormal, tempDiskonCustomer } = calculateDiscount(
          item,
          item.diskon_normal,
          item.diskon_customer,
        );

        const payload = {
          Type: "Item",
          Code: item.sku,
          SalesType: "Customer",
          SalesCode: item.no_customer,
          Starting_Date: item.tanggal_pengajuan,
          Unit_of_Measure_Code: item.uom,
          Minimum_Quantity: item.jumlah,
          IJA03_Disc_Normal: tempDiskonNormal,
          IJA03_Disc_Customer: tempDiskonCustomer,
          IJA03_Disc_Product: item.diskon_produk,
          Ending_Date: item.permohonan_setting_ending_date,
        };

        try {
          const exists = await checkDiscountExist(payload);

          if (exists) {
            console.log(`  ⚠ SKU ${item.sku} sudah ada di BC (skip insert)`);
          } else {
            await sendDiscount(payload);
            console.log(`  ✔ SKU ${item.sku} berhasil insert ke BC`);
          }

          await db.query(
            `
            UPDATE tbl_detail_pengajuan
            SET status_diskon = 'Diskon sudah terbentuk di BC'
            WHERE kode_pengajuan = ?
            AND sku = ?
          `,
            [p.kode_pengajuan, item.sku],
          );

          successItemCount++;
        } catch (err) {
          console.error(
            `  ✖ SKU ${item.sku} gagal`,
            err.response?.data || err.message,
          );
        }
      }

      // 🔥 JIKA SEMUA ITEM SUKSES
      if (successItemCount === items.length) {
        await db.query(
          `
          UPDATE tbl_pengajuan
          SET status_pengajuan = 'Done Approve (Diskon sudah berlaku)',
              status_bc = 'Sukses'
          WHERE kode_pengajuan = ?
        `,
          [p.kode_pengajuan],
        );

        console.log(`✔ Pengajuan ${p.kode_pengajuan} DONE`);
      }
    }

    process.exit(0);
  } catch (err) {
    console.error("❌ Trial gagal:", err.message);
    process.exit(1);
  }
})();
