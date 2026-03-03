const cron = require("node-cron");
const isAllowedTime = require("./timeWindow");
const handleQueue = require("./handleQueue");
const processQueue = require("./processQueue");

cron.schedule("*/5 * * * *", async () => {
  if (!isAllowedTime()) {
    console.log("[SKIP] Di luar jam BC");
    return;
  }

  const queue = await handleQueue();
  if (!queue) {
    console.log("[INFO] Tidak ada antrian");
    return;
  }

  await processQueue(queue);
});
