const express = require("express");
const pool = require("../db");
const router = express.Router();

// GET /api/notificacoes → { nao_lidas, itens }  (sino de notificações, estilo "não lido")
// As notificações são o que aconteceu no sistema: entradas, saídas e produtos cadastrados,
// com a data em que foi feito. "Lida" = aconteceu antes da última vez que este usuário abriu o sino.
router.get("/", async (req, res) => {
  const [[{ lidas_em: lidasEm }]] = await pool.query("SELECT notificacoes_lidas_em AS lidas_em FROM usuarios WHERE id = ?", [req.usuario.id]);
  const marco = lidasEm ?? "1970-01-02 00:00:00";

  const [itens] = await pool.query(
    `(SELECT 'movimentacao' AS item, m.id, m.tipo, p.nome AS produto, p.unidade, m.quantidade, m.criado_em, u.nome AS usuario
        FROM movimentacoes m JOIN produtos p ON p.id = m.produto_id LEFT JOIN usuarios u ON u.id = m.usuario_id)
     UNION ALL
     (SELECT 'produto', p.id, 'cadastro', p.nome, p.unidade, NULL, p.criado_em, u.nome
        FROM produtos p LEFT JOIN usuarios u ON u.id = p.criado_por)
     ORDER BY criado_em DESC LIMIT 30`);
  const [[{ n }]] = await pool.query(
    "SELECT (SELECT COUNT(*) FROM movimentacoes WHERE criado_em > ?) + (SELECT COUNT(*) FROM produtos WHERE criado_em > ?) AS n", [marco, marco]);

  res.json({ nao_lidas: Number(n), itens: itens.map((i) => ({ ...i, lida: lidasEm !== null && i.criado_em <= lidasEm })) });
});

// POST /api/notificacoes/lidas → marca tudo como visto até agora
router.post("/lidas", async (req, res) => {
  await pool.query("UPDATE usuarios SET notificacoes_lidas_em = NOW() WHERE id = ?", [req.usuario.id]);
  res.json({ nao_lidas: 0 });
});

module.exports = router;
