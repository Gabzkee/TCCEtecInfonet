# Sistema de Estoque – TCC Etec Infonet

## Guia de instalação do zero, passo a passo

Este guia leva você de uma pasta nova até o sistema funcionando no navegador.
Siga os passos **na ordem**. Os comandos estão em caixas de código: digite (ou copie e cole) exatamente o que está dentro delas e aperte **Enter**.

No final você terá:

- um banco de dados MySQL com produtos de exemplo;
- o back-end (a parte que conversa com o banco) rodando no seu computador;
- o site de estoque aberto no navegador, com login, cadastro de itens, entradas, saídas, relatórios e impressão.

---

## Antes de começar: o que precisa estar instalado

| Programa | Para que serve | Onde baixar |
|---|---|---|
| **Node.js** (versão LTS, 18 ou mais nova) | roda o back-end | nodejs.org |
| **XAMPP** | traz o MySQL (o banco de dados) | apachefriends.org |
| Um navegador (Chrome, Edge ou Firefox) | abrir o sistema | – |
| VS Code (opcional) | ver e editar os arquivos | code.visualstudio.com |

**Como saber se o Node.js já está instalado:** abra o PowerShell (tecla Windows, digite `powershell`, Enter) e digite:

```
node -v
npm -v
```

Se aparecerem números de versão (por exemplo `v22.12.0` e `10.9.0`), está tudo certo. Se aparecer "não é reconhecido", instale o Node.js (aceite todas as opções padrão), **feche o PowerShell e abra de novo**, e teste outra vez.

---

## Passo 1 – Extrair o projeto

1. Clique com o botão direito no arquivo `.zip` e escolha **Extrair tudo...**.
2. Escolha um lugar fácil de achar, por exemplo a Área de Trabalho (Desktop).
3. Depois de extrair, você terá uma pasta chamada **TCCEtecInfonet-main**. Abra ela. Dentro devem existir:

```
TCCEtecInfonet-main
├── LEIA-ME.md      (este guia)
├── backend         (o servidor e o banco de dados)
├── estoque         (as páginas do site)
├── TccApp          (aplicativo móvel Expo)
└── teste
```

> Se ao abrir a pasta aparecer outra pasta com o mesmo nome dentro, entre nela: o que importa é você enxergar as pastas `backend` e `estoque`.

---

## Passo 2 – Ligar o MySQL (XAMPP)

O banco de dados precisa estar **ligado** antes de qualquer outro passo.

1. Abra o **XAMPP Control Panel** (procure "XAMPP" no menu Iniciar).
2. Na linha **MySQL**, clique no botão **Start**.
3. Espere o nome **MySQL** ficar com fundo **verde**. Aparece também o número da porta (normalmente **3306**).

Você **não** precisa ligar o Apache.

> Dica: este é o erro mais comum. Se algum comando falhar com uma mensagem vazia ou dizendo que não conectou ao banco, volte aqui e confira se o MySQL está verde.

---

## Passo 3 – Abrir o terminal dentro da pasta `backend`

Todos os comandos a seguir precisam ser digitados **dentro da pasta `backend`**.

**Jeito mais fácil (Windows):**

1. Abra a pasta `TCCEtecInfonet-main` e entre em **backend**.
2. Clique na **barra de endereço** do Explorador de Arquivos (onde aparece o caminho da pasta).
3. Apague o que está escrito, digite `powershell` e aperte **Enter**.

Vai abrir uma janela azul do PowerShell. A linha dela deve terminar assim:

```
PS C:\Users\SEU-NOME\Desktop\TCCEtecInfonet-main\backend>
```

Se terminar em `...\TCCEtecInfonet-main>` (sem `backend`), digite `cd backend` e Enter.

**Jeito com o VS Code:** abra o VS Code, **Arquivo > Abrir Pasta...**, escolha `TCCEtecInfonet-main`; depois **Terminal > Novo Terminal** e digite `cd backend`.

> Se o PowerShell reclamar que "a execução de scripts foi desabilitada neste sistema" ao usar o `npm`, rode este comando uma vez e confirme com **S**:
> `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`
> (Outra opção: usar o **Prompt de Comando** em vez do PowerShell; os comandos são os mesmos.)

---

## Passo 4 – Instalar as dependências (`npm install`)

Este comando baixa as bibliotecas que o back-end usa. Precisa de internet e só é feito **uma vez**.

