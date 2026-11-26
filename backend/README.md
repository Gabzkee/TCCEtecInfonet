# Back-end – Sistema de Estoque (TCC Etec Infonet)

Node.js + Express + MySQL 8 / MariaDB 10.5 (XAMPP). Login com usuário e senha (token JWT), banco completo e API para o
site (`estoque/`) e para o aplicativo do celular.

## Primeira execução

```bash
cd backend
npm install
cp .env.example .env      # preencha DB_USER, DB_PASSWORD e JWT_SECRET (o próprio arquivo ensina a gerar)
npm run banco             # cria o banco "estoque_infonet" e todas as tabelas (pode repetir sem perder dados)
npm run banco:exemplo     # carrega os dados de exemplo (veja abaixo) – pode repetir sem duplicar
# npm run banco:recriar   # APAGA o banco e refaz tudo do zero (use após mudar o banco.sql)
npm start
```

Abra **http://localhost:3000/login.html** (sempre por esse endereço, não clicando no arquivo) e entre com
**usuario123 / 12345678** (usuário criado pelo `dados-exemplo.sql`; troque a senha antes de usar de verdade).

Quem preferir pode rodar `banco.sql` e depois `dados-exemplo.sql` direto no MySQL Workbench / phpMyAdmin.
Novo usuário: `npm run criar-usuario -- maria minhaSenha123 "Maria Silva"` (se já existir, redefine a senha).

## Arquivos de banco

- **`banco.sql`** – só a estrutura: `usuarios`, `usuario_fotos` (foto de perfil guardada no banco), `categorias` (5 setores), `fornecedores`, `produtos`, `fornecedor_produtos`,
  `lotes`, `movimentacoes`, `balancos`, `logs_operacoes` e as views `vw_estoque` e `vw_analise_geral`.
- **`dados-exemplo.sql`** – dados para demonstrar o sistema:
  - 1 usuário (usuario123);
  - 7 produtos de 5 setores: itens unitários em **unidades** (Kit Kat, Pão francês, Refrigerante, Arroz) e frios/carnes em **kg**
    (Queijo mussarela 50 kg, Presunto 2,5 kg, Maminha 2,5 kg);
  - 6 fornecedores com o valor de cada produto;
  - 9 lotes (7 recebidos, 2 previstos – o 103 já está atrasado);
  - 14 movimentações de entrada e saída;
  - 3 balanços/contagens (anterior, em andamento e futuro).
  Os saldos são recalculados a partir das movimentações no fim do arquivo (Maminha e Arroz ficam em estoque baixo).

Cada produto é contado em `un` (unidades, número inteiro) ou `kg` (itens fracionados). `peso` é o peso de cada unidade, em kg (vazio nos itens em kg). O saldo (`produtos.quantidade`) só muda por movimentação, dentro de uma
transação, e uma saída nunca deixa o saldo negativo. As movimentações são histórico: não se edita nem se apaga.

## Login e autenticação

`POST /api/auth/login { usuario, senha }` devolve `{ token, usuario }`. Todas as outras rotas (menos `/api/saude`) exigem
`Authorization: Bearer <token>`. A senha fica no banco só como hash (bcrypt); há limite de 10 tentativas erradas por 15 minutos.
No site, `estoque/dados.js` guarda o token na sessão, manda para o login quem não estiver logado e trata o "Sair da conta".
As rotas do site em `/api` continuam exigindo login. O app usa `/app` sem autenticação; as operações recebem origem `app` no servidor (assim aparecem em "Desempenho App").
O app Expo usa rotas próprias sem login e sem token. Para o celular acessar, use o IP local do computador na mesma rede Wi-Fi (ex.: `http://192.168.0.10:3000`); no emulador Android, `http://10.0.2.2:3000`. O servidor escuta em `0.0.0.0` para permitir o acesso pelo celular; as rotas `/app` também recusam conexões cujo IP de origem não seja local/privado e limitam cada IP a 120 requisições por 15 minutos. Configure o firewall para permitir a porta `PORT` somente na rede privada e não crie encaminhamento dessa porta no roteador nem publique o serviço na internet. CORS não é usado como mecanismo de proteção.

## Rotas

Listas aceitam `limite` (padrão 50, máx. 500) e `pagina`. Erros: `{ "erro": "...", "detalhes": [...] }`.

