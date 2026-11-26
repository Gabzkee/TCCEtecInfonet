const express = require("express");
const bcrypt = require("bcryptjs");
const pool = require("../db");
const { comTransacao } = require("../db");
const { ErroHttp } = require("../erros");
const { validar } = require("../validacao");
const { gerarToken, exigirLogin } = require("../auth");
const { registrarLog } = require("../logs");

const router = express.Router();

// ---------- limite de tentativas: 10 erros por chave a cada 15 minutos ----------
const MAX_FALHAS = 10;
const JANELA_MS = 15 * 60 * 1000;
const falhas = new Map();
function conferirLimite(chave) {
  const reg = falhas.get(chave);
  if (reg && reg.ate < Date.now()) falhas.delete(chave);
  else if (reg && reg.n >= MAX_FALHAS) throw new ErroHttp(429, "Muitas tentativas. Aguarde alguns minutos.");
}
function registrarFalha(chave) {
  if (falhas.size > 10000) falhas.clear();
  const reg = falhas.get(chave);
  falhas.set(chave, { n: (reg ? reg.n : 0) + 1, ate: reg ? reg.ate : Date.now() + JANELA_MS });
}
// Comparar com um hash falso quando o usuário não existe evita revelar (pelo tempo de resposta)
// quais usuários existem.
const HASH_FALSO = bcrypt.hashSync("senha-inexistente", 10);

// ---------- Create/Read: login ----------
// POST /api/auth/login  { usuario, senha }  →  { token, usuario }
router.post("/login", async (req, res) => {
  const d = validar(req.body, {
    usuario: { tipo: "texto", max: 50, obrigatorio: true },
    senha: { tipo: "senha", obrigatorio: true },
  });
  const chave = `login|${req.ip}|${d.usuario.toLowerCase()}`;
  conferirLimite(chave);

  const [[u]] = await pool.query("SELECT id, nome, usuario, senha_hash FROM usuarios WHERE usuario = ? AND ativo = TRUE", [d.usuario]);
  const ok = await bcrypt.compare(d.senha, u ? u.senha_hash : HASH_FALSO);
  if (!u || !ok) {
    registrarFalha(chave);
    throw new ErroHttp(401, "Usuário ou senha incorretos.");
  }
  falhas.delete(chave);
  await pool.query("UPDATE usuarios SET ultimo_login = NOW() WHERE id = ?", [u.id]);
  res.json({ token: gerarToken(u), usuario: { id: u.id, nome: u.nome, usuario: u.usuario } });
});

// ---------- Read: dados da conta ----------
// GET /api/auth/me → { id, nome, usuario, tem_foto, foto_atualizada_em }  (a senha nunca é devolvida)
router.get("/me", exigirLogin, async (req, res) => {
  const [[u]] = await pool.query(
    `SELECT u.id, u.nome, u.usuario, u.ultimo_login, (f.usuario_id IS NOT NULL) AS tem_foto, f.atualizado_em AS foto_atualizada_em
       FROM usuarios u LEFT JOIN usuario_fotos f ON f.usuario_id = u.id WHERE u.id = ?`, [req.usuario.id]);
  res.json({ ...u, tem_foto: Boolean(u.tem_foto) });
});

// ---------- Update: nome ----------
// PATCH /api/auth/perfil  { nome }
router.patch("/perfil", exigirLogin, async (req, res) => {
  const d = validar(req.body, { nome: { tipo: "texto", max: 100, obrigatorio: true } });
  await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT nome FROM usuarios WHERE id = ? FOR UPDATE", [req.usuario.id]);
    await conn.query("UPDATE usuarios SET nome = ? WHERE id = ?", [d.nome, req.usuario.id]);
    await registrarLog(conn, req, { tabela: "usuarios", registroId: req.usuario.id, operacao: "UPDATE", antes: { nome: antes.nome }, depois: { nome: d.nome } });
  });
  res.json({ id: req.usuario.id, nome: d.nome, usuario: req.usuario.usuario });
});

// ---------- Foto de perfil (Create/Update, Read, Delete) ----------
const lerImagem = express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "1mb" });