```
npm install
```

Vai demorar alguns segundos. No fim aparece algo como `added 93 packages` e `found 0 vulnerabilities` (o número de pacotes pode variar um pouco). Mensagens amarelas de "npm notice" sobre nova versão do npm podem ser ignoradas.

Quando terminar, vai existir uma pasta nova chamada `node_modules` dentro de `backend`. É normal ela ser grande.

Se aparecer `ENOENT ... package.json`, você não está na pasta `backend` (volte ao Passo 3).

---

## Passo 5 – Criar e preencher o arquivo `.env`

O arquivo `.env` guarda as configurações do seu computador (usuário e senha do banco, e uma "chave secreta" do login). Ele **não vem pronto de propósito**, porque contém senhas. Vamos criar a partir de um modelo.

### 5.1 Criar o `.env` a partir do modelo

No mesmo PowerShell (dentro de `backend`):

```
copy .env.example .env
```

Para conferir, digite `dir -Force`. Na lista devem aparecer `.env.example` **e** `.env`.

### 5.2 Gerar a chave secreta do login

Digite:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Vai aparecer uma linha longa de letras e números, parecida com:

```
9f3ab1c07e5d...(96 caracteres no total)
```

**Selecione essa linha com o mouse e copie** (Ctrl+C, ou clique com o botão direito). Deixe copiada.

> Se preferir, em vez disso pode inventar uma frase longa **sem espaços** com pelo menos 32 letras e números (por exemplo `MinhaChaveDoTCCEtecInfonet2026Estoque123`). Funciona, só é menos segura.

### 5.3 Abrir o `.env` para editar

Digite:

```
notepad .env
```

O Bloco de Notas abre com o conteúdo. Se ele perguntar "o arquivo não existe, deseja criar?", clique em **Não** e volte ao 5.1 (você não está na pasta certa ou o `copy` não funcionou).

### 5.4 Preencher as linhas

Deixe o arquivo assim (as linhas que começam com `#` são comentários e podem ficar):

```
PORT=3000

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=estoque_infonet

JWT_SECRET=cole_aqui_a_chave_que_voce_copiou
JWT_EXPIRA=8h

CORS_ORIGIN=
```

O que mudar:

- **`DB_USER`** e **`DB_PASSWORD`**: no XAMPP padrão, o usuário é `root` e a **senha é vazia** (deixe nada depois do `=`). Se você colocou senha no seu MySQL, escreva depois do `=`.
- **`JWT_SECRET`**: apague `cole_aqui_a_chave_que_voce_copiou` e cole (Ctrl+V) a chave do 5.2, **logo depois do `=`**.
- Não mude `DB_NAME`, `PORT` e o resto, a menos que saiba o motivo.

Regras do `.env`: **sem espaços** antes ou depois do `=`, **sem aspas**, um valor por linha.

### 5.5 Salvar

Aperte **Ctrl+S** e feche o Bloco de Notas. **Não use "Salvar como"**, para o arquivo não virar `.env.txt`.

---

## Passo 6 – Criar o banco de dados (`npm run banco`)

Com o MySQL **verde** no XAMPP:

```
npm run banco
```

Deve aparecer, no fim:

```
OK: banco.sql
```

Isso cria o banco `estoque_infonet` e todas as tabelas. Pode rodar de novo sem perder nada.

Se aparecer `Erro:` com algo sobre conexão, veja a seção "Se der erro" mais abaixo.

---

## Passo 7 – Colocar os dados de exemplo (`npm run banco:exemplo`)

```
npm run banco:exemplo
```

Deve aparecer:

```
OK: dados-exemplo.sql
```

Isso cadastra:

- o usuário de acesso **usuario123** (senha **12345678**);
- 7 produtos de 5 setores (Açougue, Mercearia, Frios, Padaria, Bebidas), uns contados em **unidades** e outros em **kg**;
- fornecedores, lotes com validade, entradas e saídas recentes e balanços.

As datas dos exemplos são calculadas a partir do **dia em que você roda** o comando, então o sistema já aparece "vivo".

---

## Passo 8 – Ligar o sistema (`npm start`)

```
npm start
```

Se estiver tudo certo, aparece:

```
Back-end rodando em http://localhost:3000  →  abra http://localhost:3000/login.html
```

**Deixe esta janela aberta.** Fechar a janela desliga o sistema. (Para desligar de propósito: Ctrl+C.)

