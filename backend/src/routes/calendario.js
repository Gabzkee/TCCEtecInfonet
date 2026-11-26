const express = require("express");
const pool = require("../db");
const { validar } = require("../validacao");

const router = express.Router();

// GET /api/calendario?ano=2026 → [{ data, tipo, descricao }]
// Vem dos lotes (chegadas) e dos balanços/contagens. Os valores de "tipo" são os que o
// Calendario.js usa para colorir: "ChegadaLote", "balanco" e "Contagem".
router.get("/", async (req, res) => {
  const q = validar(req.query, { ano: { tipo: "inteiro", min: 2000, max: 2100 } });
  const ano = q.ano ?? new Date().getFullYear();
  const inicio = `${ano}-01-01`;
  const fim = `${ano}-12-31`;
  const [eventos] = await pool.query(
    `SELECT COALESCE(l.data_chegada, l.data_prevista) AS data, 'ChegadaLote' AS tipo,
            CONCAT(IF(l.data_chegada IS NULL, 'Previsão de chegada do lote ', 'Chegada do lote '), l.codigo, ' (', p.nome, ').') AS descricao
       FROM lotes l JOIN produtos p ON p.id = l.produto_id
      WHERE COALESCE(l.data_chegada, l.data_prevista) BETWEEN ? AND ?
     UNION ALL
     SELECT b.data_prevista, IF(b.tipo = 'balanco', 'balanco', 'Contagem'), b.descricao
       FROM balancos b WHERE b.data_prevista BETWEEN ? AND ?
     ORDER BY data, tipo`, [inicio, fim, inicio, fim]);
  res.json(eventos);
});

module.exports = router;
