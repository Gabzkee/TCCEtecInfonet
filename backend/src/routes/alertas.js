const express = require("express");
const pool = require("../db");
const router = express.Router();

// GET /api/alertas → ícones de alerta/notificação: estoque baixo e lotes atrasados
router.get("/", async (req, res) => {
  const [estoqueBaixo] = await pool.query(
    "SELECT id, nome, EAN, categoria, categoria_nome, unidade, quantidade, estoque_minimo FROM vw_estoque WHERE estoque_baixo = 1 ORDER BY nome");
  const [lotesAtrasados] = await pool.query(
    `SELECT l.id, l.codigo, p.nome AS produto, p.EAN, p.unidade, l.quantidade, l.data_prevista
       FROM lotes l JOIN produtos p ON p.id = l.produto_id
      WHERE l.data_chegada IS NULL AND l.data_prevista < CURRENT_DATE ORDER BY l.data_prevista`);
  res.json({ total: estoqueBaixo.length + lotesAtrasados.length, estoque_baixo: estoqueBaixo, lotes_atrasados: lotesAtrasados });
});

module.exports = router;
