const express = require("express");
const pool = require("../db");
const { comTransacao } = require("../db");
const { ErroHttp } = require("../erros");
const { validar, lerId, montarSet } = require("../validacao");
const { registrarLog } = require("../logs");

const router = express.Router();
const ESQUEMA = {
  tipo: { tipo: "enum", valores: ["balanco", "contagem"] },
  descricao: { tipo: "texto", max: 255, obrigatorio: true },
  data_prevista: { tipo: "data", obrigatorio: true },
};

// GET /api/balancos → { anteriores, em_andamento, futuros }  (tela "Balanço de estoque")
router.get("/", async (req, res) => {
  const [linhas] = await pool.query("SELECT * FROM balancos ORDER BY data_prevista, id");
  res.json({
    anteriores: linhas.filter((b) => b.status === "concluido").reverse(),
    em_andamento: linhas.filter((b) => b.status === "em_andamento"),
    futuros: linhas.filter((b) => b.status === "futuro"),
  });
});

router.get("/:id", async (req, res) => {
  const [[b]] = await pool.query("SELECT * FROM balancos WHERE id = ?", [lerId(req.params.id)]);
  if (!b) throw new ErroHttp(404, "Balanço não encontrado.");
  res.json(b);
});

router.post("/", async (req, res) => {
  const d = validar(req.body, ESQUEMA);
  const balanco = await comTransacao(async (conn) => {
    const [ins] = await conn.query("INSERT INTO balancos (tipo, descricao, data_prevista, criado_por) VALUES (?, ?, ?, ?)",
      [d.tipo ?? "balanco", d.descricao, d.data_prevista, req.usuario.id]);
    const [[linha]] = await conn.query("SELECT * FROM balancos WHERE id = ?", [ins.insertId]);
    await registrarLog(conn, req, { tabela: "balancos", registroId: ins.insertId, operacao: "INSERT", depois: linha });
    return linha;
  });
  res.status(201).json(balanco);
});

async function atualizar(req, res) {
  const id = lerId(req.params.id);
  const d = validar(req.body, ESQUEMA, { parcial: true });
  if (!Object.keys(d).length) throw new ErroHttp(400, "Dados inválidos.", ["Envie ao menos um campo para atualizar."]);
  const balanco = await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM balancos WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Balanço não encontrado.");
    if (antes.status === "concluido") throw new ErroHttp(409, "Balanço concluído não pode ser alterado.");
    const set = montarSet(d);
    await conn.query(`UPDATE balancos SET ${set.sql} WHERE id = ?`, [...set.valores, id]);
    const [[depois]] = await conn.query("SELECT * FROM balancos WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "balancos", registroId: id, operacao: "UPDATE", antes, depois });
    return depois;
  });
  res.json(balanco);
}
router.patch("/:id", atualizar);
router.put("/:id", atualizar);

// POST /api/balancos/:id/iniciar (futuro → em andamento)  |  /concluir (em andamento → concluído)
function transicao(de, para, campoData, mensagemErro) {
  return async (req, res) => {
    const id = lerId(req.params.id);
    const balanco = await comTransacao(async (conn) => {
      const [[antes]] = await conn.query("SELECT * FROM balancos WHERE id = ? FOR UPDATE", [id]);
      if (!antes) throw new ErroHttp(404, "Balanço não encontrado.");
      if (antes.status !== de) throw new ErroHttp(409, mensagemErro);
      await conn.query(`UPDATE balancos SET status = ?, ${campoData} = NOW() WHERE id = ?`, [para, id]);
      const [[depois]] = await conn.query("SELECT * FROM balancos WHERE id = ?", [id]);
      await registrarLog(conn, req, { tabela: "balancos", registroId: id, operacao: "UPDATE", antes, depois });
      return depois;
    });
    res.json(balanco);
  };
}
router.post("/:id/iniciar", transicao("futuro", "em_andamento", "iniciado_em", "Só é possível iniciar um balanço futuro."));
router.post("/:id/concluir", transicao("em_andamento", "concluido", "concluido_em", "Só é possível concluir um balanço em andamento."));

router.delete("/:id", async (req, res) => {
  const id = lerId(req.params.id);
  await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM balancos WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Balanço não encontrado.");
    if (antes.status !== "futuro") throw new ErroHttp(409, "Só é possível excluir balanços futuros.");
    await conn.query("DELETE FROM balancos WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "balancos", registroId: id, operacao: "DELETE", antes });
  });
  res.json({ mensagem: "Balanço removido.", id });
});

module.exports = router;
