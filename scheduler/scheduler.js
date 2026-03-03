const cron = require("node-cron");
const axios = require("axios");

// URL PHP kamu
const phpUrl = "http://localhost/latihan/send-email/message-summary-siap.php";

// Fungsi untuk menjalankan request ke URL PHP
async function runPhpScript() {
  const now = new Date().toLocaleString("id-ID");
  console.log(`[${now}] Menjalankan laporan harian...`);

  try {
    const response = await axios.get(phpUrl);
    console.log(`[${now}] ✅ Laporan selesai dijalankan.`);
    console.log("Response:", response.data);
  } catch (error) {
    console.error(`[${now}] ❌ Error eksekusi PHP:`, error.message);
  }
}

// Jadwalkan cron job di jam 07:00, 12:00, dan 16:00 WIB
cron.schedule(
  "31 15 * * *",
  () => {
    runPhpScript();
  },
  {
    scheduled: true,
    timezone: "Asia/Jakarta",
  }
);

console.log(
  "✅ Scheduler aktif. Akan menjalankan laporan setiap jam 07:00, 12:00, dan 16:00 WIB."
);
