
CREATE DATABASE IF NOT EXISTS estoque_infonet
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE estoque_infonet;
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS usuarios (
    id            INT PRIMARY KEY AUTO_INCREMENT,
    nome          VARCHAR(100) NOT NULL,
    usuario       VARCHAR(50)  NOT NULL,
    senha_hash    VARCHAR(255) NOT NULL,
    ativo         BOOLEAN      NOT NULL DEFAULT TRUE,
    ultimo_login  DATETIME,
    senha_alterada_em     DATETIME,   -- logins antigos deixam de valer depois de trocar a senha
    notificacoes_lidas_em DATETIME,   -- tudo anterior a esta data já foi visto no sino de notificações
    criado_em     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_usuarios_usuario UNIQUE (usuario)
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS usuario_fotos (
    usuario_id     INT PRIMARY KEY,
    tipo_mime      VARCHAR(20) NOT NULL,
    dados          MEDIUMBLOB  NOT NULL,
    atualizado_em  DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT ck_fotos_tipo CHECK (tipo_mime IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT fk_fotos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS categorias (
    id    INT PRIMARY KEY AUTO_INCREMENT,
    slug  VARCHAR(30) NOT NULL,
    nome  VARCHAR(50) NOT NULL,
    CONSTRAINT uk_categorias_slug UNIQUE (slug),
    CONSTRAINT uk_categorias_nome UNIQUE (nome)
) ENGINE=InnoDB;

INSERT IGNORE INTO categorias (id, slug, nome) VALUES
    (1, 'acougue',   'Açougue'),
    (2, 'mercearia', 'Mercearia'),
    (3, 'frios',     'Frios'),
    (4, 'padaria',   'Padaria'),
    (5, 'bebidas',   'Bebidas');


CREATE TABLE IF NOT EXISTS fornecedores (
    id         INT PRIMARY KEY AUTO_INCREMENT,
    nome       VARCHAR(100) NOT NULL,
    telefone   VARCHAR(20),
    criado_em  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS produtos (
    id              INT PRIMARY KEY AUTO_INCREMENT,
    nome            VARCHAR(100)  NOT NULL,
    EAN             VARCHAR(13)   NOT NULL,                 
    categoria_id    INT           NOT NULL,
    unidade         VARCHAR(10)   NOT NULL DEFAULT 'un',    
    peso            DECIMAL(10,3),
    descricao       VARCHAR(255),
    quantidade      DECIMAL(12,3) NOT NULL DEFAULT 0,
    estoque_minimo  DECIMAL(12,3) NOT NULL DEFAULT 0,
    origem          ENUM('site','app') NOT NULL DEFAULT 'site',
    data_cadastro   DATE          NOT NULL DEFAULT (CURRENT_DATE),
    criado_por      INT,
    criado_em       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uk_produtos_ean UNIQUE (EAN),
    CONSTRAINT ck_produtos_ean CHECK (EAN REGEXP '^[0-9]{8,13}$'),
    CONSTRAINT ck_produtos_quantidade CHECK (quantidade >= 0),
    CONSTRAINT ck_produtos_minimo CHECK (estoque_minimo >= 0),
    CONSTRAINT ck_produtos_peso CHECK (peso IS NULL OR peso >= 0),
    CONSTRAINT ck_produtos_unidade CHECK (unidade IN ('un', 'kg')),
    CONSTRAINT ck_produtos_inteiro CHECK (unidade = 'kg' OR quantidade = FLOOR(quantidade)),
    CONSTRAINT fk_produtos_categoria  FOREIGN KEY (categoria_id) REFERENCES categorias (id),
    CONSTRAINT fk_produtos_criado_por FOREIGN KEY (criado_por)   REFERENCES usuarios (id) ON DELETE SET NULL,
    INDEX idx_produtos_nome (nome),
    INDEX idx_produtos_categoria (categoria_id)
) ENGINE=InnoDB;



CREATE TABLE IF NOT EXISTS fornecedor_produtos (
    fornecedor_id  INT           NOT NULL,
    produto_id     INT           NOT NULL,
    valor          DECIMAL(10,2) NOT NULL,
    PRIMARY KEY (fornecedor_id, produto_id),
    CONSTRAINT ck_fornprod_valor CHECK (valor >= 0),
    CONSTRAINT fk_fornprod_fornecedor FOREIGN KEY (fornecedor_id) REFERENCES fornecedores (id) ON DELETE CASCADE,
    CONSTRAINT fk_fornprod_produto    FOREIGN KEY (produto_id)    REFERENCES produtos (id)     ON DELETE CASCADE
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS lotes (
    id             INT PRIMARY KEY AUTO_INCREMENT,
    produto_id     INT           NOT NULL,
    fornecedor_id  INT,
    codigo         VARCHAR(30)   NOT NULL,
    quantidade     DECIMAL(12,3) NOT NULL,
    data_prevista  DATE,
    data_chegada   DATE,
    validade       DATE,
    criado_em      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_lotes_produto_codigo UNIQUE (produto_id, codigo),
    CONSTRAINT ck_lotes_quantidade CHECK (quantidade >= 0),
    CONSTRAINT fk_lotes_produto    FOREIGN KEY (produto_id)    REFERENCES produtos (id),
    CONSTRAINT fk_lotes_fornecedor FOREIGN KEY (fornecedor_id) REFERENCES fornecedores (id) ON DELETE SET NULL,
    INDEX idx_lotes_prevista (data_prevista)
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS movimentacoes (
    id              INT PRIMARY KEY AUTO_INCREMENT,
    produto_id      INT           NOT NULL,
    tipo            ENUM('entrada','saida') NOT NULL,
    quantidade      DECIMAL(12,3) NOT NULL,
    preco_custo     DECIMAL(10,2),                          
    preco_venda     DECIMAL(10,2),                          
    lote_id         INT,
    fornecedor_id   INT,
    usuario_id      INT,
    origem          ENUM('site','app') NOT NULL DEFAULT 'site',
    observacao      VARCHAR(255),
    criado_em       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_mov_quantidade CHECK (quantidade > 0),
    CONSTRAINT ck_mov_custo CHECK (preco_custo IS NULL OR preco_custo >= 0),
    CONSTRAINT ck_mov_venda CHECK (preco_venda IS NULL OR preco_venda >= 0),
    CONSTRAINT ck_mov_precos CHECK ((tipo = 'entrada' AND preco_venda IS NULL) OR (tipo = 'saida' AND preco_custo IS NULL)),
    CONSTRAINT fk_mov_produto    FOREIGN KEY (produto_id)    REFERENCES produtos (id),
    CONSTRAINT fk_mov_lote       FOREIGN KEY (lote_id)       REFERENCES lotes (id)        ON DELETE SET NULL,
    CONSTRAINT fk_mov_fornecedor FOREIGN KEY (fornecedor_id) REFERENCES fornecedores (id) ON DELETE SET NULL,
    CONSTRAINT fk_mov_usuario    FOREIGN KEY (usuario_id)    REFERENCES usuarios (id)     ON DELETE SET NULL,
    INDEX idx_mov_produto (produto_id),
    INDEX idx_mov_criado_em (criado_em)
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS balancos (
    id             INT PRIMARY KEY AUTO_INCREMENT,
    tipo           ENUM('balanco','contagem') NOT NULL DEFAULT 'balanco',
    descricao      VARCHAR(255) NOT NULL,
    data_prevista  DATE NOT NULL,
    status         ENUM('futuro','em_andamento','concluido') NOT NULL DEFAULT 'futuro',
    iniciado_em    DATETIME,
    concluido_em   DATETIME,
    criado_por     INT,
    CONSTRAINT fk_balancos_criado_por FOREIGN KEY (criado_por) REFERENCES usuarios (id) ON DELETE SET NULL,
    INDEX idx_balancos_data (data_prevista)
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS logs_operacoes (
    id            BIGINT PRIMARY KEY AUTO_INCREMENT,
    usuario_id    INT,
    origem        ENUM('site','app') NOT NULL DEFAULT 'site',
    tabela        VARCHAR(50) NOT NULL,
    registro_id   BIGINT,
    operacao      ENUM('INSERT','UPDATE','DELETE') NOT NULL,
    dados_antes   JSON,
    dados_depois  JSON,
    criado_em     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_logs_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL,
    INDEX idx_logs_tabela (tabela, registro_id),
    INDEX idx_logs_criado_em (criado_em)
) ENGINE=InnoDB;


CREATE OR REPLACE VIEW vw_estoque AS
SELECT p.id, p.nome, p.EAN, c.slug AS categoria, c.nome AS categoria_nome,
       p.unidade, p.peso, p.descricao, p.quantidade, p.estoque_minimo,
       (p.quantidade <= p.estoque_minimo) AS estoque_baixo,
       p.origem, p.data_cadastro
  FROM produtos p
  JOIN categorias c ON c.id = p.categoria_id;


CREATE OR REPLACE VIEW vw_analise_geral AS
SELECT m.id AS movimentacao_id, p.nome AS produto, m.preco_custo, m.preco_venda,
       p.EAN AS codigo, l.codigo AS lote, l.validade, f.nome AS fornecedor,
       m.tipo AS transacao, m.quantidade, p.unidade,
       c.slug AS categoria, c.nome AS categoria_nome, m.criado_em
  FROM movimentacoes m
  JOIN produtos p ON p.id = m.produto_id
  JOIN categorias c ON c.id = p.categoria_id
  LEFT JOIN lotes l ON l.id = m.lote_id
  LEFT JOIN fornecedores f ON f.id = m.fornecedor_id;
