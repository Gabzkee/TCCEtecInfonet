require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const pool = require("./src/db");
const { tratarErros, ErroHttp } = require("./src/erros");
const { exigirLogin, definirOrigem } = require("./src/auth");

const PORT = Number(process.env.PORT) || 3000;
const extras = (process.env.CORS_ORIGIN || "").split(",").map((o) => o.trim()).filter(Boolean);
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const app = express();
app.disable("x-powered-by");
app.use(cors({
  // Aceita localhost/127.0.0.1 em qualquer porta (Live Server etc.) e os endereços do .env.
  // O app do celular não envia "Origin", então não é afetado.
  origin: (origem, cb) => cb(null, !origem || LOCAL.test(origem) || extras.includes(origem)),
  allowedHeaders: ["Content-Type", "Authorization", "X-Origem"],
}));
app.use(express.json({ limit: "100kb" }));
app.use(definirOrigem);

// --- API pública ---
app.get("/api/saude", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", banco: "conectado" });
  } catch (err) {
    console.error("Falha ao verificar conexão com o banco:", err.code || err.message);
    res.status(503).json({
      status: "erro",
      banco: "indisponível",
      erro: "Banco de dados indisponível. Confira se o MySQL está ligado e as configurações do backend.",
    });
  }
});
app.use("/api/auth", require("./src/routes/auth")); // o login é público; /me exige token

// --- API do aplicativo: sem login, restrita à rede local e com limite de requisições ---
app.use("/app", require("./src/routes/app"));

// --- API protegida: daqui para baixo tudo exige login ---
app.use("/api", exigirLogin);
app.use("/api/categorias", require("./src/routes/categorias"));
app.use("/api/produtos", require("./src/routes/produtos"));
app.use("/api/movimentacoes", require("./src/routes/movimentacoes"));
app.use("/api/fornecedores", require("./src/routes/fornecedores"));
app.use("/api/lotes", require("./src/routes/lotes"));
app.use("/api/balancos", require("./src/routes/balancos"));
app.use("/api/calendario", require("./src/routes/calendario"));
app.use("/api/relatorios", require("./src/routes/relatorios"));
app.use("/api/alertas", require("./src/routes/alertas"));
app.use("/api/notificacoes", require("./src/routes/notificacoes"));
app.use("/api/logs", require("./src/routes/logs"));
app.use("/api", () => { throw new ErroHttp(404, "Rota não encontrada."); });

// --- Front-end (pasta ../estoque): http://localhost:3000/login.html ---
app.use(express.static(path.join(__dirname, "..", "estoque")));
app.get("/", (req, res) => res.redirect("/login.html"));

app.use(tratarErros);

async function iniciar() {
  if (!process.env.DB_NAME) { console.error("Defina DB_NAME no arquivo .env (copie o .env.example)."); process.exit(1); }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error("Defina JWT_SECRET no .env com pelo menos 32 caracteres (veja o .env.example).");
    process.exit(1);
  }
  try {
    await pool.query("SELECT 1");
  } catch (err) {
    console.error(`Não foi possível conectar ao banco (${err.code || err.message}). Confira o .env e se rodou: npm run banco`);
    process.exit(1);
  }
  app.listen(PORT, '0.0.0.0', () => {
  console.log(`Back-end rodando na porta ${PORT}`);
  console.log(`Acesse pelo PC: http://localhost:${PORT}/login.html`);
});
}

iniciar();
