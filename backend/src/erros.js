// Erro lançado pelos handlers para virar uma resposta HTTP com mensagem clara.
class ErroHttp extends Error {
  constructor(status, mensagem, detalhes) {
    super(mensagem);
    this.status = status;
    this.detalhes = detalhes;
  }
}

function tratarErros(err, req, res, next) {
  if (err instanceof ErroHttp) {
    const corpo = { erro: err.message };
    if (err.detalhes) corpo.detalhes = err.detalhes;
    return res.status(err.status).json(corpo);
  }
  if (err.type === "entity.too.large") return res.status(413).json({ erro: "Arquivo grande demais (máximo 1 MB)." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ erro: "JSON inválido no corpo da requisição." });

  const msg = err.sqlMessage || "";
  switch (err.code) {
    case "ER_DUP_ENTRY":
      if (/uk_produtos_ean/i.test(msg)) return res.status(409).json({ erro: "Já existe um produto com este EAN." });
      if (/uk_lotes_produto_codigo/i.test(msg)) return res.status(409).json({ erro: "Este produto já tem um lote com este código." });
      if (/uk_usuarios_usuario/i.test(msg)) return res.status(409).json({ erro: "Este nome de usuário já existe." });
      return res.status(409).json({ erro: "Já existe um registro com estes dados." });
    case "ER_ROW_IS_REFERENCED_2":
      return res.status(409).json({ erro: "Não é possível excluir: há movimentações, lotes ou outros registros vinculados." });
    case "ER_NO_REFERENCED_ROW_2":
      return res.status(400).json({ erro: "Referência inválida: produto, fornecedor ou lote inexistente." });
    case "ER_WARN_DATA_OUT_OF_RANGE":
    case "ER_DATA_OUT_OF_RANGE":
    case "ER_CONSTRAINT_FAILED":
    case "ER_CHECK_CONSTRAINT_VIOLATED":
      return res.status(422).json({ erro: "Valor recusado pelo banco (fora do limite ou regra violada)." });
    case "ER_NO_SUCH_TABLE":
      return res.status(500).json({ erro: "Tabela não encontrada. Execute o banco.sql (npm run banco)." });
    case "ER_BAD_DB_ERROR":
    case "ER_ACCESS_DENIED_ERROR":
    case "ECONNREFUSED":
    case "PROTOCOL_CONNECTION_LOST":
      return res.status(503).json({ erro: "Banco de dados indisponível." });
  }
  console.error(err);
  res.status(500).json({ erro: "Erro interno do servidor." });
}

module.exports = { ErroHttp, tratarErros };
