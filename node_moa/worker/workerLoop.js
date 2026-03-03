const db = require("./db");
const processQueue = require("./processQueue");
const isAllowedTime = require("./timeWindow");

const WORKER_NAME = "bc-worker";
const IDLE_DELAY = 5000;

async function getNextPengajuan() {
  const [rows] = await db.query(`
    SELECT kode_pengajuan
    FROM tbl_pengajuan
    WHERE status_pengajuan = 'Sedang Proses Otomatisasi Diskon ke BC'
    ORDER BY tanggal_pengajuan ASC
    LIMIT 1
  `);

  return rows[0] || null;
}

async function ensureQueue(kodePengajuan) {
  const [rows] = await db.query(
    `SELECT * FROM tbl_bc_queue WHERE kode_pengajuan = ?`,
    [kodePengajuan],
  );

  if (rows.length > 0) return rows[0];

  await db.query(
    `
    INSERT INTO tbl_bc_queue
      (kode_pengajuan, queue_status, priority, attempt, max_attempt, queued_at)
    VALUES
      (?, 'QUEUED', 1, 0, 5, NOW())
    `,
    [kodePengajuan],
  );

  const [newRows] = await db.query(
    `SELECT * FROM tbl_bc_queue WHERE kode_pengajuan = ?`,
    [kodePengajuan],
  );

  return newRows[0];
}

async function lockQueue(queueId) {
  const [res] = await db.query(
    `
    UPDATE tbl_bc_queue
    SET
      queue_status = 'PROCESSING',
      locked_by = ?,
      locked_at = NOW(),
      processing_at = NOW()
    WHERE id = ?
      AND queue_status = 'QUEUED'
    `,
    [WORKER_NAME, queueId],
  );

  return res.affectedRows === 1;
}

async function workerLoop() {
  console.log("🟢 BC Worker started");

  while (true) {
    try {
      // Time Window
      if (!isAllowedTime()) {
        console.log("[SKIP] Di luar jam BC");
        await new Promise((r) => setTimeout(r, 60_000));
        continue;
      }

      const pengajuan = await getNextPengajuan();
      if (!pengajuan) {
        await new Promise((r) => setTimeout(r, IDLE_DELAY));
        continue;
      }

      const queue = await ensureQueue(pengajuan.kode_pengajuan);
      const locked = await lockQueue(queue.id);
      if (!locked) continue;

      try {
        console.log(`▶ Proses pengajuan ${pengajuan.kode_pengajuan}`);

        await processQueue(queue);

        // SUCCESS
        await db.query(
          `
          UPDATE tbl_bc_queue
          SET queue_status = 'SUCCESS', finished_at = NOW()
          WHERE id = ?
          `,
          [queue.id],
        );

        await db.query(
          `
          UPDATE tbl_pengajuan
          SET
            status_pengajuan = 'Done Approve (Diskon sudah berlaku)',
            status_bc = 'Sukses'
          WHERE kode_pengajuan = ?
          `,
          [pengajuan.kode_pengajuan],
        );

        console.log(`✔ Pengajuan ${pengajuan.kode_pengajuan} DONE`);
      } catch (err) {
        // FAILED
        await db.query(
          `
          UPDATE tbl_bc_queue
          SET
            queue_status = 'FAILED',
            attempt = attempt + 1,
            last_error = ?,
            finished_at = NOW()
          WHERE id = ?
          `,
          [err.message, queue.id],
        );

        await db.query(
          `
          UPDATE tbl_pengajuan
          SET
            status_pengajuan = 'Gagal Otomatisasi Diskon ke BC',
            status_bc = 'Gagal'
          WHERE kode_pengajuan = ?
          `,
          [pengajuan.kode_pengajuan],
        );

        console.error(
          `✖ Pengajuan ${pengajuan.kode_pengajuan} GAGAL`,
          err.message,
        );
      }
    } catch (err) {
      console.error("[WORKER ERROR]", err);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

workerLoop();
