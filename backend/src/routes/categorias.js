const express = require("express");
const pool = require("../db");
const router = express.Router();

// GET /api/categorias → setores (Açougue, Mercearia, Frios, Padaria, Bebidas)
router.get("/", async (req, res) => {
  const [linhas] = await pool.query("SELECT id, slug, nome FROM categorias ORDER BY nome");
  res.json(linhas);
});

module.exports = router;
