// Liga as páginas ao back-end: login, proteção das páginas, menu do perfil, alertas, notificações
// e o preenchimento das telas com os dados do banco.
// Fica por último em cada página. Elementos com data-dados="..." recebem uma lista e
// elementos com data-campo="..." recebem um número; páginas sem essas marcações não mudam.
(function () {
  "use strict";

  const CHAVE = "estoque_token";
  const RAIZ = new URL(".", document.currentScript.src); // pasta onde está este arquivo (estoque/)
  const URL_LOGIN = new URL("login.html", RAIZ).href;
  const URL_INICIO = new URL("estoque.html", RAIZ).href;
  const publica = document.body.hasAttribute("data-publica"); // a página de login não exige token

  // ====================================================================
  //  Comunicação com o back-end
  // ====================================================================
  let apiPronta;
  function descobrirApi() {
    // Aberta pelo próprio back-end → mesmo endereço. Senão (ex.: Live Server) → localhost:3000.
    apiPronta ||= (async () => {
      if (location.protocol.startsWith("http")) {
        try {
          const r = await fetch("/api/saude");
          if (r.ok && (await r.json()).status === "ok") return "";
        } catch (e) { /* cai para o endereço padrão */ }
      }
      return "http://localhost:3000";
    })();
    return apiPronta;
  }

  const token = () => sessionStorage.getItem(CHAVE);

  // opcoes: { method, body, tipo }  (tipo = Content-Type do corpo; padrão JSON)
  async function requisitar(caminho, opcoes = {}) {
    const base = await descobrirApi();
    const cabecalhos = {};
    if (opcoes.body) cabecalhos["Content-Type"] = opcoes.tipo || "application/json";
    if (token()) cabecalhos.Authorization = "Bearer " + token();
    const resposta = await fetch(base + caminho, { method: opcoes.method, body: opcoes.body, headers: cabecalhos });
    if (resposta.ok) return resposta;

    let dados = null;
    try { dados = await resposta.json(); } catch (e) { /* resposta sem corpo */ }
    if (resposta.status === 401 && !publica) { sair(); throw new Error("Sessão expirada."); }
    const erro = new Error((dados && dados.erro) || "Erro " + resposta.status);
    erro.status = resposta.status;
    erro.detalhes = dados && dados.detalhes;
    throw erro;
  }
  const pedir = async (caminho, opcoes) => (await requisitar(caminho, opcoes)).json();
  const pedirBlob = async (caminho) => (await requisitar(caminho)).blob();
  const mensagemDe = (erro) => (erro instanceof TypeError ? "Não foi possível falar com o servidor." : (erro.detalhes && erro.detalhes.length ? erro.detalhes.join(" ") : erro.message));

  async function entrar(usuario, senha) {
    const dados = await pedir("/api/auth/login", { method: "POST", body: JSON.stringify({ usuario, senha }) });
    sessionStorage.setItem(CHAVE, dados.token);
    return dados.usuario;
  }

  function sair() {
    sessionStorage.removeItem(CHAVE);
    location.replace(URL_LOGIN);
  }

  window.Estoque = {
    pegar: (caminho) => pedir(caminho),
    enviar: (caminho, corpo, metodo = "POST") => pedir(caminho, { method: metodo, body: JSON.stringify(corpo) }),
    entrar, sair, urlInicio: URL_INICIO,
  };

  // ====================================================================
  //  Proteção das páginas
  // ====================================================================
  if (publica) {
    // Já logado? Vai direto para o sistema.
    if (token()) pedir("/api/auth/me").then(() => location.replace(URL_INICIO)).catch(() => sessionStorage.removeItem(CHAVE));
    return;
  }
  if (!token()) { location.replace(URL_LOGIN); return; }

  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("janelas.css", RAIZ).href;
  document.head.append(css);

  // ====================================================================
  //  Formatação e utilidades
  // ====================================================================
  const numero = (n) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const reais = (v) => (v === null || v === undefined ? "-" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
  const data = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "-");
  const dataHora = (iso) => (iso ? `${data(iso)} ${iso.slice(11, 16)}` : "-");
  const plural = (n, um, varios) => `${numero(n)} ${n === 1 ? um : varios}`;
  // Itens unitários em "unidades"; itens fracionados (frios, carnes) em "kg".
  const qtdTexto = (valor, unidade) => (unidade === "kg" ? `${numero(valor)} kg` : plural(valor, "unidade", "unidades"));
  const qtd = (p) => qtdTexto(p.quantidade, p.unidade);
  const peso = (p) => {
    if (p.unidade === "kg") return "vendido por kg"; // a própria unidade já é o quilo
    return p.peso === null || p.peso === undefined ? "peso não informado" : `${numero(p.peso)} kg por unidade`;
  };
  const nomeTransacao = (tipo) => (tipo === "entrada" ? "Entrada" : "Saída");
  const diasDesde = (isoData) => Math.floor((Date.now() - new Date(isoData.slice(0, 10) + "T00:00:00").getTime()) / 86400000);

  // textContent (e não innerHTML): o que vem do banco nunca é interpretado como HTML
  function criar(tag, texto, classe) {
    const el = document.createElement(tag);
    if (texto !== undefined) el.textContent = texto;
    if (classe) el.className = classe;
    return el;
  }
  function icone(classes) {
    const i = document.createElement("i");
    i.className = classes;
    return i;
  }
  function limpar(el, manterPrimeiro) {
    while (el.children.length > (manterPrimeiro ? 1 : 0)) el.lastElementChild.remove();
  }
  function aviso(el, texto) {
    if (el.tagName === "TBODY") {
      const td = criar("td", texto);
      td.colSpan = 7;
      const tr = document.createElement("tr");
      tr.append(td);
      el.replaceChildren(tr);
    } else {
      el.append(criar("p", texto));
    }
  }

  // Validade: classe de cor + texto ("22/11/2026 · vence em 22 dias")
  function infoValidade(iso) {
    if (!iso) return { classe: "sem", texto: "Validade não informada" };
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const dias = Math.round((new Date(iso.slice(0, 10) + "T00:00:00") - hoje) / 86400000);
    const dt = data(iso);
    if (dias < 0) return { classe: "vencido", texto: `${dt} · vencido há ${plural(-dias, "dia", "dias")}` };
    if (dias === 0) return { classe: "vencido", texto: `${dt} · vence hoje` };
    if (dias === 1) return { classe: "perto", texto: `${dt} · vence amanhã` };
    if (dias <= 7) return { classe: "perto", texto: `${dt} · vence em ${dias} dias` };
    if (dias <= 30) return { classe: "atencao", texto: `${dt} · vence em ${dias} dias` };
    return { classe: "ok", texto: `${dt} · faltam ${dias} dias` };
  }

  // Aviso rápido no pé da tela ("Item registrado com sucesso")
  function avisoRapido(texto, tipo) {
    const caixa = criar("div", texto, "toast" + (tipo ? " " + tipo : ""));
    caixa.setAttribute("role", "status");
    document.body.append(caixa);
    setTimeout(() => caixa.classList.add("sumindo"), 3200);
    setTimeout(() => caixa.remove(), 3700);
  }

  // ====================================================================
  //  Janela pequena no meio da tela (a página de trás continua aberta)
  // ====================================================================
  let janelaAberta = null;

  function fecharJanela() {
    if (!janelaAberta) return;
    document.removeEventListener("keydown", janelaAberta.aoTeclar);
    janelaAberta.fundo.remove();
    if (janelaAberta.foco && janelaAberta.foco.focus) janelaAberta.foco.focus();
    janelaAberta = null;
  }

  // montar(corpo, fechar) preenche a janela; pode ser assíncrona.
  function abrirJanela(titulo, montar, largura = 480) {
    fecharJanela();
    const fundo = criar("div", undefined, "jn-fundo");
    const caixa = criar("div", undefined, "jn-caixa");
    caixa.style.maxWidth = largura + "px";
    caixa.setAttribute("role", "dialog");
    caixa.setAttribute("aria-modal", "true");
    caixa.setAttribute("aria-label", titulo);

    const botaoX = criar("button", "X", "jn-fechar");
    botaoX.type = "button";
    botaoX.setAttribute("aria-label", "Fechar");
    botaoX.addEventListener("click", fecharJanela);
    const topo = criar("div", undefined, "jn-topo");
    topo.append(criar("h2", titulo), botaoX);
    const corpo = criar("div", undefined, "jn-corpo");
    caixa.append(topo, corpo);
    fundo.append(caixa);
    document.body.append(fundo);

    const aoTeclar = (e) => { if (e.key === "Escape") fecharJanela(); };
    document.addEventListener("keydown", aoTeclar);
    fundo.addEventListener("mousedown", (e) => { if (e.target === fundo) fecharJanela(); });
    janelaAberta = { fundo, aoTeclar, foco: document.activeElement };

    Promise.resolve(montar(corpo, fecharJanela)).then(() => {
      if (janelaAberta && janelaAberta.fundo !== fundo) return;
      const alvo = caixa.querySelector("input, .jn-botao") || botaoX;
      alvo.focus();
      if (alvo.type === "text") alvo.select(); // texto atual já selecionado: é só digitar por cima

    }).catch((erro) => {
      console.error(erro);
      corpo.replaceChildren(criar("p", "Não foi possível carregar. O back-end está rodando?", "jn-msg erro"));
    });
  }

  // ====================================================================
  //  Alertas (ícone de triângulo): o que está abaixo do estoque mínimo
  // ====================================================================
  async function mostrarAlertas(corpo) {
    const a = await pedir("/api/alertas");
    corpo.replaceChildren();

    corpo.append(criar("p", `Abaixo do estoque mínimo (${a.estoque_baixo.length})`, "jn-secao"));
    if (!a.estoque_baixo.length) corpo.append(criar("p", "Nenhum produto abaixo do mínimo.", "jn-vazio"));
    for (const p of a.estoque_baixo) {
      const falta = Math.max(Number(p.estoque_minimo) - Number(p.quantidade), 0);
      const item = criar("div", undefined, "jn-item");
      item.append(
        criar("strong", p.nome),
        criar("span", `Código do produto: ${p.EAN}`),
        criar("span", `Em estoque: ${qtdTexto(p.quantidade, p.unidade)} · Mínimo: ${qtdTexto(p.estoque_minimo, p.unidade)}`),
        criar("span", `${falta > 0 ? "Faltam " + qtdTexto(falta, p.unidade) + " · " : "No limite · "}Setor: ${p.categoria_nome}`)
      );
      corpo.append(item);
    }

    corpo.append(criar("p", `Lotes atrasados (${a.lotes_atrasados.length})`, "jn-secao"));
    if (!a.lotes_atrasados.length) corpo.append(criar("p", "Nenhum lote atrasado.", "jn-vazio"));
    for (const l of a.lotes_atrasados) {
      const dias = diasDesde(l.data_prevista);
      const item = criar("div", undefined, "jn-item");
      item.append(
        criar("strong", `Lote ${l.codigo} · ${l.produto}`),
        criar("span", `Código do produto: ${l.EAN}`),
        criar("span", `Previsto para ${data(l.data_prevista)} (${dias > 0 ? plural(dias, "dia", "dias") + " de atraso" : "hoje"}) · ${qtdTexto(l.quantidade, l.unidade)}`)
      );
      corpo.append(item);
    }
  }

  // ====================================================================
  //  Notificações (sino): o que foi feito e quando, com selo de "não lidas"
  // ====================================================================
  const sino = document.querySelector("nav .notification");
  function definirSelo(n) {
    if (!sino) return;
    let selo = sino.querySelector(".selo-notificacao");
    if (!n) { if (selo) selo.remove(); return; }
    if (!selo) { selo = criar("span", undefined, "selo-notificacao"); sino.append(selo); }
    selo.textContent = n > 99 ? "99+" : String(n);
    selo.setAttribute("aria-label", `${n} notificações não lidas`);
  }

  async function atualizarSelo() {
    try { definirSelo((await pedir("/api/notificacoes")).nao_lidas); } catch (e) { console.error(e); }
  }

  async function mostrarNotificacoes(corpo) {
    const n = await pedir("/api/notificacoes");
    corpo.replaceChildren();
    if (!n.itens.length) corpo.append(criar("p", "Nenhuma notificação ainda.", "jn-vazio"));
    for (const i of n.itens) {
      const item = criar("div", undefined, "jn-item" + (i.lida ? "" : " nova"));
      const etiqueta = i.tipo === "cadastro" ? "Cadastro" : nomeTransacao(i.tipo);
      const titulo = i.tipo === "cadastro" ? `Produto cadastrado: ${i.produto}` : `${i.produto} — ${qtdTexto(i.quantidade, i.unidade)}`;
      item.append(
        criar("span", etiqueta, `jn-etiqueta ${i.tipo}`),
        criar("strong", titulo),
        criar("span", `${dataHora(i.criado_em)}${i.usuario ? " · por " + i.usuario : ""}`, "jn-data")
      );
      corpo.append(item);
    }
    if (n.nao_lidas > 0) {          // abriu o sino = viu tudo
      await pedir("/api/notificacoes/lidas", { method: "POST" });
      definirSelo(0);
    }
  }

  const triangulo = document.querySelector("nav .fa-triangle-exclamation");
  if (triangulo && triangulo.closest("a")) {
    triangulo.closest("a").addEventListener("click", (e) => { e.preventDefault(); abrirJanela("Alertas de estoque", mostrarAlertas); });
  }
  if (sino) {
    sino.removeAttribute("onclick");
    sino.addEventListener("click", (e) => { e.preventDefault(); abrirJanela("Notificações", mostrarNotificacoes); });
  }

  // ====================================================================
  //  Menu do perfil (foto, nome, senha, sair)
  // ====================================================================
  const painelPerfil = document.getElementById("janelaPerfil");
  const fotoNav = document.getElementById("perfil");
  const fotoPadrao = fotoNav ? fotoNav.getAttribute("src") : "";
  let eu = null;
  let urlFoto = null;
  let avisoPerfil = null; // mensagem a mostrar no menu depois de reconstruí-lo

  window.abrirPerfil = () => { if (painelPerfil) painelPerfil.classList.toggle("aberto"); };
  window.fecharPerfil = () => { if (painelPerfil) painelPerfil.classList.remove("aberto"); };
  window.sairConta = sair;
  document.addEventListener("click", (e) => {   // clicar fora do menu fecha
    if (painelPerfil && painelPerfil.classList.contains("aberto") && !painelPerfil.contains(e.target) && e.target !== fotoNav) fecharPerfil();
  });

  async function carregarFoto() {
    if (urlFoto) { URL.revokeObjectURL(urlFoto); urlFoto = null; }
    if (eu.tem_foto) {
      try { urlFoto = URL.createObjectURL(await pedirBlob("/api/auth/foto")); } catch (e) { console.error(e); }
    }
    const origem = urlFoto || fotoPadrao;
    if (fotoNav) { fotoNav.src = origem; fotoNav.classList.toggle("com-foto", Boolean(urlFoto)); }
    const grande = document.getElementById("pfFoto");
    if (grande) grande.src = origem;
  }

  // Recorta no centro, deixa quadrada (256x256) e converte para JPEG antes de enviar
  async function prepararFoto(arquivo) {
    try {
      const imagem = await createImageBitmap(arquivo);
      const lado = Math.min(imagem.width, imagem.height);
      const tela = document.createElement("canvas");
      tela.width = tela.height = 256;
      const pincel = tela.getContext("2d");
      pincel.fillStyle = "#ffffff"; // fundo branco para PNG com transparência
      pincel.fillRect(0, 0, 256, 256);
      pincel.drawImage(imagem, (imagem.width - lado) / 2, (imagem.height - lado) / 2, lado, lado, 0, 0, 256, 256);
      const blob = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", 0.88));
      if (blob) return blob;
    } catch (e) { /* tenta enviar o arquivo original abaixo */ }
    if (arquivo.size <= 1024 * 1024 && ["image/jpeg", "image/png", "image/webp"].includes(arquivo.type)) return arquivo;
    throw new Error("Não foi possível usar esta imagem. Escolha uma foto JPEG, PNG ou WebP.");
  }

  function montarPerfil() {
    if (!painelPerfil) return;
    const msg = criar("p", "", "pf-msg");
    const dizer = (texto, tipo) => { msg.textContent = texto; msg.className = "pf-msg " + (tipo || ""); };
    if (avisoPerfil) { dizer(avisoPerfil.texto, avisoPerfil.tipo); avisoPerfil = null; }

    const fechar = criar("span", "X", "fecharPerfil");
    fechar.addEventListener("click", fecharPerfil);

    const avatar = criar("div", undefined, "pf-avatar");
    const imagem = document.createElement("img");
    imagem.id = "pfFoto";
    imagem.alt = "Foto de perfil";
    imagem.src = urlFoto || fotoPadrao;
    avatar.append(imagem);

    const nome = criar("h3", eu.nome, "pf-nome");
    nome.id = "pfNome";
    const usuario = criar("p", "@" + eu.usuario, "pf-usuario");

    const arquivo = document.createElement("input");
    arquivo.type = "file";
    arquivo.accept = "image/*";
    arquivo.hidden = true;
    arquivo.addEventListener("change", async () => {
      const escolhido = arquivo.files[0];
      arquivo.value = "";
      if (!escolhido) return;
      dizer("Enviando foto...");
      try {
        const blob = await prepararFoto(escolhido);
        await requisitar("/api/auth/foto", { method: "PUT", body: blob, tipo: blob.type });
        eu.tem_foto = true;
        await carregarFoto();
        avisoPerfil = { texto: "Foto atualizada.", tipo: "ok" };
        montarPerfil();
      } catch (e) { dizer(mensagemDe(e), "erro"); }
    });

    const item = (classeIcone, texto, aoClicar, classe) => {
      const b = criar("button", undefined, classe || "pf-item");
      b.type = "button";
      b.append(icone(classeIcone), document.createTextNode(texto));
      b.addEventListener("click", aoClicar);
      return b;
    };

    const itens = [
      item("fa-solid fa-camera", "Alterar foto de perfil", () => arquivo.click()),
      item("fa-solid fa-pen", "Editar nome", () => { fecharPerfil(); janelaNome(); }),
      item("fa-solid fa-key", "Alterar senha", () => { fecharPerfil(); janelaSenha(); }),
    ];
    if (eu.tem_foto) itens.push(item("fa-solid fa-trash", "Remover foto", () => { fecharPerfil(); janelaRemoverFoto(); }));
    itens.push(item("fa-solid fa-right-from-bracket", "Sair da conta", sair, "pf-item pf-sair"));

    painelPerfil.replaceChildren(fechar, avatar, nome, usuario, document.createElement("hr"), ...itens.slice(0, -1), document.createElement("hr"), itens[itens.length - 1], msg, arquivo);
  }

  function janelaNome() {
    abrirJanela("Editar nome", (corpo, fechar) => {
      const campo = criar("div", undefined, "jn-campo");
      const rotulo = criar("label", "Nome"); rotulo.htmlFor = "jnNome";
      const entrada = document.createElement("input");
      entrada.type = "text"; entrada.id = "jnNome"; entrada.maxLength = 100; entrada.value = eu.nome;
      campo.append(rotulo, entrada);
      const msg = criar("p", "", "jn-msg");
      const cancelar = criar("button", "Cancelar", "jn-botao neutro"); cancelar.type = "button"; cancelar.addEventListener("click", fechar);
      const salvar = criar("button", "Salvar", "jn-botao"); salvar.type = "button";
      const salvarNome = async () => {
        msg.className = "jn-msg"; msg.textContent = "";
        if (!entrada.value.trim()) { msg.className = "jn-msg erro"; msg.textContent = "Digite um nome."; return; }
        salvar.disabled = true;
        try {
          const novo = await pedir("/api/auth/perfil", { method: "PATCH", body: JSON.stringify({ nome: entrada.value.trim() }) });
          eu.nome = novo.nome;
          montarPerfil();
          fechar();
        } catch (e) { msg.className = "jn-msg erro"; msg.textContent = mensagemDe(e); salvar.disabled = false; }
      };
      salvar.addEventListener("click", salvarNome);
      entrada.addEventListener("keydown", (e) => { if (e.key === "Enter") salvarNome(); });
      const botoes = criar("div", undefined, "jn-botoes"); botoes.append(cancelar, salvar);
      corpo.append(campo, msg, botoes);
    }, 400);
  }

  function janelaSenha() {
    abrirJanela("Alterar senha", (corpo, fechar) => {
      const campos = {};
      const fazerCampo = (id, texto) => {
        const bloco = criar("div", undefined, "jn-campo");
        const rotulo = criar("label", texto); rotulo.htmlFor = id;
        const entrada = document.createElement("input");
        entrada.type = "password"; entrada.id = id; entrada.maxLength = 200;
        entrada.autocomplete = id === "jnAtual" ? "current-password" : "new-password";
        bloco.append(rotulo, entrada);
        campos[id] = entrada;
        return bloco;
      };
      const mostrar = criar("label", undefined, "jn-mostrar");
      const caixa = document.createElement("input"); caixa.type = "checkbox";
      caixa.addEventListener("change", () => Object.values(campos).forEach((c) => { c.type = caixa.checked ? "text" : "password"; }));
      mostrar.append(caixa, document.createTextNode("Mostrar senhas"));
      const msg = criar("p", "", "jn-msg");
      const cancelar = criar("button", "Cancelar", "jn-botao neutro"); cancelar.type = "button"; cancelar.addEventListener("click", fechar);
      const salvar = criar("button", "Alterar senha", "jn-botao"); salvar.type = "button";
      const erro = (texto) => { msg.className = "jn-msg erro"; msg.textContent = texto; };

      const enviar = async () => {
        msg.className = "jn-msg"; msg.textContent = "";
        const atual = campos.jnAtual.value, nova = campos.jnNova.value, confirmar = campos.jnConfirmar.value;
        if (!atual || !nova || !confirmar) return erro("Preencha os três campos.");
        if (nova.length < 8) return erro("A nova senha precisa ter pelo menos 8 caracteres.");
        if (nova !== confirmar) return erro("A confirmação não é igual à nova senha.");
        if (nova === atual) return erro("A nova senha precisa ser diferente da atual.");
        salvar.disabled = true;
        try {
          const r = await pedir("/api/auth/senha", { method: "POST", body: JSON.stringify({ senha_atual: atual, senha_nova: nova }) });
          sessionStorage.setItem(CHAVE, r.token); // o login antigo deixou de valer; este é o novo
          corpo.replaceChildren(criar("p", "Senha alterada com sucesso.", "jn-msg ok"));
          const ok = criar("button", "Fechar", "jn-botao"); ok.type = "button"; ok.addEventListener("click", fechar);
          const botoes = criar("div", undefined, "jn-botoes"); botoes.append(ok);
          corpo.append(botoes);
        } catch (e) { erro(mensagemDe(e)); salvar.disabled = false; }
      };
      salvar.addEventListener("click", enviar);
      corpo.addEventListener("keydown", (e) => { if (e.key === "Enter") enviar(); });
      const botoes = criar("div", undefined, "jn-botoes"); botoes.append(cancelar, salvar);
      corpo.append(fazerCampo("jnAtual", "Senha atual"), fazerCampo("jnNova", "Nova senha (mínimo 8 caracteres)"), fazerCampo("jnConfirmar", "Confirmar nova senha"), mostrar, msg, botoes);
    }, 420);
  }

  function janelaRemoverFoto() {
    abrirJanela("Remover foto", (corpo, fechar) => {
      const msg = criar("p", "", "jn-msg");
      const cancelar = criar("button", "Cancelar", "jn-botao neutro"); cancelar.type = "button"; cancelar.addEventListener("click", fechar);
      const remover = criar("button", "Remover", "jn-botao perigo"); remover.type = "button";
      remover.addEventListener("click", async () => {
        remover.disabled = true;
        try {
          await requisitar("/api/auth/foto", { method: "DELETE" });
          eu.tem_foto = false;
          await carregarFoto();
          montarPerfil();
          fechar();
        } catch (e) { msg.className = "jn-msg erro"; msg.textContent = mensagemDe(e); remover.disabled = false; }
      });
      const botoes = criar("div", undefined, "jn-botoes"); botoes.append(cancelar, remover);
      corpo.append(criar("p", "Sua foto será apagada e voltará a imagem padrão."), msg, botoes);
    }, 380);
  }

  async function iniciarPerfil() {
    eu = await pedir("/api/auth/me");
    await carregarFoto();
    montarPerfil();
  }

  // ====================================================================
  //  Pesquisa e filtros por setor (Análise geral e Registrar item)
  // ====================================================================
  const filtros = { busca: "", categorias: [] };
  const filtrosAtivos = () => Boolean(filtros.busca) || filtros.categorias.length > 0;
  const consulta = () => {
    const partes = [];
    if (filtros.busca) partes.push("busca=" + encodeURIComponent(filtros.busca));
    if (filtros.categorias.length) partes.push("categoria=" + filtros.categorias.join(","));
    return partes.length ? "&" + partes.join("&") : "";
  };

  async function montarFerramentas(alvo, aoMudar) {
    const barra = criar("div", undefined, "ferramentas");
    const busca = document.createElement("input");
    busca.type = "search"; busca.className = "busca";
    busca.placeholder = alvo.dataset.placeholder || "Pesquisar...";
    busca.setAttribute("aria-label", busca.placeholder);
    const botao = criar("button", undefined, "botao-filtro");
    botao.type = "button"; botao.setAttribute("aria-expanded", "false");
    const rotuloFiltro = criar("span", "Filtros");
    botao.append(icone("fa-solid fa-filter"), rotuloFiltro);
    const painel = criar("div", undefined, "painel-filtro");
    painel.hidden = true;
    barra.append(busca, botao, painel);
    alvo.replaceChildren(barra);

    // Todos + um item por setor; "Todos" é exclusivo (marcar um desmarca o outro)
    const caixas = [];
    const novaCaixa = (slug, nome) => {
      const rotulo = criar("label"); const caixa = document.createElement("input");
      caixa.type = "checkbox"; caixa.dataset.slug = slug;
      rotulo.append(caixa, document.createTextNode(" " + nome));
      painel.append(rotulo); caixas.push(caixa);
      return caixa;
    };
    const todos = novaCaixa("todos", "Todos"); todos.checked = true;
    (await pedir("/api/categorias")).forEach((s) => novaCaixa(s.slug, s.nome));
    const setores = caixas.filter((c) => c !== todos);

    const atualizar = (alterada) => {
      if (alterada.checked) { if (alterada === todos) setores.forEach((c) => { c.checked = false; }); else todos.checked = false; }
      if (!setores.some((c) => c.checked)) todos.checked = true;
      filtros.categorias = setores.filter((c) => c.checked).map((c) => c.dataset.slug);
      rotuloFiltro.textContent = filtros.categorias.length ? `Filtros (${filtros.categorias.length})` : "Filtros";
    };
    caixas.forEach((c) => c.addEventListener("change", () => { atualizar(c); aoMudar(); }));
    botao.addEventListener("click", () => { painel.hidden = !painel.hidden; botao.setAttribute("aria-expanded", String(!painel.hidden)); });
    document.addEventListener("click", (e) => { if (!painel.hidden && !barra.contains(e.target)) { painel.hidden = true; botao.setAttribute("aria-expanded", "false"); } });

    let espera;
    busca.addEventListener("input", () => { clearTimeout(espera); espera = setTimeout(() => { filtros.busca = busca.value.trim(); aoMudar(); }, 300); });
  }

  // ====================================================================
  //  Registrar item: criar, editar e excluir produtos (a leitura é a lista)
  // ====================================================================
  const numeroDe = (texto) => Number(String(texto).trim().replace(",", "."));

  function janelaProduto(produto) {
    const editando = Boolean(produto);
    abrirJanela(editando ? "Editar item" : "Novo item", async (corpo, fechar) => {
      const setores = await pedir("/api/categorias");
      const c = {};
      const bloco = (id, rotulo, entrada, ajuda, obrigatorio) => {
        const div = criar("div", undefined, "jn-campo");
        const etiqueta = criar("label", rotulo); etiqueta.htmlFor = id;
        if (obrigatorio) etiqueta.append(document.createTextNode(" "), criar("span", "*", "jn-obrigatorio"));
        entrada.id = id; c[id] = entrada;
        div.append(etiqueta, entrada);
        if (ajuda) div.append(criar("p", ajuda, "jn-ajuda"));
        return div;
      };
      const texto = (valor, max, modo) => {
        const i = document.createElement("input");
        i.type = "text"; if (max) i.maxLength = max; if (modo) i.inputMode = modo; i.value = valor ?? "";
        return i;
      };

      const seletorSetor = document.createElement("select");
      const vazia = criar("option", "Escolha o setor..."); vazia.value = ""; seletorSetor.append(vazia);
      for (const s of setores) { const o = criar("option", s.nome); o.value = s.slug; if (produto && produto.categoria === s.slug) o.selected = true; seletorSetor.append(o); }

      const opcoes = criar("div", undefined, "jn-opcoes");
      const radios = [];
      const unidadeEscolhida = () => radios.find((r) => r.checked).value;
      const blocoPeso = bloco("jpPeso", "Peso de cada unidade, em kg (opcional)", texto(produto && produto.peso !== null ? String(produto.peso).replace(".", ",") : "", 10, "decimal"), "Exemplo: 0,5 para um pacote de 500 g.");
      const ajustarUnidade = () => { blocoPeso.style.display = unidadeEscolhida() === "kg" ? "none" : ""; };
      for (const [valor, rotulo] of [["un", "Em unidades (pacotes, garrafas, caixas…)"], ["kg", "Em quilos (kg): itens vendidos por peso, como queijo ou carne"]]) {
        const etiqueta = criar("label", undefined, "jn-opcao");
        const radio = document.createElement("input");
        radio.type = "radio"; radio.name = "jpUnidade"; radio.value = valor;
        radio.checked = (produto ? produto.unidade : "un") === valor;
        radio.addEventListener("change", ajustarUnidade);
        etiqueta.append(radio, document.createTextNode(rotulo)); opcoes.append(etiqueta); radios.push(radio);
      }
      const blocoUnidade = criar("div", undefined, "jn-campo");
      blocoUnidade.append(criar("label", "Como este item é contado?"), opcoes);
      ajustarUnidade();

      corpo.append(
        bloco("jpNome", "Nome do produto", texto(produto && produto.nome, 100), "Como o item vai aparecer nas listas.", true),
        bloco("jpEAN", "Código de barras (EAN)", texto(produto && produto.EAN, 13, "numeric"), "Somente números, de 8 a 13 dígitos (o número impresso abaixo das barras).", true),
        bloco("jpSetor", "Setor", seletorSetor, null, true),
        blocoUnidade, blocoPeso,
        bloco("jpDescricao", "Descrição (opcional)", texto(produto && produto.descricao, 255), "Ex.: marca, tamanho, tipo."),
        bloco("jpMinimo", "Estoque mínimo", texto(produto ? String(produto.estoque_minimo).replace(".", ",") : "0", 12, "decimal"), "Quando o estoque ficar igual ou abaixo desse número, o item aparece nos Alertas.")
      );

      if (editando) {
        corpo.append(criar("p", `Estoque atual: ${qtd(produto)}. A quantidade só muda quando há entradas e saídas.`, "jn-ajuda"));
      } else {
        const grupo = criar("fieldset", undefined, "jn-grupo");
        grupo.append(criar("legend", "Entrada inicial no estoque (opcional)"),
          criar("p", "Preencha se o item já chegou. Deixe em branco para cadastrar sem estoque.", "jn-ajuda"));
        const linha = criar("div", undefined, "jn-linha");
        linha.append(bloco("jpQtd", "Quantidade", texto("", 12, "decimal")), bloco("jpLote", "Lote", texto("", 30)));
        const data_ = document.createElement("input"); data_.type = "date";
        grupo.append(linha, bloco("jpValidade", "Data de validade", data_));
        corpo.append(grupo);
      }

      const msg = criar("p", "", "jn-msg");
      const cancelar = criar("button", "Cancelar", "jn-botao neutro"); cancelar.type = "button"; cancelar.addEventListener("click", fechar);
      const salvar = criar("button", editando ? "Salvar alterações" : "Registrar item", "jn-botao"); salvar.type = "button";
      const botoes = criar("div", undefined, "jn-botoes"); botoes.append(cancelar, salvar);
      corpo.append(msg, botoes);
      corpo.addEventListener("input", () => { if (msg.classList.contains("erro")) { msg.textContent = ""; msg.className = "jn-msg"; } }); // some ao corrigir

      const enviar = async () => {
        msg.className = "jn-msg"; msg.textContent = "";
        const erros = [];
        const nome = c.jpNome.value.trim(), ean = c.jpEAN.value.trim(), setor = c.jpSetor.value, unidade = unidadeEscolhida();
        if (!nome) erros.push("• Digite o nome do produto.");
        if (!/^\d{8,13}$/.test(ean)) erros.push("• O código de barras deve ter de 8 a 13 números, sem espaços.");
        if (!setor) erros.push("• Escolha o setor.");
        const minimo = c.jpMinimo.value.trim() === "" ? 0 : numeroDe(c.jpMinimo.value);
        if (!(minimo >= 0)) erros.push("• O estoque mínimo precisa ser um número (0 ou mais).");
        let peso_ = null;
        if (unidade === "un" && c.jpPeso.value.trim() !== "") { peso_ = numeroDe(c.jpPeso.value); if (!(peso_ >= 0)) erros.push("• O peso precisa ser um número, em kg."); }
        if (editando && unidade === "un" && !Number.isInteger(Number(produto.quantidade))) {
          erros.push(`• Este item tem ${qtdTexto(produto.quantidade, "kg")} em estoque, então não dá para contá-lo em unidades.`);
        }
        let quantidade = 0, lote = "", validade = "";
        if (!editando) {
          if (c.jpQtd.value.trim() !== "") {
            quantidade = numeroDe(c.jpQtd.value);
            if (!(quantidade >= 0)) erros.push("• A quantidade inicial precisa ser um número (0 ou mais).");
            else if (unidade === "un" && !Number.isInteger(quantidade)) erros.push("• Em unidades, a quantidade precisa ser um número inteiro (sem vírgula).");
          }
          lote = c.jpLote.value.trim(); validade = c.jpValidade.value;
          if (!(quantidade > 0) && (lote || validade)) erros.push("• Para informar lote ou validade, preencha também a quantidade inicial.");
        }
        if (erros.length) { msg.className = "jn-msg erro"; msg.textContent = erros.join("\n"); return; }

        const dados = { nome, EAN: ean, categoria: setor, unidade, peso: peso_, descricao: c.jpDescricao.value.trim() || null, estoque_minimo: minimo };
        if (!editando && quantidade > 0) {
          dados.quantidade = quantidade;
          if (lote || validade) {
            const hoje = new Date().toLocaleDateString("pt-BR").replace(/\//g, "");
            dados.lote = { codigo: lote || "L" + hoje, ...(validade ? { validade } : {}) };
          }
        }
        salvar.disabled = true;
        try {
          await pedir(editando ? `/api/produtos/${produto.id}` : "/api/produtos", { method: editando ? "PATCH" : "POST", body: JSON.stringify(dados) });
          fechar();
          avisoRapido(editando ? "Item atualizado com sucesso." : "Item registrado com sucesso.");
          recarregar('[data-dados="registrar"]');
        } catch (e) { msg.className = "jn-msg erro"; msg.textContent = mensagemDe(e); salvar.disabled = false; }
      };
      salvar.addEventListener("click", enviar);
      corpo.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT" && e.target.type !== "radio") { e.preventDefault(); enviar(); } });
    }, 520);
  }

  function janelaExcluir(produto) {
    abrirJanela("Excluir item", (corpo, fechar) => {
      const msg = criar("p", "", "jn-msg");
      const cancelar = criar("button", "Cancelar", "jn-botao neutro"); cancelar.type = "button"; cancelar.addEventListener("click", fechar);
      const excluir = criar("button", "Sim, excluir", "jn-botao perigo"); excluir.type = "button";
      excluir.addEventListener("click", async () => {
        excluir.disabled = true;
        try {
          await pedir(`/api/produtos/${produto.id}`, { method: "DELETE" });
          fechar();
          avisoRapido("Item excluído.");
          recarregar('[data-dados="registrar"]');
        } catch (e) {
          msg.className = "jn-msg erro";
          msg.textContent = e.status === 409 ? "Este item já tem entradas ou saídas registradas, por isso não pode ser excluído." : mensagemDe(e);
          excluir.disabled = false;
        }
      });
      const botoes = criar("div", undefined, "jn-botoes"); botoes.append(cancelar, excluir);
      corpo.append(criar("p", `Tem certeza que deseja excluir “${produto.nome}”?`),
        criar("p", "Isso não pode ser desfeito. Só é possível excluir itens que ainda não tiveram entrada nem saída.", "jn-ajuda"), msg, botoes);
    }, 420);
  }

  // ====================================================================
  //  Imprimir o relatório de inventário (movimentações dos últimos dias)
  // ====================================================================
  function montarImpressao(dados, total, dias) {
    const antiga = document.getElementById("areaImpressao"); if (antiga) antiga.remove();
    const area = criar("div"); area.id = "areaImpressao";
    const agora = new Date();
    const inicio = new Date(agora.getTime() - dias * 86400000);
    const dataLocal = (d) => d.toLocaleDateString("pt-BR");
    const entradas = dados.filter((m) => m.transacao === "entrada").length;

    const tabela = document.createElement("table");
    const topo = document.createElement("tr");
    for (const nome of ["Data", "Produtos", "Transação", "Quantidade", "Preço de custo", "Preço de venda", "Código", "Lote", "Validade", "Fornecedor"]) topo.append(criar("th", nome));
    const cabecalho = document.createElement("thead"); cabecalho.append(topo);
    const corpo = document.createElement("tbody");
    for (const m of dados) {
      const linha = document.createElement("tr");
      for (const valor of [dataHora(m.criado_em), m.produto, nomeTransacao(m.transacao), qtdTexto(m.quantidade, m.unidade), reais(m.preco_custo), reais(m.preco_venda),
                           m.codigo, m.lote || "-", m.validade ? data(m.validade) : "-", m.fornecedor || "-"]) linha.append(criar("td", valor));
      corpo.append(linha);
    }
    tabela.append(cabecalho, corpo);
    area.append(
      criar("h1", "Relatório de inventário"),
      criar("p", `Movimentações ${dias === 1 ? "do último dia" : "dos últimos " + dias + " dias"} (de ${dataLocal(inicio)} a ${dataLocal(agora)})`),
      criar("p", `Gerado em ${dataLocal(agora)} às ${agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}${eu ? " por " + eu.nome : ""}`),
      tabela,
      criar("p", `Total: ${plural(dados.length, "movimentação", "movimentações")} (${plural(entradas, "entrada", "entradas")} e ${plural(dados.length - entradas, "saída", "saídas")})${total > dados.length ? ` · mostrando as ${dados.length} mais recentes de ${total}` : ""}.`)
    );
    document.body.append(area);
    window.addEventListener("afterprint", () => area.remove(), { once: true });
  }

  function abrirImpressao() {
    abrirJanela("Imprimir relatório", (corpo, fechar) => {
      const campo = criar("div", undefined, "jn-campo");
      const rotulo = criar("label", "Quais movimentações imprimir?"); rotulo.htmlFor = "jnPeriodo";
      const seletor = document.createElement("select"); seletor.id = "jnPeriodo";
      for (const [dias, texto] of [[1, "Do último dia"], [3, "Dos últimos 3 dias"], [7, "Dos últimos 7 dias"], [15, "Dos últimos 15 dias"], [30, "Dos últimos 30 dias"]]) {
        const o = criar("option", texto); o.value = dias; if (dias === 3) o.selected = true; seletor.append(o);
      }
      campo.append(rotulo, seletor, criar("p", "A lista traz as entradas e saídas do período, no mesmo formato da Análise geral.", "jn-ajuda"));
      const msg = criar("p", "", "jn-msg");
      const cancelar = criar("button", "Cancelar", "jn-botao neutro"); cancelar.type = "button"; cancelar.addEventListener("click", fechar);
      const imprimir = criar("button", undefined, "jn-botao"); imprimir.type = "button";
      imprimir.append(icone("fa-solid fa-print"), document.createTextNode(" Imprimir"));
      imprimir.addEventListener("click", async () => {
        const dias = Number(seletor.value);
        imprimir.disabled = true; msg.className = "jn-msg"; msg.textContent = "Preparando a lista...";
        try {
          const r = await pedir(`/api/relatorios/analise-geral?dias=${dias}&limite=500`);
          if (!r.dados.length) {
            msg.className = "jn-msg erro";
            msg.textContent = `Nenhuma movimentação ${dias === 1 ? "no último dia" : "nos últimos " + dias + " dias"}. Escolha um período maior.`;
            imprimir.disabled = false; return;
          }
          montarImpressao(r.dados, r.total, dias);
          fechar();
          setTimeout(() => window.print(), 150);
        } catch (e) { msg.className = "jn-msg erro"; msg.textContent = mensagemDe(e); imprimir.disabled = false; }
      });
      const botoes = criar("div", undefined, "jn-botoes"); botoes.append(cancelar, imprimir);
      corpo.append(campo, msg, botoes);
    }, 420);
  }

  // ====================================================================
  //  Orientação: página atual no menu e dicas nos ícones
  // ====================================================================
  function orientar() {
    const atual = location.pathname.split("/").pop().toLowerCase();
    document.querySelectorAll("aside .lateral").forEach((botao) => {
      const m = /'([^']+)'/.exec(botao.getAttribute("onclick") || "");
      if (m && m[1].split("/").pop().toLowerCase() === atual) { botao.classList.add("atual"); botao.setAttribute("aria-current", "page"); }
    });
    for (const [seletor, dica] of [["nav .fa-triangle-exclamation", "Alertas de estoque"], ["nav .fa-calendar", "Calendário"], ["nav .fa-bell", "Notificações"]]) {
      const ancora = document.querySelector(seletor); const a = ancora && ancora.closest("a");
      if (a) { a.title = dica; a.setAttribute("aria-label", dica); }
    }
    if (fotoNav) { fotoNav.title = "Minha conta"; fotoNav.alt = "Minha conta"; }
  }

  // ====================================================================
  //  Telas
  // ====================================================================
  const desenhar = {
    // Entrada, Saída e Produtos: cartões com os produtos do banco
    produtos(el, { dados, total }) {
      limpar(el);
      document.querySelectorAll('[data-campo="total_produtos"]').forEach((e) => (e.textContent = numero(total)));
      const movimento = el.dataset.movimento; // "entrada" ou "saida" nas páginas de Entrada e Saída
      if (!dados.length) {
        return aviso(el, movimento === "entrada" ? "Nenhum produto deu entrada ainda." : movimento === "saida" ? "Nenhum produto saiu ainda." : "Nenhum produto cadastrado no banco.");
      }
      const detalhado = el.dataset.modelo === "detalhado";
      for (const p of dados) {
        const cartao = criar(detalhado ? "article" : "div", undefined, "produtos");
        cartao.dataset.categoria = p.categoria; // usado pelo filtro (check) de saida.js

        // Validade bem visível: na Entrada é a do lote que chegou; na Saída, a do lote de onde saiu
        // (se a saída não indicou o lote, mostra a do lote mais antigo em estoque); em Produtos, a próxima a vencer.
        let validade, rotulo = "Validade", lote = null;
        if (movimento === "entrada") { validade = p.validade_entrada; lote = p.lote_entrada; }
        else if (movimento === "saida") {
          validade = p.validade_saida; lote = p.lote_saida;
          if (!validade && p.validade_proxima) { validade = p.validade_proxima; rotulo = "Validade do lote mais antigo"; }
        } else { validade = p.validade_proxima; rotulo = "Próxima validade"; }
        const v = infoValidade(validade);

        const extra = [lote ? `Lote ${lote}` : null, peso(p), detalhado ? `EAN ${p.EAN}` : null].filter(Boolean).join(" · ");
        cartao.append(
          criar("span", p.categoria_nome, detalhado ? "categoria" : "chip-setor"),
          criar("h3", p.nome), // só o nome do produto fica em texto grande
          criar("p", `Quantidade: ${qtd(p)}`, "linha-qtd")
        );
        if (movimento) {
          cartao.append(criar("p", `${movimento === "entrada" ? "Data de entrada" : "Data de saída"}: ${data(p["ultima_" + movimento])}`, "linha-data"));
        }
        cartao.append(
          criar("p", validade ? `${rotulo}: ${v.texto}` : v.texto, `chip-validade ${v.classe}`),
          criar("p", (detalhado && p.descricao ? p.descricao + " · " : "") + extra, "linha-extra")
        );
        if (p.estoque_baixo) cartao.append(criar("span", "Estoque baixo", "selo-baixo"));
        el.append(cartao);
      }
      if (typeof check === "function") check(); // reaplica os filtros marcados
    },

    // Histórico de movimentações
    historico(el, { dados }) {
      limpar(el);
      if (!dados.length) return aviso(el, "Nenhuma movimentação registrada.");
      for (const m of dados) {
        const bloco = criar("div", undefined, "movimentacao");
        bloco.append(criar("h2", m.produto), criar("p", nomeTransacao(m.tipo), m.tipo),
          criar("p", `Quantidade: ${qtd(m)}`, "qt"), criar("p", dataHora(m.criado_em)));
        el.append(bloco);
      }
    },

    // Fornecedores: Nome | Telefone | Produtos | Valores (um fornecedor pode vender vários produtos)
    fornecedores(el, lista) {
      limpar(el);
      if (!lista.length) return aviso(el, "Nenhum fornecedor cadastrado.");
      for (const f of lista) {
        const linha = document.createElement("tr");
        const colunaProdutos = criar("td");
        const colunaValores = criar("td");
        if (!f.produtos.length) { colunaProdutos.textContent = "-"; colunaValores.textContent = "-"; }
        for (const p of f.produtos) { colunaProdutos.append(criar("div", p.nome)); colunaValores.append(criar("div", reais(p.valor))); }
        linha.append(criar("td", f.nome), criar("td", f.telefone || "-"), colunaProdutos, colunaValores);
        el.append(linha);
      }
    },

    // Análise geral: Produtos | Preço de custo | Preço de venda | Código | Lote | Validade | Fornecedor | Transação
    analise(el, { dados }) {
      limpar(el);
      if (!dados.length) return aviso(el, filtrosAtivos() ? "Nenhum resultado para essa pesquisa ou filtro." : "Nenhuma movimentação registrada ainda.");
      for (const m of dados) {
        const celulaValidade = criar("td");
        if (m.validade) {
          const v = infoValidade(m.validade);
          const chip = criar("span", data(m.validade), `chip-validade ${v.classe}`);
          chip.title = v.texto;
          celulaValidade.append(chip);
        } else {
          celulaValidade.textContent = "-";
        }
        const linha = document.createElement("tr");
        linha.append(criar("td", m.produto), criar("td", reais(m.preco_custo)), criar("td", reais(m.preco_venda)),
          criar("td", m.codigo), criar("td", m.lote || "-"), celulaValidade, criar("td", m.fornecedor || "-"), criar("td", nomeTransacao(m.transacao)));
        el.append(linha);
      }
    },

    // Registrar item: lista dos produtos com os botões Editar e Excluir
    registrar(el, { dados, total }) {
      limpar(el);
      document.querySelectorAll('[data-campo="total_produtos"]').forEach((e) => (e.textContent = numero(total)));
      if (!dados.length) return aviso(el, filtrosAtivos() ? "Nenhum item encontrado para essa pesquisa ou filtro." : "Nenhum item cadastrado ainda. Clique em “Novo item” para começar.");
      for (const p of dados) {
        const celulaNome = criar("td", undefined, "nome");
        celulaNome.append(criar("strong", p.nome));
        if (p.descricao) celulaNome.append(criar("small", p.descricao));
        const celulaEstoque = criar("td", qtd(p));
        if (p.estoque_baixo) celulaEstoque.append(document.createElement("br"), criar("span", "Estoque baixo", "selo-baixo"));
        const botao = (classeIcone, texto, aoClicar, classe) => {
          const b = criar("button", undefined, "acao" + (classe ? " " + classe : ""));
          b.type = "button"; b.title = `${texto} “${p.nome}”`;
          b.append(icone(classeIcone), document.createTextNode(texto));
          b.addEventListener("click", aoClicar);
          return b;
        };
        const acoes = criar("td", undefined, "acoes");
        acoes.append(botao("fa-solid fa-pen", "Editar", () => janelaProduto(p)), botao("fa-solid fa-trash", "Excluir", () => janelaExcluir(p), "excluir"));
        const linha = document.createElement("tr");
        linha.append(celulaNome, criar("td", p.categoria_nome), criar("td", p.EAN), criar("td", p.unidade === "kg" ? "Em quilos (kg)" : "Em unidades"),
          celulaEstoque, criar("td", qtdTexto(p.estoque_minimo, p.unidade)), acoes);
        el.append(linha);
      }
    },

    // Relatórios Gerais e Desempenho App: lista de produtos (mantém o título <h2>)
    "resumo-produtos"(el, resumo) {
      limpar(el, true);
      if (!resumo.produtos.length) return aviso(el, "Nenhum produto cadastrado.");
      for (const p of resumo.produtos) {
        const linha = criar("div", undefined, "produto");
        linha.append(criar("span", p.nome), criar("span", p.categoria_nome));
        if (!el.hasAttribute("data-sem-status")) {
          linha.append(p.estoque_baixo ? criar("strong", "Estoque baixo", "alerta") : criar("strong", "Estoque normal"));
        }
        el.append(linha);
      }
    },

    // Relatório de inventário (mantém o título <h2>)
    inventario(el, lista) {
      limpar(el, true);
      if (!lista.length) return aviso(el, "Nenhum produto cadastrado.");
      for (const p of lista) {
        el.append(criar("h3", p.nome),
          criar("h4", `${p.categoria_nome} · saldo ${qtd(p)} · entradas ${qtdTexto(p.entradas, p.unidade)} · saídas ${qtdTexto(p.saidas, p.unidade)}`));
      }
    },

    // Balanço de estoque: anteriores / em andamento / futuros (mantém o título <h4>)
    balancos(el, grupos) {
      limpar(el, true);
      const lista = grupos[el.dataset.grupo] || [];
      if (!lista.length) return el.append(criar("h2", "nenhum"));
      for (const b of lista) {
        el.append(criar("h2", `${b.tipo === "contagem" ? "Contagem" : "Balanço"} ${data(b.data_prevista)}: ${b.descricao}`));
      }
    },
  };

  const origem = document.body.dataset.origem; // "app" na página Desempenho
  const fonte = (el) => {
    switch (el.dataset.dados) {
      case "produtos": {
        const m = el.dataset.movimento; // só quem já deu entrada / já saiu, o mais recente primeiro
        return "/api/produtos?limite=500" + (m ? `&movimento=${m}&ordenar=ultima_${m}&direcao=desc` : "");
      }
      case "inventario": return "/api/relatorios/inventario";
      case "historico": return "/api/movimentacoes?limite=200";
      case "analise": return "/api/relatorios/analise-geral?limite=200" + consulta();
      case "registrar": return "/api/produtos?limite=500" + consulta();
      case "fornecedores": return "/api/fornecedores";
      case "balancos": return "/api/balancos";
      case "resumo-produtos": return origem === "app" ? "/api/relatorios/app" : "/api/relatorios/gerais";
      default: return null;
    }
  };

  function preencherCampos(r) {
    // unidades e quilos nunca são somados juntos
    const total = (o) => (o.kg > 0 ? (o.unidades > 0 ? `${qtdTexto(o.unidades, "un")} e ${numero(o.kg)} kg` : `${numero(o.kg)} kg`) : qtdTexto(o.unidades, "un"));
    const valores = {
      produtos_cadastrados: numero(r.produtos_cadastrados),
      entradas: total(r.entradas),
      estoque_baixo: r.estoque_baixo === undefined ? "-" : plural(r.estoque_baixo, "produto", "produtos"),
    };
    if (r.saidas) {
      valores.saidas = total(r.saidas);
      valores.saldo = (r.saldo.unidades > 0 || r.saldo.kg > 0 ? "+" : "") + total(r.saldo);
    }
    document.querySelectorAll("[data-campo]").forEach((el) => {
      if (valores[el.dataset.campo] !== undefined) el.textContent = valores[el.dataset.campo];
    });
  }

  const BLOCOS_COM_TITULO = ["resumo-produtos", "inventario", "balancos"];
  const FALHA = "Não foi possível carregar os dados do banco. O back-end está rodando?";

  async function desenharBloco(el, buscar) {
    try {
      const caminho = fonte(el);
      desenhar[el.dataset.dados](el, await (buscar ? buscar(caminho) : pedir(caminho)));
    } catch (erro) {
      console.error(erro);
      limpar(el, BLOCOS_COM_TITULO.includes(el.dataset.dados));
      aviso(el, FALHA);
    }
  }
  const recarregar = (seletor) => Promise.all([...document.querySelectorAll(seletor)].map((el) => desenharBloco(el)));

  async function iniciar() {
    const cache = {};
    const buscar = (caminho) => (cache[caminho] ||= pedir(caminho));

    orientar();
    iniciarPerfil().catch((e) => console.error(e));
    atualizarSelo();

    const barra = document.getElementById("ferramentas");
    if (barra) montarFerramentas(barra, () => recarregar('[data-dados="analise"], [data-dados="registrar"]')).catch((e) => console.error(e));
    const novoItem = document.getElementById("botaoNovoItem");
    if (novoItem) novoItem.addEventListener("click", () => janelaProduto(null));
    const imprimir = document.getElementById("botaoImprimir");
    if (imprimir) imprimir.addEventListener("click", abrirImpressao);

    await Promise.all([...document.querySelectorAll("[data-dados]")].map((el) => desenharBloco(el, buscar)));

    if (document.querySelector("[data-campo]:not([data-campo='total_produtos'])")) {
      try { preencherCampos(await buscar(origem === "app" ? "/api/relatorios/app" : "/api/relatorios/gerais")); }
      catch (erro) { console.error(erro); }
    }
  }
  iniciar();
})();
