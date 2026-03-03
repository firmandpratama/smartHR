function isAllowedTime() {
  const now = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
  );

  const h = now.getHours();

  return (h >= 12 && h < 13) || h >= 16 || h < 6;
}

module.exports = isAllowedTime;
