// Executa arquivos .sql no servidor configurado no .env.   Uso: npm run banco  /  npm run banco:exemplo
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

(async () => {
  const arquivos = process.argv.slice(2);
  if (!arquivos.length) { console.error("Uso: node scripts/executar-sql.js arquivo.sql [outro.sql ...]"); process.exit(1); }
  let conn;
  try {
    conn = await mysql.createConnection({
      host: process.env.DB_HOST || "localhost",
      port: Number(process.env.DB_PORT) || 3306,
      user: process.env.DB_USER || "root",
      password: process.env.DB_PASSWORD || "",
      multipleStatements: true,
      charset: "utf8mb4",
    });
    for (const arquivo of arquivos) {
      await conn.query(fs.readFileSync(path.resolve(arquivo), "utf8"));
      console.log(`OK: ${arquivo}`);
    }
  } catch (err) {
    // Quando o MySQL está desligado o Node devolve um erro sem texto (só com o "code"): mostramos o motivo.
    const motivo = err.sqlMessage || err.message || err.code || String(err);
    console.error("Erro:", motivo);
    if (err.code === "ECONNREFUSED" || err.code === "ETIMEDOUT" || (err.errors && err.errors.length)) {
      console.error("Não foi possível conectar ao MySQL em " + (process.env.DB_HOST || "localhost") + ":" + (process.env.DB_PORT || 3306) + ".");
      console.error("Confira se o MySQL está LIGADO (no XAMPP, botão Start do MySQL) e se DB_HOST/DB_PORT do .env estão certos.");
    } else if (err.code === "ER_ACCESS_DENIED_ERROR") {
      console.error("Usuário ou senha do banco incorretos: confira DB_USER e DB_PASSWORD no .env.");
    }
    process.exitCode = 1;
  } finally {
    if (conn) await conn.end();
  }
})();
