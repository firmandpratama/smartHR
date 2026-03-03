function calculateDiscount(item, diskonNormal, diskonCustomer) {
  let tempDiskonNormal = Number(diskonNormal);
  let tempDiskonCustomer = Number(diskonCustomer);

  const namaItem = item.nama_item || "";

  const isException = namaItem.includes("SP FM");
  const isFMG = namaItem.includes("FMG");

  if (
    (namaItem.includes("-S02") || namaItem.includes("-S03")) &&
    namaItem.includes("FM") &&
    !isException &&
    !isFMG
  ) {
    tempDiskonNormal = 0;
    tempDiskonCustomer = 0;
  }

  return {
    tempDiskonNormal,
    tempDiskonCustomer,
  };
}

module.exports = calculateDiscount;
