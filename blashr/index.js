const axios = require("axios");
const mysql = require("mysql2/promise");

const DB_CONFIG = {
  host: "ijacorp.com",
  user: "ijacorpc_qB9tX2z",
  password: "tN@e0M?vcRe^;ewD",
  database: "ijacorpc_kV8zR4sWpN7qM2yD",
};

const WA_TOKEN_URL = "http://Portal.cloudija.com:28177/generate-token";
const WA_SEND_URL = "http://Portal.cloudija.com:28177/send-message";
const IMAGE_URL =
  "https://ijacorp.com/cms-hris/file_blas/GREETING%20IMPORTA%202025.png";

const BATCH_LIMIT = 10;
const DELAY_MS = 5000;

async function getWAToken() {
  try {
    const res = await axios.get(WA_TOKEN_URL, { timeout: 10000 });
    return res.data?.token || null;
  } catch (err) {
    return null;
  }
}

async function sendWA(token, number, message) {
  try {
    const res = await axios.post(
      WA_SEND_URL,
      {
        number,
        message,
        imageUrl: IMAGE_URL,
      },
      {
        headers: {
          "Content-Type": "application/json",
          "x-api-token": token,
        },
        timeout: 30000,
      }
    );

    return res.data;
  } catch (err) {
    return { status: false, error: err.message };
  }
}

async function main() {
  console.log("🚀 Blast WA dimulai...\n");

  const db = await mysql.createConnection(DB_CONFIG);

  const token = await getWAToken();
  if (!token) {
    console.error("❌ Gagal mendapatkan token WA");
    process.exit(1);
  }

  console.log("✅ Token WA didapatkan\n");

  const [users] = await db.execute(
    `
    SELECT id, nama_lengkap, no_phone
    FROM users
    WHERE no_phone IS NOT NULL
      AND wa_sent = 0
    LIMIT ?
  `,
    [BATCH_LIMIT]
  );

  if (users.length === 0) {
    console.log("🎉 Semua pesan sudah terkirim");
    process.exit(0);
  }

  for (const user of users) {
    const message = `*Dear ${user.nama_lengkap}*,

Tahun 2025 penuh dengan dinamika dan tantangan. Namun berkat kebersamaan seluruh tim, PT Importa Jaya Abadi berhasil menutup tahun ini dengan pertumbuhan positif: penjualan melampaui target, ratusan ribu unit furniture terdistribusi ke seluruh Indonesia, serta pembukaan branch baru di 9 kota. Capaian ini merupakan bukti dari kerja keras, loyalitas, dan ketulusan setiap dari kita.

Kami mengucapkan terima kasih dan apresiasi setinggi-tingginya, serta memohon maaf atas berbagai keterbatasan sepanjang tahun ini. Menatap 2026, kami berharap dapat terus tumbuh bersama, berikut kami sediakan ruang aspirasi melalui bit.ly/IJA-KritikSaran.

*One Team, One Vision, One Spirit*
*#everyoneisIMPORTAnt*

*Salam hangat,*
*Human Capital*
*PT Importa Jaya Abadi*`;

    const result = await sendWA(token, user.no_phone, message);

    if (result?.status === true) {
      await db.execute(
        `
        UPDATE users
        SET wa_sent = 1, wa_sent_at = NOW()
        WHERE id = ?
      `,
        [user.id]
      );

      console.log(`✅ Terkirim ke ${user.no_phone}`);
    } else {
      console.log(`❌ Gagal ke ${user.no_phone}`);
    }

    await delay(DELAY_MS);
  }

  console.log("\n🎯 Batch selesai");
  await db.end();
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main();
