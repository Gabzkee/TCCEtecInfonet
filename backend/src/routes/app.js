const express = require("express");
const pool = require("../db");
const { comTransacao } = require("../db");
const { ErroHttp } = require("../erros");
const { validar, ESQUEMA_PAGINACAO, paginacao } = require("../validacao");
const { registrarLog } = require("../logs");
const { paraProduto, obterProduto, registrarMovimentacao } = require("../servicos/estoque");

const router = express.Router();
const JANELA_RATE_LIMIT_MS = 15 * 60 * 1000;
const MAX_REQUISICOES = 120;
const requisicoesPorIp = new Map();
let ultimaLimpeza = 0;

function ipDaRedeLocal(endereco) {
  if (!endereco) return false;
  let ip = endereco.toLowerCase().split("%")[0];
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const partes = ip.split(".").map(Number);
    if (partes.some((parte) => parte > 255)) return false;
    return partes[0] === 10
      || partes[0] === 127
      || (partes[0] === 172 && partes[1] >= 16 && partes[1] <= 31)
      || (partes[0] === 192 && partes[1] === 168)
      || (partes[0] === 169 && partes[1] === 254);
  }

  return ip === "::1"
    || /^f[cd][0-9a-f]{2}:/i.test(ip)
    || /^fe[89ab][0-9a-f]:/i.test(ip);
}

function exigirRedeLocal(req, res, next) {
  if (!ipDaRedeLocal(req.socket.remoteAddress)) {
    return res.status(403).json({ erro: "A API do aplicativo só está disponível na rede local." });
  }
  next();
}

function limitarRequisicoes(req, res, next) {
  const agora = Date.now();
  const ip = req.socket.remoteAddress;
  if (agora - ultimaLimpeza >= JANELA_RATE_LIMIT_MS) {
    for (const [chave, limite] of requisicoesPorIp) {
      if (limite.expiraEm <= agora) requisicoesPorIp.delete(chave);
    }
    ultimaLimpeza = agora;
  }

  let limite = requisicoesPorIp.get(ip);
  if (!limite || limite.expiraEm <= agora) {
    limite = { quantidade: 0, expiraEm: agora + JANELA_RATE_LIMIT_MS };
    requisicoesPorIp.set(ip, limite);
  }
  limite.quantidade += 1;
  if (limite.quantidade > MAX_REQUISICOES) {
    res.set("Retry-After", String(Math.ceil((limite.expiraEm - agora) / 1000)));
    return res.status(429).json({ erro: "Limite de requisições excedido. Tente novamente mais tarde." });
  }
  next();
}

router.use((req, res, next) => {
  req.origem = "app";
  next();
});
router.use(exigirRedeLocal, limitarRequisicoes);

