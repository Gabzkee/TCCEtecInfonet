const express = require("express");
const pool = require("../db");
const { validar, ESQUEMA_PAGINACAO, paginacao } = require("../validacao");
const { paraProduto } = require("../servicos/estoque");

const router = express.Router();

async function resumoMovimentacoes(origemProduto) {
  // Itens em unidades e itens em kg são somados separados (não faz sentido somar unidade com quilo).
  const [linhas] = await pool.query(
    `SELECT m.tipo, COUNT(*) AS movimentacoes,
            COALESCE(SUM(CASE WHEN p.unidade = 'kg' THEN 0 ELSE m.quantidade END), 0) AS unidades,
            COALESCE(SUM(CASE WHEN p.unidade = 'kg' THEN m.quantidade ELSE 0 END), 0) AS kg
       FROM movimentacoes m JOIN produtos p ON p.id = m.produto_id
       ${origemProduto ? "WHERE p.origem = ?" : ""} GROUP BY m.tipo`, origemProduto ? [origemProduto] : []);
  const pegar = (t) => linhas.find((l) => l.tipo === t) || { movimentacoes: 0, unidades: 0, kg: 0 };
  const e = pegar("entrada");
  const s = pegar("saida");
  return {
    entradas: { movimentacoes: e.movimentacoes, unidades: e.unidades, kg: e.kg },
    saidas: { movimentacoes: s.movimentacoes, unidades: s.unidades, kg: s.kg },
    saldo: { unidades: Number((e.unidades - s.unidades).toFixed(3)), kg: Number((e.kg - s.kg).toFixed(3)) },
  };
}

async function listaDeProdutos(origem) {
  const [linhas] = await pool.query(
    `SELECT id, nome, categoria, categoria_nome, unidade, peso, quantidade, estoque_baixo
       FROM vw_estoque ${origem ? "WHERE origem = ?" : ""} ORDER BY nome`, origem ? [origem] : []);
  return linhas.map(paraProduto);
}

// GET /api/relatorios/gerais → tela "Relatórios Gerais"
router.get("/gerais", async (req, res) => {
  const produtos = await listaDeProdutos();
  res.json({
    produtos_cadastrados: produtos.length,
    estoque_baixo: produtos.filter((p) => p.estoque_baixo).length,
    ...(await resumoMovimentacoes()),
    produtos,
  });
});

// GET /api/relatorios/app → "Desempenho App / Cadastros App" (produtos cadastrados pelo aplicativo)
router.get("/app", async (req, res) => {
  const produtos = await listaDeProdutos("app");
  const { entradas } = await resumoMovimentacoes("app");
  const [porDia] = await pool.query(
    "SELECT data_cadastro AS data, COUNT(*) AS quantidade FROM produtos WHERE origem = 'app' GROUP BY data_cadastro ORDER BY data_cadastro");
  res.json({ produtos_cadastrados: produtos.length, entradas, cadastros_por_dia: porDia, produtos });
});

// GET /api/relatorios/inventario → tela "Relatório de inventário"
router.get("/inventario", async (req, res) => {
  const [linhas] = await pool.query(
    `SELECT p.id, p.nome, c.slug AS categoria, c.nome AS categoria_nome, p.unidade, p.peso, p.quantidade,
            COALESCE(SUM(CASE WHEN m.tipo = 'entrada' THEN m.quantidade END), 0) AS entradas,
            COALESCE(SUM(CASE WHEN m.tipo = 'saida' THEN m.quantidade END), 0) AS saidas,
            MAX(m.criado_em) AS ultima_movimentacao
       FROM produtos p
       JOIN categorias c ON c.id = p.categoria_id
       LEFT JOIN movimentacoes m ON m.produto_id = p.id
      GROUP BY p.id, p.nome, c.slug, c.nome, p.unidade, p.peso, p.quantidade
      ORDER BY p.nome`);
  res.json(linhas);
});

// GET /api/relatorios/analise-geral?transacao=&busca=&categoria=acougue,frios&dias=3&limite=&pagina=
// → tela "Análise geral" e impressão do relatório de inventário (dias = movimentações dos últimos N dias)
router.get("/analise-geral", async (req, res) => {
  const q = validar(req.query, {
    transacao: { tipo: "enum", valores: ["entrada", "saida"] },
    busca: { tipo: "texto", max: 100 },
    categoria: { tipo: "lista", padrao: /^[a-z0-9_-]{1,30}$/ },
    dias: { tipo: "inteiro", min: 1, max: 365 },
    ...ESQUEMA_PAGINACAO,
  });
  const { limite, pagina, offset } = paginacao(q);
  const cond = [];
  const params = [];
  if (q.categoria) { cond.push("categoria IN (?)"); params.push(q.categoria); }
  if (q.dias) { cond.push("criado_em >= DATE_SUB(NOW(), INTERVAL ? DAY)"); params.push(q.dias); }
  if (q.transacao) { cond.push("transacao = ?"); params.push(q.transacao); }
  if (q.busca) {
    const like = `%${q.busca.replace(/[\\%_]/g, "\\$&")}%`;
    cond.push("(produto LIKE ? OR codigo LIKE ? OR lote LIKE ? OR fornecedor LIKE ? OR categoria_nome LIKE ?)");
    params.push(like, like, like, like, like);
  }
  const where = cond.length ? `WHERE ${cond.join(" AND ")}` : "";
  const [dados] = await pool.query(
    `SELECT * FROM vw_analise_geral ${where} ORDER BY criado_em DESC, movimentacao_id DESC LIMIT ? OFFSET ?`, [...params, limite, offset]);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM vw_analise_geral ${where}`, params);
  res.json({ total, pagina, limite, dados });
});

module.exports = router;
