// Cria um usuário de login (ou redefine a senha se ele já existir).
// Uso: npm run criar-usuario -- <usuario> <senha> "<Nome completo>"
require("dotenv").config();
const bcrypt = require("bcryptjs");
const pool = require("../src/db");

(async () => {
  const [usuario, senha, ...resto] = process.argv.slice(2);
  const nome = resto.join(" ").trim() || usuario;
  if (!usuario || !senha) { console.error('Uso: npm run criar-usuario -- <usuario> <senha> "<Nome completo>"'); process.exit(1); }
  if (!/^[A-Za-z0-9_.-]{3,50}$/.test(usuario)) { console.error("Usuário: 3 a 50 caracteres (letras, números, _ . -)."); process.exit(1); }
  if (senha.length < 8) { console.error("A senha precisa ter pelo menos 8 caracteres."); process.exit(1); }
  try {
    const hash = await bcrypt.hash(senha, 10);
    const [r] = await pool.query(
      `INSERT INTO usuarios (nome, usuario, senha_hash) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE nome = ?, senha_hash = ?, ativo = TRUE`, [nome, usuario, hash, nome, hash]);
    console.log(r.affectedRows === 1 ? `Usuário "${usuario}" criado.` : `Usuário "${usuario}" atualizado (nova senha definida).`);
  } catch (err) {
    console.error("Erro:", err.sqlMessage || err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
