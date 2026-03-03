const db = require("./db");

async function handleQueue() {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(`
      SELECT *
      FROM tbl_bc_queue
      WHERE queue_status = 'QUEUED'
      ORDER BY priority ASC, queued_at ASC
      LIMIT 1
      FOR UPDATE
    `);

    if (rows.length === 0) {
      await conn.rollback();
      return null;
    }

    const q = rows[0];

    await conn.query(
      `
      UPDATE tbl_bc_queue
      SET 
        queue_status = 'PROCESSING',
        processing_at = NOW(),
        locked_by = 'node-worker',
        lock_at = NOW()
      WHERE id = ?
    `,
      [q.id],
    );

    await conn.commit();
    return q;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = handleQueue;
