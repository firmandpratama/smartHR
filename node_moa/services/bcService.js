const axios = require("axios");

const BASE_URL =
  "http://103.182.202.70:61825/IMPORTALIVE/ODataV4/Company('PT%20Importa%20Jaya%20Abadi')";

const auth = {
  username: "AMI_APP",
  password: "Importa@7576",
};

function normalizeDate(d) {
  if (!d) return null;
  return String(d).slice(0, 10);
}

async function getDiscountsBySkuAndCustomer(payload) {
  const filter =
    `Code eq '${payload.Code}' ` + `and SalesCode eq '${payload.SalesCode}'`;

  const url = `${BASE_URL}/ItemSalesDiscount?$filter=${encodeURIComponent(
    filter,
  )}`;

  const res = await axios.get(url, {
    auth,
    headers: { Accept: "application/json" },
    timeout: 20000,
  });

  return res.data.value || [];
}

function isSameDiscount(bcRow, payload) {
  return (
    String(bcRow.Code) === String(payload.Code) &&
    String(bcRow.SalesCode ?? bcRow.Sales_Code) === String(payload.SalesCode) &&
    Number(bcRow.Minimum_Quantity) === Number(payload.Minimum_Quantity) &&
    Number(bcRow.IJA03_Disc_Normal) === Number(payload.IJA03_Disc_Normal) &&
    Number(bcRow.IJA03_Disc_Customer) === Number(payload.IJA03_Disc_Customer) &&
    Number(bcRow.IJA03_Disc_Product) === Number(payload.IJA03_Disc_Product) &&
    normalizeDate(bcRow.Starting_Date) ===
      normalizeDate(payload.Starting_Date) &&
    normalizeDate(bcRow.Ending_Date) === normalizeDate(payload.Ending_Date)
  );
}

async function insertDiscount(payload) {
  const body = {
    Type: "Item",
    SalesType: "Customer",
    Code: payload.Code,
    SalesCode: payload.SalesCode,
    Starting_Date: payload.Starting_Date,
    Ending_Date: payload.Ending_Date,
    Minimum_Quantity: payload.Minimum_Quantity,
    IJA03_Disc_Normal: payload.IJA03_Disc_Normal,
    IJA03_Disc_Customer: payload.IJA03_Disc_Customer,
    IJA03_Disc_Product: payload.IJA03_Disc_Product,
  };

  console.log("➕ BC INSERT PAYLOAD:", body);

  return axios.post(`${BASE_URL}/ItemSalesDiscount`, body, {
    auth,
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    timeout: 20000,
  });
}

async function checkAndInsertDiscount(payload) {
  const existingRows = await getDiscountsBySkuAndCustomer(payload);

  // 1️ DATA SAMA PERSIS → SKIP
  for (const row of existingRows) {
    if (isSameDiscount(row, payload)) {
      return {
        action: "SKIP",
        reason: "DATA_SAMA_PERSIS",
      };
    }
  }

  // 2️ COBA INSERT
  try {
    await insertDiscount(payload);
    return { action: "INSERT" };
  } catch (err) {
    const msg = err.response?.data?.error?.message || err.message || "";

    // DUPLIKAT / OVERLAP = SUKSES BISNIS
    if (
      msg.includes("already exists") ||
      msg.includes("overlapping") ||
      msg.includes("cannot be inserted")
    ) {
      console.warn("⚠ DUPLIKAT / OVERLAP DI BC → DIANGGAP SUKSES");
      return {
        action: "SKIP",
        reason: "DUPLIKAT_BC",
      };
    }

    // REAL ERROR
    throw err;
  }
}

module.exports = {
  checkAndInsertDiscount,
};
