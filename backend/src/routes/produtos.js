const express = require("express");
const pool = require("../db");
const { comTransacao } = require("../db");
const { ErroHttp } = require("../erros");
const { validar, ESQUEMA_PAGINACAO, paginacao, lerId, montarSet } = require("../validacao");
const { registrarLog } = require("../logs");
const { paraProduto, obterProduto, registrarMovimentacao } = require("../servicos/estoque");

const router = express.Router();
const ORDENAVEIS = ["id", "nome", "quantidade", "peso", "data_cadastro", "categoria", "ultima_entrada", "ultima_saida"];
// vw_estoque + data da última entrada e da última saída de cada produto (NULL = nunca teve)
const PRODUTOS_COM_DATAS = `(
  SELECT v.*,
    (SELECT MAX(m.criado_em) FROM movimentacoes m WHERE m.produto_id = v.id AND m.tipo = 'entrada') AS ultima_entrada,
    (SELECT MAX(m.criado_em) FROM movimentacoes m WHERE m.produto_id = v.id AND m.tipo = 'saida')   AS ultima_saida,
    -- validade (e código) do lote da entrada / saída mais recente que tem lote informado
    (SELECT l.validade FROM movimentacoes m JOIN lotes l ON l.id = m.lote_id WHERE m.produto_id = v.id AND m.tipo = 'entrada' ORDER BY m.criado_em DESC, m.id DESC LIMIT 1) AS validade_entrada,
    (SELECT l.codigo   FROM movimentacoes m JOIN lotes l ON l.id = m.lote_id WHERE m.produto_id = v.id AND m.tipo = 'entrada' ORDER BY m.criado_em DESC, m.id DESC LIMIT 1) AS lote_entrada,
    (SELECT l.validade FROM movimentacoes m JOIN lotes l ON l.id = m.lote_id WHERE m.produto_id = v.id AND m.tipo = 'saida'   ORDER BY m.criado_em DESC, m.id DESC LIMIT 1) AS validade_saida,
    (SELECT l.codigo   FROM movimentacoes m JOIN lotes l ON l.id = m.lote_id WHERE m.produto_id = v.id AND m.tipo = 'saida'   ORDER BY m.criado_em DESC, m.id DESC LIMIT 1) AS lote_saida,
    -- próxima validade a vencer entre os lotes já recebidos (se todos já venceram, a mais recente)
    (SELECT COALESCE(MIN(CASE WHEN l.validade >= CURRENT_DATE THEN l.validade END), MAX(l.validade))
       FROM lotes l WHERE l.produto_id = v.id AND l.data_chegada IS NOT NULL) AS validade_proxima
  FROM vw_estoque v) t`;
const SLUG = /^[a-z0-9_-]{1,30}$/;

const ESQUEMA_PRODUTO = {
  nome: { tipo: "texto", max: 100, obrigatorio: true },
  EAN: { tipo: "ean", obrigatorio: true },
  categoria: { tipo: "texto", max: 30, obrigatorio: true }, // slug: acougue, mercearia, frios, padaria, bebidas
  unidade: { tipo: "enum", valores: ["un", "kg"] },     // un = unidades, kg = quilos (itens fracionados)
  peso: { tipo: "decimal", anulavel: true },                // kg por unidade
  descricao: { tipo: "texto", max: 255, anulavel: true },
  estoque_minimo: { tipo: "decimal" },
};

async function idDaCategoria(conn, slug) {
  const [[c]] = await conn.query("SELECT id FROM categorias WHERE slug = ?", [slug.toLowerCase()]);
  if (!c) throw new ErroHttp(400, "Dados inválidos.", [`categoria: "${slug}" não existe.`]);
  return c.id;
}

