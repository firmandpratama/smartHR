const handleQueue = require("./handleQueue");
const processQueue = require("./processQueue");

(async () => {
  try {
    const queue = await handleQueue();
    if (!queue) {
      console.log("Tidak ada queue");
      return;
    }
    await processQueue(queue);
  } catch (err) {
    console.error("ERROR:", err.message);
  }
})();
