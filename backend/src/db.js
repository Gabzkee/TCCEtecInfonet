const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  charset: "utf8mb4",
  dateStrings: true,      // datas como texto ("2026-10-28"), sem deslocar o dia pelo fuso
  decimalNumbers: true,   // DECIMAL como número (quantidades, pesos, valores)
  supportBigNumbers: true,
});

// Executa fn(conn) numa transação: confirma se tudo der certo, desfaz se algo falhar.
async function comTransacao(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const resultado = await fn(conn);
    await conn.commit();
    return resultado;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = pool;
module.exports.comTransacao = comTransacao;
