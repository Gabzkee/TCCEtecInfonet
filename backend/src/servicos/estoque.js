const { ErroHttp } = require("../erros");
const { registrarLog } = require("../logs");

const paraProduto = (p) => ({ ...p, estoque_baixo: Boolean(p.estoque_baixo) });

async function obterProduto(conn, id) {
  const [[p]] = await conn.query("SELECT * FROM vw_estoque WHERE id = ?", [id]);
  return p ? paraProduto(p) : null;
}

// Registra uma entrada ou saída e atualiza o saldo do produto, tudo na transação "conn".
// d: { produto_id, tipo, quantidade, preco_custo? (só entrada), preco_venda? (só saída), lote_id?, fornecedor_id?, observacao? }
async function registrarMovimentacao(conn, req, d) {
  if (d.tipo === "entrada" && d.preco_venda != null) throw new ErroHttp(400, "Dados inválidos.", ["preco_venda: só vale para saídas (use preco_custo na entrada)."]);
  if (d.tipo === "saida" && d.preco_custo != null) throw new ErroHttp(400, "Dados inválidos.", ["preco_custo: só vale para entradas (use preco_venda na saída)."]);
  // Trava a linha do produto: duas saídas simultâneas não passam do saldo.
  const [[produto]] = await conn.query("SELECT id, nome, unidade FROM produtos WHERE id = ? FOR UPDATE", [d.produto_id]);
  if (!produto) throw new ErroHttp(404, "Produto não encontrado.");
  if (produto.unidade === "un" && !Number.isInteger(d.quantidade)) {
    throw new ErroHttp(400, "Dados inválidos.", ["quantidade: este produto é contado em unidades, use um número inteiro."]);
  }

  if (d.lote_id != null) {
    const [[lote]] = await conn.query("SELECT id FROM lotes WHERE id = ? AND produto_id = ?", [d.lote_id, d.produto_id]);
    if (!lote) throw new ErroHttp(400, "Dados inválidos.", ["lote_id: o lote não existe ou pertence a outro produto."]);
  }

  const [upd] = d.tipo === "entrada"
    ? await conn.query("UPDATE produtos SET quantidade = quantidade + ? WHERE id = ?", [d.quantidade, d.produto_id])
    : await conn.query("UPDATE produtos SET quantidade = quantidade - ? WHERE id = ? AND quantidade >= ?", [d.quantidade, d.produto_id, d.quantidade]);

  if (upd.affectedRows === 0) {
    const [[atual]] = await conn.query("SELECT quantidade FROM produtos WHERE id = ?", [d.produto_id]);
    throw new ErroHttp(409, "Estoque insuficiente para esta saída.", [`Disponível: ${atual.quantidade} ${produto.unidade === "kg" ? "kg" : "unidades"}.`]);
  }

  const [ins] = await conn.query(
    `INSERT INTO movimentacoes (produto_id, tipo, quantidade, preco_custo, preco_venda, lote_id, fornecedor_id, usuario_id, origem, observacao)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.produto_id, d.tipo, d.quantidade, d.preco_custo ?? null, d.preco_venda ?? null, d.lote_id ?? null, d.fornecedor_id ?? null,
     req.usuario?.id ?? null, req.origem, d.observacao ?? null]);
  const [[movimentacao]] = await conn.query("SELECT * FROM movimentacoes WHERE id = ?", [ins.insertId]);
  await registrarLog(conn, req, { tabela: "movimentacoes", registroId: ins.insertId, operacao: "INSERT", depois: movimentacao });

  const [[saldo]] = await conn.query("SELECT quantidade FROM produtos WHERE id = ?", [d.produto_id]);
  return { movimentacao, produto: { id: produto.id, nome: produto.nome, unidade: produto.unidade, quantidade: saldo.quantidade } };
}

module.exports = { paraProduto, obterProduto, registrarMovimentacao };
