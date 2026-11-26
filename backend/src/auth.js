const jwt = require("jsonwebtoken");
const pool = require("./db");
const { ErroHttp } = require("./erros");

function gerarToken(usuario) {
  return jwt.sign({ sub: String(usuario.id) }, process.env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: process.env.JWT_EXPIRA || "8h",
  });
}

// Exige "Authorization: Bearer <token>" e confere no banco se o usuário continua ativo.
async function exigirLogin(req, res, next) {
  const m = /^Bearer (.+)$/.exec(req.get("Authorization") || "");
  if (!m) throw new ErroHttp(401, "Faça login para continuar.");
  let payload;
  try {
    payload = jwt.verify(m[1], process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    throw new ErroHttp(401, "Sessão inválida ou expirada. Faça login novamente.");
  }
  const [[usuario]] = await pool.query(
    "SELECT id, nome, usuario, UNIX_TIMESTAMP(senha_alterada_em) AS senha_ts FROM usuarios WHERE id = ? AND ativo = TRUE", [payload.sub]);
  if (!usuario) throw new ErroHttp(401, "Usuário inexistente ou inativo.");
  // Logins emitidos antes da última troca de senha não valem mais
  if (usuario.senha_ts && payload.iat < usuario.senha_ts) throw new ErroHttp(401, "A senha foi alterada. Faça login novamente.");
  req.usuario = { id: usuario.id, nome: usuario.nome, usuario: usuario.usuario };
  next();
}

// O app do celular manda "X-Origem: app"; o site não precisa mandar nada.
function definirOrigem(req, res, next) {
  req.origem = String(req.get("X-Origem") || "").toLowerCase() === "app" ? "app" : "site";
  next();
}

module.exports = { gerarToken, exigirLogin, definirOrigem };
