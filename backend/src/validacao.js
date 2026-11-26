const { ErroHttp } = require("./erros");

const INVALIDO = Symbol("invalido");
const dataOk = (v) => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

// Cada tipo tem "ler" (devolve o valor limpo ou INVALIDO) e "msg" (explica o formato esperado).
const tipos = {
  texto: {
    ler: (v, o) => {
      if (typeof v !== "string") return INVALIDO;
      const t = v.trim();
      return t && t.length <= (o.max ?? 255) ? t : INVALIDO;
    },
    msg: (o) => `texto de 1 a ${o.max ?? 255} caracteres.`,
  },
  senha: {
    ler: (v) => (typeof v === "string" && v.length >= 1 && v.length <= 200 ? v : INVALIDO),
    msg: () => "texto de 1 a 200 caracteres.",
  },
  inteiro: {
    ler: (v, o) => {
      if (typeof v === "string" ? !/^-?\d+$/.test(v.trim()) : typeof v !== "number") return INVALIDO;
      const n = Number(v);
      return Number.isSafeInteger(n) && n >= (o.min ?? 0) && n <= (o.max ?? 2147483647) ? n : INVALIDO;
    },
    msg: (o) => `número inteiro entre ${o.min ?? 0} e ${o.max ?? 2147483647}.`,
  },
  // casas: 3 (quantidades e pesos) ou 2 (dinheiro). positivo: true exige > 0.
  decimal: {
    ler: (v, o) => {
      if (typeof v === "string" ? !/^\d+(\.\d+)?$/.test(v.trim()) : typeof v !== "number") return INVALIDO;
      const n = Number(v);
      const f = 10 ** (o.casas ?? 3);
      if (!Number.isFinite(n) || n > (o.max ?? 999999999)) return INVALIDO;
      if (o.positivo ? n <= 0 : n < 0) return INVALIDO;
      return Math.abs(n * f - Math.round(n * f)) < 1e-6 ? n : INVALIDO;
    },
    msg: (o) => `número ${o.positivo ? "maior que 0" : "maior ou igual a 0"}, até ${o.casas ?? 3} casas decimais.`,
  },
  data: { ler: (v) => (dataOk(v) ? v : INVALIDO), msg: () => "data no formato AAAA-MM-DD." },
  ean: {
    ler: (v) => {
      const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
      return /^\d{8,13}$/.test(s) ? s : INVALIDO;
    },
    msg: () => "somente dígitos, de 8 a 13.",
  },
  enum: {
    ler: (v, o) => o.valores.find((x) => x.toLowerCase() === String(v).toLowerCase()) ?? INVALIDO,
    msg: (o) => `use um destes valores: ${o.valores.join(", ")}.`,
  },
  bool: {
    ler: (v) => {
      if (v === true || v === "true" || v === "1" || v === 1) return true;
      if (v === false || v === "false" || v === "0" || v === 0) return false;
      return INVALIDO;
    },
    msg: () => "use true ou false.",
  },
  lista: {
    ler: (v, o) => {
      if (typeof v !== "string") return INVALIDO;
      const itens = v.split(",").map((s) => s.trim()).filter(Boolean);
      return itens.length && itens.length <= 20 && itens.every((i) => o.padrao.test(i)) ? itens : INVALIDO;
    },
    msg: () => "lista separada por vírgula.",
  },
};

// Valida "entrada" contra o "esquema". Lança ErroHttp 400 listando todos os problemas.
// parcial=true (PATCH): campos obrigatórios podem faltar. anulavel: aceita null / "".
function validar(entrada, esquema, { parcial = false } = {}) {
  const obj = entrada && typeof entrada === "object" && !Array.isArray(entrada) ? { ...entrada } : {};
  for (const k of Object.keys(obj)) if (Array.isArray(obj[k])) obj[k] = obj[k][obj[k].length - 1];

  const erros = [];
  const dados = {};
  for (const [campo, regra] of Object.entries(esquema)) {
    const v = obj[campo];
    if (v === undefined) {
      if (regra.obrigatorio && !parcial) erros.push(`${campo}: campo obrigatório.`);
      continue;
    }
    if ((v === null || v === "") && regra.anulavel) { dados[campo] = null; continue; }
    const r = tipos[regra.tipo].ler(v, regra);
    if (r === INVALIDO) erros.push(`${campo}: ${tipos[regra.tipo].msg(regra)}`);
    else dados[campo] = r;
  }
  if (erros.length) throw new ErroHttp(400, "Dados inválidos.", erros);
  return dados;
}

const ESQUEMA_PAGINACAO = {
  limite: { tipo: "inteiro", min: 1, max: 500 },
  pagina: { tipo: "inteiro", min: 1, max: 1000000 },
};
function paginacao(q) {
  const limite = q.limite ?? 50;
  const pagina = q.pagina ?? 1;
  return { limite, pagina, offset: (pagina - 1) * limite };
}
function lerId(valor) {
  const n = tipos.inteiro.ler(valor, { min: 1 });
  if (n === INVALIDO) throw new ErroHttp(400, "Dados inválidos.", ["id: número inteiro positivo."]);
  return n;
}
// Monta "a = ?, b = ?" a partir de um objeto já validado (colunas vêm do esquema, nunca do usuário).
function montarSet(dados) {
  const colunas = Object.keys(dados);
  return { sql: colunas.map((c) => `${c} = ?`).join(", "), valores: colunas.map((c) => dados[c]) };
}

module.exports = { validar, ESQUEMA_PAGINACAO, paginacao, lerId, montarSet };