// GET /app/produtos?busca=&categoria=&limite=&pagina=
router.get("/produtos", async (req, res) => {
  const q = validar(req.query, {
    busca: { tipo: "texto", max: 100 },
    categoria: { tipo: "lista", padrao: /^[a-z0-9_-]{1,30}$/ },
    ...ESQUEMA_PAGINACAO,
  });
  const { limite, pagina, offset } = paginacao(q);
  const condicoes = [];
  const parametros = [];
  if (q.busca) {
    const like = `%${q.busca.replace(/[\\%_]/g, "\\$&")}%`;
    condicoes.push("(nome LIKE ? OR EAN LIKE ?)");
    parametros.push(like, like);
  }
  if (q.categoria) {
    condicoes.push("categoria IN (?)");
    parametros.push(q.categoria);
  }
  const where = condicoes.length ? `WHERE ${condicoes.join(" AND ")}` : "";
  const [dados] = await pool.query(
    `SELECT * FROM vw_estoque ${where} ORDER BY nome, id LIMIT ? OFFSET ?`,
    [...parametros, limite, offset]);
  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM vw_estoque ${where}`, parametros);
  res.json({ total, pagina, limite, dados: dados.map(paraProduto) });
});

// Consulta pelo EAN para manter o fluxo de leitura/cadastro do aplicativo.
router.get("/produtos/ean/:ean", async (req, res) => {
  const { EAN } = validar({ EAN: req.params.ean }, { EAN: { tipo: "ean", obrigatorio: true } });
  const [[produto]] = await pool.query("SELECT * FROM vw_estoque WHERE EAN = ?", [EAN]);
  if (!produto) throw new ErroHttp(404, "Produto não encontrado.");
  res.json(paraProduto(produto));
});

// POST /app/produtos — não expõe atualização nem exclusão de produtos.
router.post("/produtos", async (req, res) => {
  const dados = validar(req.body, {
    nome: { tipo: "texto", max: 100, obrigatorio: true },
    EAN: { tipo: "ean", obrigatorio: true },
    categoria: { tipo: "texto", max: 30, obrigatorio: true },
    unidade: { tipo: "enum", valores: ["un", "kg"] },
    peso: { tipo: "decimal", max: 9999999.999, anulavel: true },
    descricao: { tipo: "texto", max: 255, anulavel: true },
    estoque_minimo: { tipo: "decimal", max: 999999999.999 },
    quantidade: { tipo: "decimal", max: 999999999.999 },
  });
  if ((dados.unidade ?? "un") === "un" && dados.quantidade !== undefined && !Number.isInteger(dados.quantidade)) {
    throw new ErroHttp(400, "Dados inválidos.", ["quantidade: produtos em unidades devem usar um número inteiro."]);
  }

  const criado = await comTransacao(async (conn) => {
    const [[categoria]] = await conn.query(
      "SELECT id FROM categorias WHERE slug = ?", [dados.categoria.toLowerCase()]);
    if (!categoria) {
      throw new ErroHttp(400, "Dados inválidos.", [`categoria: "${dados.categoria}" não existe.`]);
    }
    const colunas = {
      nome: dados.nome,
      EAN: dados.EAN,
      categoria_id: categoria.id,
      unidade: dados.unidade ?? "un",
      peso: dados.peso ?? null,
      descricao: dados.descricao ?? null,
      estoque_minimo: dados.estoque_minimo ?? 0,
      origem: "app",
      criado_por: null,
    };
    const nomes = Object.keys(colunas);
    const [insercao] = await conn.query(
      `INSERT INTO produtos (${nomes.join(", ")}) VALUES (${nomes.map(() => "?").join(", ")})`,
      nomes.map((nome) => colunas[nome]));
    const id = insercao.insertId;

    if (dados.quantidade > 0) {
      await registrarMovimentacao(conn, req, {
        produto_id: id,
        tipo: "entrada",
        quantidade: dados.quantidade,
        observacao: "Cadastro do produto pelo aplicativo",
      });
    }

    const [[linha]] = await conn.query("SELECT * FROM produtos WHERE id = ?", [id]);
    await registrarLog(conn, req, {
      tabela: "produtos",
      registroId: id,
      operacao: "INSERT",
      depois: linha,
    });
    return obterProduto(conn, id);
  });
  res.status(201).json(criado);
});

// POST /app/movimentacoes — o serviço mantém saldo e histórico na mesma transação.
router.post("/movimentacoes", async (req, res) => {
  const dados = validar(req.body, {
    produto_id: { tipo: "inteiro", min: 1 },
    EAN: { tipo: "ean" },
    tipo: { tipo: "enum", valores: ["entrada", "saida"], obrigatorio: true },
    quantidade: { tipo: "decimal", max: 999999999.999, positivo: true, obrigatorio: true },
    preco_custo: { tipo: "decimal", max: 99999999.99, casas: 2, anulavel: true },
    preco_venda: { tipo: "decimal", max: 99999999.99, casas: 2, anulavel: true },
    lote_id: { tipo: "inteiro", min: 1, anulavel: true },
    fornecedor_id: { tipo: "inteiro", min: 1, anulavel: true },
    observacao: { tipo: "texto", max: 255, anulavel: true },
  });
  if (dados.produto_id === undefined && dados.EAN === undefined) {
    throw new ErroHttp(400, "Dados inválidos.", ["Informe produto_id ou EAN."]);
  }

  const resultado = await comTransacao(async (conn) => {
    if (dados.produto_id === undefined) {
      const [[produto]] = await conn.query("SELECT id FROM produtos WHERE EAN = ?", [dados.EAN]);
      if (!produto) throw new ErroHttp(404, "Produto não encontrado para este EAN.");
      dados.produto_id = produto.id;
    }
    return registrarMovimentacao(conn, req, dados);
  });
  res.status(201).json(resultado);
});

router.get("/categorias", async (req, res) => {
  const [categorias] = await pool.query("SELECT id, slug, nome FROM categorias ORDER BY nome");
  res.json(categorias);
});

router.use((req, res, next) => {
  next(new ErroHttp(404, "Rota do aplicativo não encontrada."));
});

module.exports = router;
