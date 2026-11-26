// Registra INSERT/UPDATE/DELETE em logs_operacoes usando a MESMA conexão (transação) da operação:
// se a operação for desfeita, o log também é.
async function registrarLog(conn, req, { tabela, registroId, operacao, antes = null, depois = null }) {
  await conn.query(
    `INSERT INTO logs_operacoes (usuario_id, origem, tabela, registro_id, operacao, dados_antes, dados_depois)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [req.usuario ? req.usuario.id : null, req.origem, tabela, registroId, operacao,
     antes ? JSON.stringify(antes) : null, depois ? JSON.stringify(depois) : null]);
}
module.exports = { registrarLog };