---

## Passo 9 – Entrar no sistema

1. Abra o navegador e acesse: **http://localhost:3000/login.html**
2. Usuário: **usuario123** Senha: **12345678**
3. Clique em **Entrar**.

> Abra **sempre** por esse endereço. Se você der dois cliques no arquivo `login.html` da pasta, a página abre, mas não consegue falar com o banco.

Pronto: o sistema está funcionando.

**Importante:** troque a senha de exemplo. Clique na sua foto (canto superior direito) > **Alterar senha**.

---

## Passo 10 – Conhecendo o sistema

**Barra de cima**

- **Triângulo**: alertas. Mostra o que está abaixo do estoque mínimo (com o código do produto) e os lotes atrasados.
- **Calendário**: chegadas de lote, balanços e contagens.
- **Sino**: notificações do que foi feito e quando. O número vermelho é o de **não lidas**; some quando você abre.
- **Sua foto**: alterar foto de perfil, editar nome, alterar senha, remover foto e **Sair da conta**.

**Menu lateral**

- **Saída Produtos** e **Entrada Produtos**: produtos que já saíram / já entraram, com a data e a **validade** do lote. A cor mostra o prazo: verde (dentro do prazo), amarelo (até 30 dias), laranja (até 7 dias), vermelho (vencido). O botão **Filtros** escolhe o setor.
- **Registrar Item**: cadastrar um produto novo (**Novo item**), corrigir (**Editar**) ou apagar (**Excluir**). Um item que já teve entrada ou saída não pode ser excluído.
- **Relatório de inventário**: resumo por produto e o botão **Imprimir relatório**, que imprime as movimentações dos últimos 1, 3, 7, 15 ou 30 dias.
- **Análise geral**: todas as entradas (com preço de custo) e saídas (com preço de venda), com lote e validade. Tem pesquisa e filtro por setor.
- Também há Produtos, Histórico de movimentações, Fornecedores, Balanço de estoque, Relatórios gerais e Desempenho do aplicativo.

---

## Nos dias seguintes (uso normal)

Você **não** repete os passos 4 a 7. Basta:

1. Abrir o XAMPP e clicar em **Start** no MySQL.
2. Abrir o PowerShell dentro da pasta `backend` (Passo 3).
3. Digitar `npm start`.
4. Abrir **http://localhost:3000/login.html** no navegador.

Para encerrar: **Ctrl+C** no PowerShell e **Stop** no MySQL do XAMPP.

---

## Comandos úteis (sempre dentro da pasta `backend`)

| Comando | O que faz |
|---|---|
| `npm install` | baixa as bibliotecas (uma vez) |
| `npm start` | liga o sistema |
| `npm run dev` | liga o sistema e reinicia sozinho quando você altera um arquivo |
| `npm run banco` | cria/atualiza as tabelas (não apaga dados) |
| `npm run banco:exemplo` | coloca os dados de exemplo (não duplica) |
| `npm run banco:recriar` | **APAGA TODO O BANCO** e refaz do zero, já com os exemplos |
| `npm run criar-usuario -- maria SenhaForte123 "Maria Silva"` | cria um novo usuário de login (ou troca a senha se ele já existir). Senha com pelo menos 8 caracteres |

---

## Se der erro

