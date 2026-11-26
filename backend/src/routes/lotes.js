const express = require("express");
const pool = require("../db");
const { comTransacao } = require("../db");
const { ErroHttp } = require("../erros");
const { validar, ESQUEMA_PAGINACAO, paginacao, lerId, montarSet } = require("../validacao");
const { registrarLog } = require("../logs");
const { registrarMovimentacao } = require("../servicos/estoque");

const router = express.Router();

const SELECT_LOTE = `
  SELECT l.id, l.codigo, l.produto_id, p.nome AS produto, p.unidade, l.fornecedor_id, f.nome AS fornecedor,
         l.quantidade, l.data_prevista, l.data_chegada, l.validade,
         IF(l.data_chegada IS NULL, 'pendente', 'recebido') AS status
    FROM lotes l JOIN produtos p ON p.id = l.produto_id LEFT JOIN fornecedores f ON f.id = l.fornecedor_id`;
async function obterLote(conn, id) {
  const [[l]] = await conn.query(`${SELECT_LOTE} WHERE l.id = ?`, [id]);
  return l || null;
}

// GET /api/lotes?status=pendente|recebido&produto_id=
router.get("/", async (req, res) => {
  const q = validar(req.query, {
    status: { tipo: "enum", valores: ["pendente", "recebido"] },
    produto_id: { tipo: "inteiro", min: 1 },
    ...ESQUEMA_PAGINACAO,
  });
  const { limite, pagina, offset } = paginacao(q);
  const cond = [];
  const params = [];
  if (q.status === "pendente") cond.push("l.data_chegada IS NULL");
  if (q.status === "recebido") cond.push("l.data_chegada IS NOT NULL");
  if (q.produto_id) { cond.push("l.produto_id = ?"); params.push(q.produto_id); }
  const where = cond.length ? `WHERE ${cond.join(" AND ")}` : "";
  const [dados] = await pool.query(`${SELECT_LOTE} ${where} ORDER BY l.id DESC LIMIT ? OFFSET ?`, [...params, limite, offset]);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM lotes l ${where}`, params);
  res.json({ total, pagina, limite, dados });
});

router.get("/:id", async (req, res) => {
  const lote = await obterLote(pool, lerId(req.params.id));
  if (!lote) throw new ErroHttp(404, "Lote não encontrado.");
  res.json(lote);
});

const ESQUEMA_LOTE = {
  produto_id: { tipo: "inteiro", min: 1, obrigatorio: true },
  codigo: { tipo: "texto", max: 30, obrigatorio: true },
  fornecedor_id: { tipo: "inteiro", min: 1, anulavel: true },
  quantidade: { tipo: "decimal", positivo: true, obrigatorio: true },
  data_prevista: { tipo: "data", anulavel: true },
  validade: { tipo: "data", anulavel: true },
};

// POST /api/lotes → cria um lote PREVISTO (aparece no calendário até ser recebido)
router.post("/", async (req, res) => {
  const d = validar(req.body, ESQUEMA_LOTE);
  const lote = await comTransacao(async (conn) => {
    const [ins] = await conn.query(
      "INSERT INTO lotes (produto_id, fornecedor_id, codigo, quantidade, data_prevista, validade) VALUES (?, ?, ?, ?, ?, ?)",
      [d.produto_id, d.fornecedor_id ?? null, d.codigo, d.quantidade, d.data_prevista ?? null, d.validade ?? null]);
    const [[linha]] = await conn.query("SELECT * FROM lotes WHERE id = ?", [ins.insertId]);
    await registrarLog(conn, req, { tabela: "lotes", registroId: ins.insertId, operacao: "INSERT", depois: linha });
    return obterLote(conn, ins.insertId);
  });
  res.status(201).json(lote);
});

// PATCH/PUT /api/lotes/:id → só enquanto o lote está pendente
async function atualizar(req, res) {
  const id = lerId(req.params.id);
  const { produto_id, ...esquema } = ESQUEMA_LOTE; // o produto de um lote não muda
  const d = validar(req.body, esquema, { parcial: true });
  if (!Object.keys(d).length) throw new ErroHttp(400, "Dados inválidos.", ["Envie ao menos um campo para atualizar."]);
  const lote = await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM lotes WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Lote não encontrado.");
    if (antes.data_chegada) throw new ErroHttp(409, "Lote já recebido: não pode mais ser alterado.");
    const set = montarSet(d);
    await conn.query(`UPDATE lotes SET ${set.sql} WHERE id = ?`, [...set.valores, id]);
    const [[depois]] = await conn.query("SELECT * FROM lotes WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "lotes", registroId: id, operacao: "UPDATE", antes, depois });
    return obterLote(conn, id);
  });
  res.json(lote);
}
router.patch("/:id", atualizar);
router.put("/:id", atualizar);

// POST /api/lotes/:id/receber { data_chegada?, preco_custo? }
// Registra a ENTRADA da quantidade do lote no estoque e marca o lote como recebido.
router.post("/:id/receber", async (req, res) => {
  const id = lerId(req.params.id);
  const d = validar(req.body, { data_chegada: { tipo: "data" }, preco_custo: { tipo: "decimal", casas: 2, anulavel: true }, valor_unitario: { tipo: "decimal", casas: 2, anulavel: true } });
  const resultado = await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM lotes WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Lote não encontrado.");
    if (antes.data_chegada) throw new ErroHttp(409, "Este lote já foi recebido.");
    const mov = await registrarMovimentacao(conn, req, {
      produto_id: antes.produto_id, tipo: "entrada", quantidade: antes.quantidade, preco_custo: d.preco_custo ?? d.valor_unitario,
      lote_id: id, fornecedor_id: antes.fornecedor_id, observacao: `Recebimento do lote ${antes.codigo}`,
    });
    await conn.query("UPDATE lotes SET data_chegada = COALESCE(?, CURRENT_DATE) WHERE id = ?", [d.data_chegada ?? null, id]);
    const [[depois]] = await conn.query("SELECT * FROM lotes WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "lotes", registroId: id, operacao: "UPDATE", antes, depois });
    return { lote: await obterLote(conn, id), ...mov };
  });
  res.json(resultado);
});

router.delete("/:id", async (req, res) => {
  const id = lerId(req.params.id);
  await comTransacao(async (conn) => {
    const [[antes]] = await conn.query("SELECT * FROM lotes WHERE id = ? FOR UPDATE", [id]);
    if (!antes) throw new ErroHttp(404, "Lote não encontrado.");
    if (antes.data_chegada) throw new ErroHttp(409, "Lote já recebido: faz parte do histórico e não pode ser excluído.");
    await conn.query("DELETE FROM lotes WHERE id = ?", [id]);
    await registrarLog(conn, req, { tabela: "lotes", registroId: id, operacao: "DELETE", antes });
  });
  res.json({ mensagem: "Lote removido.", id });
});

module.exports = router;
