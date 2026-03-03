const mysql = require("mysql2/promise");

const db = mysql.createPool({
  host: "emoa.avaija.com",
  port: 2624,
  user: "alexhmp",
  password: "Keluarga1",
  database: "e-moa",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  timezone: "+07:00",
});

module.exports = db;