// GET /api/produtos?busca=&categoria=acougue,frios&estoque_baixo=true&origem=app&movimento=entrada|saida&ordenar=nome&direcao=asc&limite=&pagina=
// movimento=entrada → só produtos que já deram entrada; movimento=saida → só os que já saíram de verdade.
router.get("/", async (req, res) => {
  const q = validar(req.query, {
    busca: { tipo: "texto", max: 100 },
    categoria: { tipo: "lista", padrao: SLUG },
    estoque_baixo: { tipo: "bool" },
    origem: { tipo: "enum", valores: ["site", "app"] },
    movimento: { tipo: "enum", valores: ["entrada", "saida"] },
    ordenar: { tipo: "enum", valores: ORDENAVEIS },
    direcao: { tipo: "enum", valores: ["asc", "desc"] },
    ...ESQUEMA_PAGINACAO,
  });
  const { limite, pagina, offset } = paginacao(q);

  const cond = [];
  const params = [];
  if (q.busca) {
    const like = `%${q.busca.replace(/[\\%_]/g, "\\$&")}%`;
    cond.push("(nome LIKE ? OR EAN LIKE ?)");
    params.push(like, like);
  }
  if (q.categoria) { cond.push("categoria IN (?)"); params.push(q.categoria); }
  if (q.estoque_baixo !== undefined) cond.push(`estoque_baixo = ${q.estoque_baixo ? 1 : 0}`);
  if (q.origem) { cond.push("origem = ?"); params.push(q.origem); }
  if (q.movimento === "entrada") cond.push("ultima_entrada IS NOT NULL");
  if (q.movimento === "saida") cond.push("ultima_saida IS NOT NULL");
  const where = cond.length ? `WHERE ${cond.join(" AND ")}` : "";

  const [dados] = await pool.query(
    `SELECT * FROM ${PRODUTOS_COM_DATAS} ${where} ORDER BY ${q.ordenar ?? "nome"} ${(q.direcao ?? "asc").toUpperCase()}, id LIMIT ? OFFSET ?`,
    [...params, limite, offset]);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM ${PRODUTOS_COM_DATAS} ${where}`, params);
  res.json({ total, pagina, limite, dados: dados.map(paraProduto) });
});

// GET /api/produtos/ean/:ean → consulta pelo código de barras (usado pelo app)
router.get("/ean/:ean", async (req, res) => {
  const { EAN } = validar({ EAN: req.params.ean }, { EAN: { tipo: "ean", obrigatorio: true } });
  const [[p]] = await pool.query("SELECT * FROM vw_estoque WHERE EAN = ?", [EAN]);
  if (!p) throw new ErroHttp(404, "Produto não encontrado.");
  res.json(paraProduto(p));
});

// GET /api/produtos/:id → produto + lotes + fornecedores (com valores)
router.get("/:id", async (req, res) => {
  const id = lerId(req.params.id);
  const produto = await obterProduto(pool, id);
  if (!produto) throw new ErroHttp(404, "Produto não encontrado.");
  const [lotes] = await pool.query(
    `SELECT id, codigo, quantidade, fornecedor_id, data_prevista, data_chegada, validade,
            IF(data_chegada IS NULL, 'pendente', 'recebido') AS status
       FROM lotes WHERE produto_id = ? ORDER BY id DESC`, [id]);
  const [fornecedores] = await pool.query(
    `SELECT f.id, f.nome, f.telefone, fp.valor FROM fornecedor_produtos fp
       JOIN fornecedores f ON f.id = fp.fornecedor_id WHERE fp.produto_id = ? ORDER BY f.nome`, [id]);
  res.json({ ...produto, lotes, fornecedores });
});

// POST /api/produtos  (site e app)
// { nome, EAN, categoria, unidade?, peso?, descricao?, estoque_minimo?, data_cadastro?,
//   quantidade?: saldo inicial, lote?: { codigo, validade?, fornecedor_id?, preco_custo? } }
router.post("/", async (req, res) => {
  const d = validar(req.body, { ...ESQUEMA_PRODUTO, data_cadastro: { tipo: "data" }, quantidade: { tipo: "decimal" } });
  const corpo = req.body && typeof req.body === "object" ? req.body : {};
  const lote = corpo.lote === undefined ? null : validar(corpo.lote, {
    codigo: { tipo: "texto", max: 30, obrigatorio: true },
    validade: { tipo: "data" },
    fornecedor_id: { tipo: "inteiro", min: 1 },
    preco_custo: { tipo: "decimal", casas: 2 },
    valor_unitario: { tipo: "decimal", casas: 2 }, // nome antigo de preco_custo
  });
  if (lote && !(d.quantidade > 0)) {
    throw new ErroHttp(400, "Dados inválidos.", ["quantidade: informe a quantidade inicial (maior que 0) ao cadastrar um lote."]);
  }

  const criado = await comTransacao(async (conn) => {
    const colunas = {
      nome: d.nome, EAN: d.EAN, categoria_id: await idDaCategoria(conn, d.categoria), unidade: d.unidade ?? "un",
      peso: d.peso ?? null, descricao: d.descricao ?? null, estoque_minimo: d.estoque_minimo ?? 0,
      origem: req.origem, criado_por: req.usuario.id,
    };
    if (d.data_cadastro) colunas.data_cadastro = d.data_cadastro; // senão vale o DEFAULT (hoje)
    const nomes = Object.keys(colunas);
    const [ins] = await conn.query(
      `INSERT INTO produtos (${nomes.join(", ")}) VALUES (${nomes.map(() => "?").join(", ")})`, nomes.map((n) => colunas[n]));
    const id = ins.insertId;

    if (d.quantidade > 0) {
      let loteId = null;
      if (lote) {
        const [l] = await conn.query(
          `INSERT INTO lotes (produto_id, fornecedor_id, codigo, quantidade, data_prevista, data_chegada, validade)
           VALUES (?, ?, ?, ?, CURRENT_DATE, CURRENT_DATE, ?)`,
          [id, lote.fornecedor_id ?? null, lote.codigo, d.quantidade, lote.validade ?? null]);
        loteId = l.insertId;
        const [[linhaLote]] = await conn.query("SELECT * FROM lotes WHERE id = ?", [loteId]);
        await registrarLog(conn, req, { tabela: "lotes", registroId: loteId, operacao: "INSERT", depois: linhaLote });
      }
      await registrarMovimentacao(conn, req, {
        produto_id: id, tipo: "entrada", quantidade: d.quantidade, preco_custo: lote?.preco_custo ?? lote?.valor_unitario,
        lote_id: loteId, fornecedor_id: lote?.fornecedor_id, observacao: "Cadastro do produto",
      });
    }
    const [[linha]] = await conn.query("SELECT * FROM produtos WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "produtos", registroId: id, operacao: "INSERT", depois: linha });
    return obterProduto(conn, id);
  });
  res.status(201).json(criado);
});

// PATCH/PUT /api/produtos/:id  (o saldo NÃO muda aqui, só por movimentações)
async function atualizar(req, res) {
  const id = lerId(req.params.id);
  const d = validar(req.body, ESQUEMA_PRODUTO, { parcial: true });
  if (!Object.keys(d).length) throw new ErroHttp(400, "Dados inválidos.", ["Envie ao menos um campo para atualizar."]);

  const produto = await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM produtos WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Produto não encontrado.");
    if (d.categoria !== undefined) { d.categoria_id = await idDaCategoria(conn, d.categoria); delete d.categoria; }
    const set = montarSet(d);
    await conn.query(`UPDATE produtos SET ${set.sql} WHERE id = ?`, [...set.valores, id]);
    const [[depois]] = await conn.query("SELECT * FROM produtos WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "produtos", registroId: id, operacao: "UPDATE", antes, depois });
    return obterProduto(conn, id);
  });
  res.json(produto);
}
router.patch("/:id", atualizar);
router.put("/:id", atualizar);

// DELETE /api/produtos/:id  (recusado se já houver movimentações ou lotes)
router.delete("/:id", async (req, res) => {
  const id = lerId(req.params.id);
  await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM produtos WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Produto não encontrado.");
    await conn.query("DELETE FROM produtos WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "produtos", registroId: id, operacao: "DELETE", antes });
  });
  res.json({ mensagem: "Produto removido.", id });
});

module.exports = router;