| Rota | O que faz |
|---|---|
| `POST /api/auth/login` · `GET /api/auth/me` | entrar · dados da conta (nome, usuário, se tem foto) |
| `PATCH /api/auth/perfil` | `{ nome }` – altera o nome |
| `PUT /api/auth/foto` · `GET` · `DELETE` | foto de perfil: o corpo do PUT é a imagem (`Content-Type: image/jpeg`, `image/png` ou `image/webp`, até 1 MB); o tipo é conferido pelo conteúdo do arquivo |
| `POST /api/auth/senha` | `{ senha_atual, senha_nova }` (mín. 8 caracteres). Devolve um `token` novo; os logins anteriores deixam de valer |
| `GET /api/categorias` | setores |
| `GET /api/produtos` | filtros: `busca`, `categoria=acougue,frios`, `estoque_baixo=true`, `origem=app`, `movimento=entrada` (só quem já deu entrada) ou `movimento=saida` (só quem já saiu de verdade), `ordenar` (nome, quantidade, peso, ultima_entrada, ultima_saida…), `direcao`. Cada produto traz `ultima_entrada` e `ultima_saida` |
| `GET /api/produtos/:id` · `/ean/:ean` | produto com lotes e fornecedores · consulta por código de barras |
| `POST /api/produtos` | `{ nome, EAN, categoria, unidade?, peso?, descricao?, estoque_minimo?, quantidade?, lote?: { codigo, validade?, fornecedor_id?, preco_custo? } }` |
| `PATCH /api/produtos/:id` · `DELETE` | altera (menos o saldo) · exclui (recusa se houver histórico) |
| `GET /api/movimentacoes` | histórico: `tipo`, `produto_id`, `origem`, `de`, `ate` |
| `POST /api/movimentacoes` | `{ produto_id ou EAN, tipo: "entrada"/"saida", quantidade, preco_custo? (só entrada), preco_venda? (só saída), lote_id?, fornecedor_id? }` |
| `GET/POST /api/fornecedores` · `PATCH/DELETE /:id` | fornecedores com produtos e valores |
| `PUT/DELETE /api/fornecedores/:id/produtos/:produtoId` | define/remove o valor de um produto (`{ valor }`) |
| `GET/POST /api/lotes` · `PATCH/DELETE /:id` · `POST /:id/receber` | lotes; receber gera a entrada no estoque |
| `GET/POST /api/balancos` · `PATCH/DELETE /:id` · `POST /:id/iniciar` · `/concluir` | balanços em `anteriores`, `em_andamento`, `futuros` |
| `GET /api/calendario?ano=2026` | chegadas de lote, balanços e contagens |
| `GET /api/relatorios/gerais` · `/app` · `/inventario` | relatórios |
| `GET /api/relatorios/analise-geral` | Análise geral e impressão: filtros `busca`, `categoria=frios,padaria`, `transacao`, `dias=3` (só as movimentações dos últimos N dias). Cada linha traz lote e **validade** |
| `GET /api/alertas` | produtos abaixo do mínimo (com código/EAN) e lotes atrasados |
| `GET /api/notificacoes` · `POST /api/notificacoes/lidas` | o que foi feito e quando (entradas, saídas, cadastros) com a contagem de não lidas · marca tudo como lido |
| `GET /api/logs` | log de gravações |

### Rotas do aplicativo (sem autenticação; somente rede local)

| Rota | O que faz |
|---|---|
| `GET /app/produtos?busca=&categoria=&limite=&pagina=` · `GET /app/produtos/ean/:ean` | consulta produtos · consulta por código de barras |
| `POST /app/produtos` | cadastra produto (`nome`, `EAN`, `categoria`, `unidade?`, `peso?`, `descricao?`, `estoque_minimo?`, `quantidade?`) |
| `GET /app/categorias` | consulta categorias |
| `POST /app/movimentacoes` | registra entrada/saída; aceita `produto_id` ou `EAN`, `tipo`, `quantidade` e campos opcionais de preço, lote, fornecedor e observação |

O aplicativo não dispõe de rotas para excluir ou editar produtos. As rotas sem autenticação são limitadas à rede local; não exponha a porta do servidor à internet.

## Telas ligadas ao banco

| Tela | Fonte |
|---|---|
| Login, menu do perfil (foto, nome, senha, sair) | `usuarios` + `usuario_fotos` |
| Entrada, Saída, Produtos (filtros por setor, peso, **validade em cores**, estoque baixo) | `produtos` + `lotes` + `movimentacoes` |
| **Registrar item**: criar, editar e excluir produtos (com entrada inicial, lote e validade) | `POST/PATCH/DELETE /api/produtos` |
| Histórico de movimentações | `movimentacoes` |
| Fornecedores | `fornecedores` + `fornecedor_produtos` |
| Análise geral (com pesquisa, filtros por setor e validade) | `vw_analise_geral` |
| Relatórios Gerais, Desempenho App, Relatório de inventário | `produtos` + `movimentacoes` |
| Relatório de inventário → **Imprimir** (movimentações dos últimos 1, 3, 7, 15 ou 30 dias) | `/api/relatorios/analise-geral?dias=N` |
| Balanço de estoque | `balancos` |
| Calendário | `lotes` + `balancos` |
| Triângulo: janela com o que está abaixo do estoque mínimo | `/api/alertas` |
| Sino: janela de notificações com data/hora e selo de não lidas | `/api/notificacoes` |

O `Calendario.js` original gravava o lote como `"ChegadaL"` mas comparava com `"ChegadaLote"`, então a cor nunca era aplicada;
a API devolve `"ChegadaLote"` e o calendário passou a colorir.
Segurança: o `.env` não vai para o GitHub (já está no `.gitignore`).

## Preços e datas

- Cada movimentação tem **preço de custo** (só nas entradas) **ou preço de venda** (só nas saídas): o banco recusa o contrário.
  A Análise geral mostra as duas colunas. O nome antigo `valor_unitario` ainda é aceito e vira custo (entrada) ou venda (saída).
- As páginas **Entrada** e **Saída** listam só os produtos que já tiveram entrada / já saíram de verdade, com a data da última.
- Cada **lote** tem data de validade. A validade que aparece na **Entrada** é a do lote que chegou; na **Saída**, a do lote de onde o produto saiu
  (por isso, ao registrar uma saída, envie `lote_id`; sem ele a tela mostra a validade do lote mais antigo em estoque, com essa informação escrita no cartão).
  As cores avisam: verde (dentro do prazo), amarelo (até 30 dias), laranja (até 7 dias), vermelho (vencido).
- As datas do `dados-exemplo.sql` são calculadas a partir do dia em que o script roda, então o sistema sempre parece "vivo" (há movimentações recentes
  e validades próximas de vencer). Para renovar os exemplos, rode `npm run banco:recriar` (**apaga** o banco e refaz).
