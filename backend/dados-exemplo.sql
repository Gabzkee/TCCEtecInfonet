-- =====================================================================
--  Dados de exemplo – Sistema de Estoque (TCC Etec Infonet)
--  Rode DEPOIS do banco.sql:   npm run banco:exemplo     (ou tudo de novo: npm run banco:recriar)
--
--  Conteúdo:
--    • 1 usuário para entrar no sistema:  usuario123 / 12345678
--    • 7 produtos de 5 setores: itens unitários em UNIDADES e frios/carnes em KG
--    • 6 fornecedores com o valor de cada produto
--    • 9 lotes com data de validade (7 recebidos e 2 previstos: um deles já atrasado)
--    • 16 movimentações de entrada e saída (as saídas indicam de qual lote saíram)
--    • 3 balanços/contagens (anterior, em andamento e futuro)
--
--  As datas são calculadas a partir do DIA EM QUE O SCRIPT RODA (hoje, ontem, daqui a N dias),
--  então o sistema sempre parece "vivo": há movimentações recentes e validades próximas de vencer.
--  Pode rodar de novo sem duplicar (ids fixos). TROQUE a senha do usuário de exemplo antes de usar de verdade.
-- =====================================================================
USE estoque_infonet;
SET NAMES utf8mb4;

-- Usuário de demonstração (senha 12345678, guardada como hash bcrypt)
INSERT IGNORE INTO usuarios (id, nome, usuario, senha_hash) VALUES
    (1, 'Usuário de Demonstração', 'usuario123', '$2b$10$8FOociQUh0JcaW4kWiQsheN7AuQ6/1YPeeF/LZWp1nt2VjD0QhdKy');

-- Fornecedores
INSERT IGNORE INTO fornecedores (id, nome, telefone) VALUES
    (1, 'Distribuidora Doce Vida',   '(11) 4000-0001'),
    (2, 'Frigorífico Bom Corte',     '(11) 4000-0002'),
    (3, 'Moinho Pão Dourado',        '(11) 4000-0003'),
    (4, 'Laticínios Serra Azul',     '(11) 4000-0004'),
    (5, 'Bebidas Brasil Atacado',    '(11) 4000-0005'),
    (6, 'Grãos do Sul Atacado',      '(11) 4000-0006');

-- Produtos (categoria: 1 Açougue, 2 Mercearia, 3 Frios, 4 Padaria, 5 Bebidas)
-- unidade 'un' = unidades (peso = kg de cada unidade); 'kg' = vendido por quilo (peso vazio).
-- O saldo (quantidade) é recalculado no fim deste arquivo.
INSERT IGNORE INTO produtos (id, nome, EAN, categoria_id, unidade, peso, descricao, estoque_minimo, origem, data_cadastro, criado_em) VALUES
    (1, 'Kit Kat 41,5 g', '7891000100103', 2, 'un', 0.042, 'Chocolate ao leite', 2, 'app', DATE_SUB(CURDATE(), INTERVAL 60 DAY), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 60 DAY), '08:00:00')),
    (2, 'Maminha', '7892000200206', 1, 'kg', NULL, 'Maminha resfriada', 5, 'app', DATE_SUB(CURDATE(), INTERVAL 60 DAY), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 60 DAY), '08:00:00')),
    (3, 'Pão francês', '7893000300309', 4, 'un', 0.05, 'Pão de 50 g assado no dia', 10, 'app', DATE_SUB(CURDATE(), INTERVAL 59 DAY), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 59 DAY), '08:00:00')),
    (4, 'Queijo mussarela', '7894000400402', 3, 'kg', NULL, 'Peça de queijo mussarela', 10, 'app', DATE_SUB(CURDATE(), INTERVAL 59 DAY), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 59 DAY), '08:00:00')),
    (5, 'Refrigerante cola 2 L', '7895000500505', 5, 'un', 2.2, 'Garrafa PET 2 litros', 12, 'site', DATE_SUB(CURDATE(), INTERVAL 56 DAY), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 56 DAY), '08:00:00')),
    (6, 'Arroz tipo 1 – 5 kg', '7896000600608', 2, 'un', 5.0, 'Pacote de 5 kg', 10, 'site', DATE_SUB(CURDATE(), INTERVAL 56 DAY), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 56 DAY), '08:00:00')),
    (7, 'Presunto fatiado', '7897000700701', 3, 'kg', NULL, 'Presunto cozido fatiado', 1, 'app', DATE_SUB(CURDATE(), INTERVAL 53 DAY), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 53 DAY), '08:00:00'));

-- Quanto cada fornecedor cobra por cada produto (por unidade ou por kg)
INSERT IGNORE INTO fornecedor_produtos (fornecedor_id, produto_id, valor) VALUES
    (1, 1, 2.50), (2, 2, 42.90), (3, 3, 0.60), (4, 4, 31.00),
    (4, 7, 31.00), (5, 5, 6.90), (6, 6, 24.90);

