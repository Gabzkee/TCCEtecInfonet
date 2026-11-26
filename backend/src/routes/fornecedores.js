const express = require("express");
const pool = require("../db");
const { comTransacao } = require("../db");
const { ErroHttp } = require("../erros");
const { validar, lerId, montarSet } = require("../validacao");
const { registrarLog } = require("../logs");

const router = express.Router();
const ESQUEMA = {
  nome: { tipo: "texto", max: 100, obrigatorio: true },
  telefone: { tipo: "texto", max: 20, anulavel: true },
};

// Anexa a cada fornecedor a lista de produtos e valores (colunas "Produtos" e "Valores" da tela).
async function comProdutos(fornecedores) {
  if (!fornecedores.length) return fornecedores;
  const [linhas] = await pool.query(
    `SELECT fp.fornecedor_id, p.id AS produto_id, p.nome, fp.valor
       FROM fornecedor_produtos fp JOIN produtos p ON p.id = fp.produto_id
      WHERE fp.fornecedor_id IN (?) ORDER BY p.nome`, [fornecedores.map((f) => f.id)]);
  return fornecedores.map((f) => ({
    ...f,
    produtos: linhas.filter((l) => l.fornecedor_id === f.id).map(({ produto_id, nome, valor }) => ({ produto_id, nome, valor })),
  }));
}

router.get("/", async (req, res) => {
  const q = validar(req.query, { busca: { tipo: "texto", max: 100 } });
  const like = q.busca ? `%${q.busca.replace(/[\\%_]/g, "\\$&")}%` : null;
  const [linhas] = await pool.query(
    `SELECT id, nome, telefone FROM fornecedores ${like ? "WHERE nome LIKE ?" : ""} ORDER BY nome`, like ? [like] : []);
  res.json(await comProdutos(linhas));
});

router.get("/:id", async (req, res) => {
  const [[f]] = await pool.query("SELECT id, nome, telefone FROM fornecedores WHERE id = ?", [lerId(req.params.id)]);
  if (!f) throw new ErroHttp(404, "Fornecedor não encontrado.");
  res.json((await comProdutos([f]))[0]);
});

router.post("/", async (req, res) => {
  const d = validar(req.body, ESQUEMA);
  const criado = await comTransacao(async (conn) => {
    const [ins] = await conn.query("INSERT INTO fornecedores (nome, telefone) VALUES (?, ?)", [d.nome, d.telefone ?? null]);
    const [[linha]] = await conn.query("SELECT * FROM fornecedores WHERE id = ?", [ins.insertId]);
    await registrarLog(conn, req, { tabela: "fornecedores", registroId: ins.insertId, operacao: "INSERT", depois: linha });
    return linha;
  });
  res.status(201).json({ id: criado.id, nome: criado.nome, telefone: criado.telefone, produtos: [] });
});

async function atualizar(req, res) {
  const id = lerId(req.params.id);
  const d = validar(req.body, ESQUEMA, { parcial: true });
  if (!Object.keys(d).length) throw new ErroHttp(400, "Dados inválidos.", ["Envie ao menos um campo para atualizar."]);
  await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM fornecedores WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Fornecedor não encontrado.");
    const set = montarSet(d);
    await conn.query(`UPDATE fornecedores SET ${set.sql} WHERE id = ?`, [...set.valores, id]);
    const [[depois]] = await conn.query("SELECT * FROM fornecedores WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "fornecedores", registroId: id, operacao: "UPDATE", antes, depois });
  });
  const [[f]] = await pool.query("SELECT id, nome, telefone FROM fornecedores WHERE id = ?", [id]);
  res.json((await comProdutos([f]))[0]);
}
router.patch("/:id", atualizar);
router.put("/:id", atualizar);

// DELETE: lotes e movimentações antigas ficam, só perdem o vínculo com o fornecedor.
router.delete("/:id", async (req, res) => {
  const id = lerId(req.params.id);
  await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM fornecedores WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Fornecedor não encontrado.");
    await conn.query("DELETE FROM fornecedores WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "fornecedores", registroId: id, operacao: "DELETE", antes });
  });
  res.json({ mensagem: "Fornecedor removido.", id });
});

// PUT /api/fornecedores/:id/produtos/:produtoId  { valor }  → define/atualiza o valor do produto
router.put("/:id/produtos/:produtoId", async (req, res) => {
  const id = lerId(req.params.id);
  const produtoId = lerId(req.params.produtoId);
  const d = validar(req.body, { valor: { tipo: "decimal", casas: 2, obrigatorio: true } });
  await comTransacao(async (conn) => {
    const [[f]] = await conn.query("SELECT id FROM fornecedores WHERE id = ?", [id]);
    if (!f) throw new ErroHttp(404, "Fornecedor não encontrado.");
    const [[p]] = await conn.query("SELECT id FROM produtos WHERE id = ?", [produtoId]);
    if (!p) throw new ErroHttp(404, "Produto não encontrado.");
    const [[antes]] = await conn.query("SELECT * FROM fornecedor_produtos WHERE fornecedor_id = ? AND produto_id = ?", [id, produtoId]);
    await conn.query(
      "INSERT INTO fornecedor_produtos (fornecedor_id, produto_id, valor) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE valor = ?",
      [id, produtoId, d.valor, d.valor]);
    const [[depois]] = await conn.query("SELECT * FROM fornecedor_produtos WHERE fornecedor_id = ? AND produto_id = ?", [id, produtoId]);
    await registrarLog(conn, req, { tabela: "fornecedor_produtos", registroId: id, operacao: antes ? "UPDATE" : "INSERT", antes, depois });
  });
  const [[fornecedor]] = await pool.query("SELECT id, nome, telefone FROM fornecedores WHERE id = ?", [id]);
  res.json((await comProdutos([fornecedor]))[0]);
});

router.delete("/:id/produtos/:produtoId", async (req, res) => {
  const id = lerId(req.params.id);
  const produtoId = lerId(req.params.produtoId);
  await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM fornecedor_produtos WHERE fornecedor_id = ? AND produto_id = ?", [id, produtoId]);
    if (!antes) throw new ErroHttp(404, "Este fornecedor não vende este produto.");
    await conn.query("DELETE FROM fornecedor_produtos WHERE fornecedor_id = ? AND produto_id = ?", [id, produtoId]);
    await registrarLog(conn, req, { tabela: "fornecedor_produtos", registroId: id, operacao: "DELETE", antes });
  });
  res.json({ mensagem: "Produto removido do fornecedor.", fornecedor_id: id, produto_id: produtoId });
});

module.exports = router;