// Descobre o tipo pelo CONTEÚDO do arquivo (não pelo que o cliente diz)
function tipoDaImagem(b) {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

// PUT /api/auth/foto  (corpo = a imagem, com Content-Type image/jpeg, image/png ou image/webp; até 1 MB)
router.put("/foto", exigirLogin, lerImagem, async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) {
    throw new ErroHttp(415, "Envie a imagem (image/jpeg, image/png ou image/webp) no corpo da requisição.");
  }
  const tipo = tipoDaImagem(req.body);
  if (!tipo) throw new ErroHttp(400, "O arquivo não é uma imagem JPEG, PNG ou WebP válida.");

  await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT usuario_id FROM usuario_fotos WHERE usuario_id = ? FOR UPDATE", [req.usuario.id]);
    await conn.query(
      "INSERT INTO usuario_fotos (usuario_id, tipo_mime, dados) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE tipo_mime = ?, dados = ?",
      [req.usuario.id, tipo, req.body, tipo, req.body]);
    await registrarLog(conn, req, { tabela: "usuario_fotos", registroId: req.usuario.id, operacao: antes ? "UPDATE" : "INSERT", depois: { tipo, bytes: req.body.length } });
  });
  res.json({ mensagem: "Foto atualizada.", tipo, bytes: req.body.length });
});

// GET /api/auth/foto → a imagem
router.get("/foto", exigirLogin, async (req, res) => {
  const [[f]] = await pool.query("SELECT tipo_mime, dados FROM usuario_fotos WHERE usuario_id = ?", [req.usuario.id]);
  if (!f) throw new ErroHttp(404, "Você ainda não tem foto de perfil.");
  res.set({ "Content-Type": f.tipo_mime, "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff" }).send(f.dados);
});

// DELETE /api/auth/foto → volta para a imagem padrão
router.delete("/foto", exigirLogin, async (req, res) => {
  await comTransacao(async (conn) => {
    const [r] = await conn.query("DELETE FROM usuario_fotos WHERE usuario_id = ?", [req.usuario.id]);
    if (r.affectedRows === 0) throw new ErroHttp(404, "Você não tem foto de perfil.");
    await registrarLog(conn, req, { tabela: "usuario_fotos", registroId: req.usuario.id, operacao: "DELETE" });
  });
  res.json({ mensagem: "Foto removida." });
});

// ---------- Update: senha ----------
// POST /api/auth/senha  { senha_atual, senha_nova }  →  { token }  (login novo; os antigos deixam de valer)
router.post("/senha", exigirLogin, async (req, res) => {
  const d = validar(req.body, {
    senha_atual: { tipo: "senha", obrigatorio: true },
    senha_nova: { tipo: "senha", obrigatorio: true },
  });
  if (d.senha_nova.length < 8) throw new ErroHttp(400, "Dados inválidos.", ["senha_nova: use pelo menos 8 caracteres."]);
  if (d.senha_nova === d.senha_atual) throw new ErroHttp(400, "Dados inválidos.", ["senha_nova: precisa ser diferente da senha atual."]);

  const chave = `senha|${req.usuario.id}`;
  conferirLimite(chave);
  const [[u]] = await pool.query("SELECT senha_hash FROM usuarios WHERE id = ?", [req.usuario.id]);
  if (!(await bcrypt.compare(d.senha_atual, u.senha_hash))) {
    registrarFalha(chave);
    throw new ErroHttp(403, "A senha atual está incorreta."); // 403 (e não 401) para não deslogar a pessoa
  }
  falhas.delete(chave);

  const novoHash = await bcrypt.hash(d.senha_nova, 10);
  const agora = Math.floor(Date.now() / 1000); // mesmo relógio que assina o token
  await comTransacao(async (conn) => {
    await conn.query("UPDATE usuarios SET senha_hash = ?, senha_alterada_em = FROM_UNIXTIME(?) WHERE id = ?", [novoHash, agora, req.usuario.id]);
    // o log só diz que a senha mudou: nunca guarda a senha nem o hash
    await registrarLog(conn, req, { tabela: "usuarios", registroId: req.usuario.id, operacao: "UPDATE", antes: { senha_alterada: false }, depois: { senha_alterada: true } });
  });
  res.json({ mensagem: "Senha alterada.", token: gerarToken(req.usuario) });
});

module.exports = router;