-- Lotes: data_chegada vazia = ainda previsto (o 103 já passou da data prevista).
-- A validade de cada lote é o que aparece nas telas de Entrada, Saída e Análise geral.
INSERT IGNORE INTO lotes (id, produto_id, fornecedor_id, codigo, quantidade, data_prevista, data_chegada, validade) VALUES
    (1, 1, 1, '101', 20, DATE_SUB(CURDATE(), INTERVAL 30 DAY), DATE_SUB(CURDATE(), INTERVAL 30 DAY), DATE_ADD(CURDATE(), INTERVAL 150 DAY)),
    (2, 4, 4, '102', 60, DATE_SUB(CURDATE(), INTERVAL 26 DAY), DATE_SUB(CURDATE(), INTERVAL 26 DAY), DATE_ADD(CURDATE(), INTERVAL 18 DAY)),
    (3, 2, 2, '103', 10, DATE_SUB(CURDATE(), INTERVAL 3 DAY), NULL, DATE_ADD(CURDATE(), INTERVAL 12 DAY)),
    (4, 3, 3, '104', 50, DATE_ADD(CURDATE(), INTERVAL 20 DAY), NULL, NULL),
    (5, 5, 5, '105', 48, DATE_SUB(CURDATE(), INTERVAL 22 DAY), DATE_SUB(CURDATE(), INTERVAL 22 DAY), DATE_ADD(CURDATE(), INTERVAL 160 DAY)),
    (6, 6, 6, '106', 30, DATE_SUB(CURDATE(), INTERVAL 27 DAY), DATE_SUB(CURDATE(), INTERVAL 27 DAY), DATE_ADD(CURDATE(), INTERVAL 330 DAY)),
    (7, 7, 4, '107', 6, DATE_SUB(CURDATE(), INTERVAL 9 DAY), DATE_SUB(CURDATE(), INTERVAL 9 DAY), DATE_ADD(CURDATE(), INTERVAL 6 DAY)),
    (8, 2, 2, '099', 4, DATE_SUB(CURDATE(), INTERVAL 18 DAY), DATE_SUB(CURDATE(), INTERVAL 18 DAY), DATE_ADD(CURDATE(), INTERVAL 4 DAY)),
    (9, 3, 3, '098', 50, DATE_SUB(CURDATE(), INTERVAL 1 DAY), DATE_SUB(CURDATE(), INTERVAL 1 DAY), DATE_ADD(CURDATE(), INTERVAL 1 DAY));

-- Movimentações: entradas (recebimento) têm PREÇO DE CUSTO; saídas (venda no caixa) têm PREÇO DE VENDA
INSERT IGNORE INTO movimentacoes (id, produto_id, tipo, quantidade, preco_custo, preco_venda, lote_id, fornecedor_id, usuario_id, origem, observacao, criado_em) VALUES
    ( 1, 1, 'entrada', 20, 2.5, NULL, 1, 1, 1, 'app', 'Recebimento do lote 101', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 30 DAY), '09:00:00')),
    ( 2, 1, 'saida', 15, NULL, 4.99, 1, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 20 DAY), '15:30:00')),
    ( 3, 2, 'entrada', 12, 42.9, NULL, 8, 2, 1, 'app', 'Recebimento do lote 099', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 18 DAY), '08:15:00')),
    ( 4, 2, 'saida', 9.5, NULL, 59.9, 8, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 16 DAY), '11:20:00')),
    ( 5, 3, 'entrada', 50, 0.6, NULL, 9, 3, 1, 'app', 'Recebimento do lote 098', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 1 DAY), '06:00:00')),
    ( 6, 3, 'saida', 38, NULL, 1.2, 9, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 1 DAY), '18:00:00')),
    ( 7, 4, 'entrada', 60, 31.0, NULL, 2, 4, 1, 'app', 'Recebimento do lote 102', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 26 DAY), '10:00:00')),
    ( 8, 4, 'saida', 10, NULL, 44.9, 2, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 10 DAY), '16:45:00')),
    ( 9, 5, 'entrada', 48, 6.9, NULL, 5, 5, 1, 'app', 'Recebimento do lote 105', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 22 DAY), '07:30:00')),
    (10, 5, 'saida', 25, NULL, 9.99, 5, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 8 DAY), '17:10:00')),
    (11, 6, 'entrada', 30, 24.9, NULL, 6, 6, 1, 'app', 'Recebimento do lote 106', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 27 DAY), '08:00:00')),
    (12, 6, 'saida', 22, NULL, 32.9, 6, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 5 DAY), '12:40:00')),
    (13, 7, 'entrada', 6, 31.0, NULL, 7, 4, 1, 'app', 'Recebimento do lote 107', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 9 DAY), '09:20:00')),
    (14, 7, 'saida', 3.5, NULL, 44.9, 7, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 2 DAY), '10:05:00')),
    (15, 1, 'saida', 2, NULL, 4.99, 1, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 2 DAY), '15:30:00')),
    (16, 5, 'saida', 5, NULL, 9.99, 5, NULL, 1, 'site', 'Venda no caixa', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 1 DAY), '17:10:00'));

-- Balanços e contagens
INSERT IGNORE INTO balancos (id, tipo, descricao, data_prevista, status, iniciado_em, concluido_em, criado_por) VALUES
    (1, 'balanco',  'Conferência mensal do estoque.', DATE_SUB(CURDATE(), INTERVAL 30 DAY), 'concluido',    TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 30 DAY), '08:00:00'), TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 30 DAY), '17:00:00'), 1),
    (2, 'balanco',  'Conferência mensal do estoque.', CURDATE(), 'em_andamento', TIMESTAMP(DATE_SUB(CURDATE(), INTERVAL 0 DAY), '08:00:00'), NULL, 1),
    (3, 'contagem', 'Contagem física do estoque.',    DATE_ADD(CURDATE(), INTERVAL 4 DAY), 'futuro',       NULL, NULL, 1);

-- O saldo de cada produto é a soma das suas movimentações (entradas - saídas).
UPDATE produtos p SET quantidade = (
    SELECT COALESCE(SUM(CASE WHEN m.tipo = 'entrada' THEN m.quantidade ELSE -m.quantidade END), 0)
      FROM movimentacoes m WHERE m.produto_id = p.id);
