const box = document.getElementsByName('categoria');

const produtos = document.getElementsByClassName('produtos');

// "Todos" é exclusivo: marcar Todos desmarca os setores e marcar um setor desmarca Todos.
// Se nada ficar marcado, volta para Todos (a lista nunca fica sem explicação do que está sendo mostrado).
function check(alterado){

    const todos = Array.from(box).find((b) => b.dataset.categoria === "todos");
    const setores = Array.from(box).filter((b) => b !== todos);

    if (alterado && alterado.checked){
        if (alterado === todos){
            setores.forEach((b) => { b.checked = false; });
        }else if (todos){
            todos.checked = false;
        }
    }

    if (todos && !setores.some((b) => b.checked)){
        todos.checked = true;
    }

    const selecionados = setores.filter((b) => b.checked).map((b) => b.dataset.categoria);

    for (let i = 0; i < produtos.length; i++){
        produtos[i].hidden = selecionados.length > 0 && !selecionados.includes(produtos[i].dataset.categoria);
    }
}

Array.from(box).forEach((b) => b.addEventListener('change', () => check(b)));
check();

// Botão "Filtros": mostra ou esconde o painel com os setores
const botaoFiltro = document.getElementById('abrirFiltro');
const painelFiltro = document.querySelector('.filtroM');

function mostrarFiltro(visivel){
    painelFiltro.style.display = visivel ? '' : 'none';
    botaoFiltro.setAttribute('aria-expanded', String(visivel));
}

if (botaoFiltro && painelFiltro){
    mostrarFiltro(false);
    botaoFiltro.addEventListener('click', () => mostrarFiltro(painelFiltro.style.display === 'none'));
}

const janelaPerfil = document.getElementById("janelaPerfil");

function abrirPerfil() {
    janelaPerfil.classList.add("aberto");
}

function fecharPerfil() {
    janelaPerfil.classList.remove("aberto");
}

function sairConta() {
    window.location.href = "../login.html";
}


