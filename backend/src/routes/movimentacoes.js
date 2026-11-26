const express = require("express");
const pool = require("../db");
const { comTransacao } = require("../db");
const { ErroHttp } = require("../erros");
const { validar, ESQUEMA_PAGINACAO, paginacao } = require("../validacao");
const { registrarMovimentacao } = require("../servicos/estoque");

const router = express.Router();

// GET /api/movimentacoes?tipo=entrada|saida&produto_id=&origem=&de=AAAA-MM-DD&ate=AAAA-MM-DD&limite=&pagina=
// → tela "Histórico de movimentações"
router.get("/", async (req, res) => {
  const q = validar(req.query, {
    tipo: { tipo: "enum", valores: ["entrada", "saida"] },
    produto_id: { tipo: "inteiro", min: 1 },
    origem: { tipo: "enum", valores: ["site", "app"] },
    de: { tipo: "data" },
    ate: { tipo: "data" },
    ...ESQUEMA_PAGINACAO,
  });
  const { limite, pagina, offset } = paginacao(q);
  const cond = [];
  const params = [];
  if (q.tipo) { cond.push("m.tipo = ?"); params.push(q.tipo); }
  if (q.produto_id) { cond.push("m.produto_id = ?"); params.push(q.produto_id); }
  if (q.origem) { cond.push("m.origem = ?"); params.push(q.origem); }
  if (q.de) { cond.push("m.criado_em >= ?"); params.push(q.de); }
  if (q.ate) { cond.push("m.criado_em < DATE_ADD(?, INTERVAL 1 DAY)"); params.push(q.ate); }
  const where = cond.length ? `WHERE ${cond.join(" AND ")}` : "";

  const [dados] = await pool.query(
    `SELECT m.id, m.produto_id, p.nome AS produto, p.unidade, m.tipo, m.quantidade, m.preco_custo, m.preco_venda,
            m.lote_id, l.codigo AS lote, l.validade, m.fornecedor_id, f.nome AS fornecedor,
            m.origem, m.observacao, u.nome AS usuario, m.criado_em
       FROM movimentacoes m
       JOIN produtos p ON p.id = m.produto_id
       LEFT JOIN lotes l ON l.id = m.lote_id
       LEFT JOIN fornecedores f ON f.id = m.fornecedor_id
       LEFT JOIN usuarios u ON u.id = m.usuario_id
       ${where}
      ORDER BY m.criado_em DESC, m.id DESC LIMIT ? OFFSET ?`, [...params, limite, offset]);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM movimentacoes m ${where}`, params);
  res.json({ total, pagina, limite, dados });
});

// POST /api/movimentacoes → "Entrada de produtos" / "Saída de produtos" (e o app)
// { produto_id OU EAN, tipo: "entrada"|"saida", quantidade, preco_custo? (entrada), preco_venda? (saída), lote_id?, fornecedor_id?, observacao? }
router.post("/", async (req, res) => {
  const d = validar(req.body, {
    produto_id: { tipo: "inteiro", min: 1 },
    EAN: { tipo: "ean" },
    tipo: { tipo: "enum", valores: ["entrada", "saida"], obrigatorio: true },
    quantidade: { tipo: "decimal", positivo: true, obrigatorio: true },
    preco_custo: { tipo: "decimal", casas: 2, anulavel: true },
    preco_venda: { tipo: "decimal", casas: 2, anulavel: true },
    valor_unitario: { tipo: "decimal", casas: 2, anulavel: true }, // nome antigo: vira custo (entrada) ou venda (saída)
    lote_id: { tipo: "inteiro", min: 1, anulavel: true },
    fornecedor_id: { tipo: "inteiro", min: 1, anulavel: true },
    observacao: { tipo: "texto", max: 255, anulavel: true },
  });
  if (d.valor_unitario !== undefined) {
    const campo = d.tipo === "entrada" ? "preco_custo" : "preco_venda";
    if (d[campo] === undefined) d[campo] = d.valor_unitario;
    delete d.valor_unitario;
  }
  if (d.produto_id === undefined && d.EAN === undefined) throw new ErroHttp(400, "Dados inválidos.", ["Informe produto_id ou EAN."]);

  const resultado = await comTransacao(async (conn) => {
    if (d.produto_id === undefined) {
      const [[p]] = await conn.query("SELECT id FROM produtos WHERE EAN = ?", [d.EAN]);
      if (!p) throw new ErroHttp(404, "Produto não encontrado para este EAN.");
      d.produto_id = p.id;
    }
    return registrarMovimentacao(conn, req, d);
  });
  res.status(201).json(resultado);
});

module.exports = router;