| O que aparece | Causa provável | O que fazer |
|---|---|---|
| `node` / `npm` "não é reconhecido" | Node.js não instalado, ou o PowerShell foi aberto antes de instalar | Instale o Node.js e **abra o PowerShell de novo** |
| "a execução de scripts foi desabilitada" | bloqueio do PowerShell | `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` (confirme com S) ou use o Prompt de Comando |
| `ENOENT ... package.json` | terminal na pasta errada | `cd backend` (Passo 3) |
| `Erro:` vazio, `ECONNREFUSED`, "Não foi possível conectar ao banco" | **MySQL desligado** | XAMPP > **Start** no MySQL e repita o comando |
| Mesmo com o MySQL verde não conecta | porta diferente | Veja a porta mostrada no XAMPP e coloque em `DB_PORT` no `.env`. Se persistir, troque `DB_HOST=localhost` por `DB_HOST=127.0.0.1` |
| `ER_ACCESS_DENIED_ERROR` / "Access denied" | `DB_USER` ou `DB_PASSWORD` errados | Corrija no `.env` (no XAMPP padrão: `root` e senha vazia) |
| "Defina JWT_SECRET ..." ao rodar `npm start` | `.env` não existe, não foi salvo, ou a chave tem menos de 32 caracteres | Refaça o Passo 5 |
| `ER_BAD_DB_ERROR`, "Unknown database" ou "Tabela não encontrada" | o banco ainda não foi criado | `npm run banco` e depois `npm run banco:exemplo` |
| `EADDRINUSE` / porta 3000 em uso | o sistema já está ligado em outra janela, ou outro programa usa a 3000 | Feche a outra janela (Ctrl+C) ou mude `PORT=3001` no `.env` (e use `localhost:3001`) |
| Login diz "Usuário ou senha incorretos" | exemplos não carregados, ou senha trocada | Rode `npm run banco:exemplo`, ou `npm run criar-usuario -- usuario123 12345678 "Seu Nome"` |
| "Muitas tentativas" no login | 10 senhas erradas seguidas | Espere 15 minutos |
| A página abre mas as listas dizem "Não foi possível carregar os dados do banco" | o `npm start` não está rodando, ou a página foi aberta direto do arquivo | Ligue o `npm start` e abra por `http://localhost:3000/login.html` |
| "Sessão expirada" / volta para o login | o login vale 8 horas, ou a senha foi trocada | Entre de novo |

---

## Usando o aplicativo do celular

O aplicativo móvel está na pasta `TccApp`. Ele usa a mesma API e o mesmo banco do site; não se conecta diretamente ao MySQL.

1. O celular e o computador precisam estar na **mesma rede Wi-Fi**.
2. No computador, descubra o IP: no PowerShell digite `ipconfig` e procure **Endereço IPv4** (algo como `192.168.0.15`).
3. Na pasta `TccApp`, instale as dependências e inicie o Expo:

   ```
   npm install
   npm start
   ```

4. Abra o app pelo Expo Go no celular (ou use o emulador Android). Na tela de login, configure o endereço do servidor:
   - Celular físico: `http://` + o IP do computador + `:3000` (por exemplo, `http://192.168.0.15:3000`).
   - Emulador Android: `http://10.0.2.2:3000`.
   - Expo Web no próprio computador: `http://localhost:3000`.
5. Entre com o mesmo usuário e senha do site. O app permite consultar produtos por nome ou código de barras, registrar entradas e saídas e cadastrar novos produtos. As alterações são gravadas pelo backend no banco.
6. Na primeira conexão, permita o acesso do Node.js à rede privada no firewall do Windows. Deixe o backend ligado e confira se o MySQL está iniciado.

O app envia `X-Origem: app`, então os cadastros feitos nele aparecem nos relatórios de desempenho do aplicativo.

A lista completa de rotas está em `backend/README.md`.

---

## O que tem em cada pasta

```
TCCEtecInfonet-main
├── LEIA-ME.md                  este guia
├── backend
│   ├── server.js               liga o servidor
│   ├── package.json            lista de bibliotecas e comandos (npm)
│   ├── .env.example            modelo das configurações (copie para .env)
│   ├── banco.sql               estrutura do banco de dados
│   ├── dados-exemplo.sql       dados para demonstração
│   ├── recriar-banco.sql       apaga o banco (usado só pelo banco:recriar)
│   ├── README.md               detalhes técnicos e todas as rotas da API
│   ├── scripts                 comandos de apoio (rodar SQL, criar usuário)
│   └── src                     o código do back-end (rotas, login, validações)
├── estoque
│   ├── login.html              tela de login
│   ├── estoque.html            página inicial
│   ├── dados.js                liga todas as páginas ao back-end
│   ├── janelas.css             estilo das janelas, cores e impressão
│   └── paginasExtras           as demais páginas e seus estilos
├── TccApp                      aplicativo móvel (Expo/React Native)
└── teste
```

- **Colocar o QR Code do aplicativo:** salve a imagem com o nome `qrcode.png` dentro da pasta `estoque`. Enquanto ela não existir, a página "App" mostra um aviso no lugar.
- **Nunca envie o arquivo `.env` para o GitHub nem para outras pessoas**: ele tem a chave secreta e a senha do banco. Ele já está no `.gitignore`, então o Git ignora por padrão.
- A pasta `node_modules` também não precisa ir para o GitHub (já ignorada); quem baixar o projeto roda `npm install`.
