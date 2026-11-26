const express = require("express");
const pool = require("../db");
const { validar, ESQUEMA_PAGINACAO, paginacao } = require("../validacao");

const router = express.Router();
// MySQL devolve JSON já convertido; MariaDB devolve texto.
const lerJson = (v) => (typeof v === "string" ? JSON.parse(v) : v);

// GET /api/logs?tabela=&operacao=&usuario_id=&registro_id=&limite=&pagina=
router.get("/", async (req, res) => {
  const q = validar(req.query, {
    tabela: { tipo: "texto", max: 50 },
    operacao: { tipo: "enum", valores: ["INSERT", "UPDATE", "DELETE"] },
    usuario_id: { tipo: "inteiro", min: 1 },
    registro_id: { tipo: "inteiro", min: 1 },
    ...ESQUEMA_PAGINACAO,
  });
  const { limite, pagina, offset } = paginacao(q);
  const cond = [];
  const params = [];
  for (const [campo, coluna] of [["tabela", "l.tabela"], ["operacao", "l.operacao"], ["usuario_id", "l.usuario_id"], ["registro_id", "l.registro_id"]]) {
    if (q[campo] !== undefined) { cond.push(`${coluna} = ?`); params.push(q[campo]); }
  }
  const where = cond.length ? `WHERE ${cond.join(" AND ")}` : "";
  const [linhas] = await pool.query(
    `SELECT l.id, l.criado_em, l.operacao, l.tabela, l.registro_id, l.origem, l.usuario_id, u.usuario,
            l.dados_antes, l.dados_depois
       FROM logs_operacoes l LEFT JOIN usuarios u ON u.id = l.usuario_id
       ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?`, [...params, limite, offset]);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM logs_operacoes l ${where}`, params);
  res.json({ total, pagina, limite,
    dados: linhas.map((l) => ({ ...l, dados_antes: lerJson(l.dados_antes), dados_depois: lerJson(l.dados_depois) })) });
});

module.exports = router;
