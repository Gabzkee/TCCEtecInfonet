import React, { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View} from 'react-native';
import styles from './Estilo';
import { CameraView, useCameraPermissions } from 'expo-camera';

const API_INICIAL = 'http://10.0.2.2:3000';


class ErroApi extends Error {

  constructor(message, status) {

    super(message);
    this.status = status;

  }
}

function numeroDoCampo(valor) {

  return Number(String(valor).trim().replace(',', '.'));

}

export default function App() {

  const [permissao, solicitarPermissao] = useCameraPermissions();

  const [apiUrl, setApiUrl] = useState(API_INICIAL);
  const [token, setToken] = useState('');

  const [nomeUsuario, setNomeUsuario] = useState('');
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');

  const [carregando, setCarregando] = useState(false);
  const [escaneando, setEscaneando] = useState(false);

  const [aba, setAba] = useState('estoque');

  const [categorias, setCategorias] = useState([]);
  const [produtos, setProdutos] = useState([]);
  const [busca, setBusca] = useState('');
  const [codigo, setCodigo] = useState('');
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [unidade, setUnidade] = useState('un');
  const [quantidade, setQuantidade] = useState('');

  const [produtoSelecionado, setProdutoSelecionado] = useState(null);
  const [tipoMovimento, setTipoMovimento] = useState('entrada');

  const [preco, setPreco] = useState('');

  async function requisitar(caminho, opcoes = {}) {

    const base = apiUrl.trim().replace(/\/+$/, '');

    if (!/^https?:\/\/.+/i.test(base)) {
      throw new Error('Informe o endereço do servidor, incluindo http:// ou https://.');
    }

    const cabecalhos = { 'X-Origem': 'app' };
    
    if (opcoes.body !== undefined) cabecalhos['Content-Type'] = 'application/json';

    const tokenDaRequisicao = opcoes.tokenOverride || token;

    if (opcoes.auth !== false && tokenDaRequisicao) {
      cabecalhos.Authorization = `Bearer ${tokenDaRequisicao}`;
    }

    const resposta = await fetch(`${base}${caminho}`, {
      method: opcoes.method || 'GET',
      headers: cabecalhos,
      body: opcoes.body === undefined ? undefined : JSON.stringify(opcoes.body)
    });

    const texto = await resposta.text();

    let dados = {};

    if (texto) {
      try {
        dados = JSON.parse(texto);
      } catch {
        dados = { erro: texto };
      }
    }

    if (!resposta.ok) {
      const detalhes = Array.isArray(dados.detalhes) ? ` ${dados.detalhes.join(' ')}` : '';

      throw new ErroApi(`${dados.erro || dados.mensagem || 'Falha ao falar com o servidor.'}${detalhes}`, resposta.status);

    }
    return dados;
  }

  function encerrarSessao() {

    setToken('');
    setNomeUsuario('');
    setProdutos([]);
    setCategorias([]);
    setProdutoSelecionado(null);
    setCodigo('');
    setBusca('');
    setNome('');
    setQuantidade('');
    setPreco('');
    setSenha('');
    setAba('estoque');

  }

  async function buscarDados(tokenDaSessao) {
    const [listaCategorias, listaProdutos] = await Promise.all([

      requisitar('/api/categorias', { tokenOverride: tokenDaSessao }),
      requisitar('/api/produtos?limite=500&ordenar=nome', { tokenOverride: tokenDaSessao })

    ]);

    setCategorias(listaCategorias);
    setCategoria((atual) => atual || listaCategorias[0]?.slug || '');
    setProdutos(listaProdutos.dados || []);

  }

  async function atualizarProdutos() {
    try {
      setCarregando(true);

      const lista = await requisitar('/api/produtos?limite=500&ordenar=nome');

      setProdutos(lista.dados || []);
      setProdutoSelecionado((atual) => {
        if (!atual) return null;
        return (lista.dados || []).find((item) => item.id === atual.id) || null;
      });

    } catch (erro) {
      tratarErro(erro);
    } finally {
      setCarregando(false);
    }
  }

  function tratarErro(erro) {
    if (erro.status === 401) {
      encerrarSessao();

      Alert.alert('Sessão expirada', 'Entre novamente para continuar.');
      return;
    }

    Alert.alert('Não foi possível concluir', erro.message || 'Verifique sua conexão com o servidor.');
  }

  async function fazerLogin() {

    if (!usuario.trim() || !senha) {
      Alert.alert('Atenção', 'Informe usuário e senha.');
      return;
    }

    try {
      setCarregando(true);
      const saude = await requisitar('/api/saude', { auth: false });
      if (saude.status !== 'ok') throw new Error('O banco de dados não está disponível.');

      const sessao = await requisitar('/api/auth/login', {
        
        method: 'POST',
        auth: false,
        body: { usuario: usuario.trim(), senha }

      });

      await buscarDados(sessao.token);
      setToken(sessao.token);
      setNomeUsuario(sessao.usuario?.nome || sessao.usuario?.usuario || usuario.trim());
      setSenha('');

    } catch (erro) {
      tratarErro(erro);
    } finally {
      setCarregando(false);
    }
  }

  async function consultarCodigo(valor = codigo) {
    
    const ean = valor.trim();

    if (!/^\d{8,13}$/.test(ean)) {

      Alert.alert('Código inválido', 'Digite ou leia um código de barras com 8 a 13 números.');
      return;
    }

    setCodigo(ean);
    setProdutoSelecionado(null);

    try {

      setCarregando(true);

      const produto = await requisitar(`/api/produtos/ean/${encodeURIComponent(ean)}`);

      setProdutoSelecionado(produto);
      setBusca('');
      setAba('movimentar');

    } catch (erro) {
      if (erro.status === 404) {

        setProdutoSelecionado(null);
        setNome('');
        setCategoria(categorias[0]?.slug || '');
        setAba('cadastrar');

        Alert.alert('Produto não encontrado', 'Preencha os dados para cadastrá-lo no estoque.');
      } else {
        tratarErro(erro);
      }
    } finally {
      setCarregando(false);
    }
  }

  function selecionarProduto(produto) {

    setProdutoSelecionado(produto);
    setCodigo(produto.EAN);
    setQuantidade('');
    setPreco('');
    setAba('movimentar');

  }

  function lerCodigo(resultado) {
    const ean = resultado.data;

    setEscaneando(false);
    setCodigo(ean);
    consultarCodigo(ean);
  }

  async function registrarMovimento() {

    const valorQuantidade = numeroDoCampo(quantidade);
    const valorPreco = preco.trim() ? numeroDoCampo(preco) : undefined;

    if (!produtoSelecionado) {
      Alert.alert('Selecione um produto', 'Consulte um código de barras ou escolha um produto do estoque.');
      return;
    }

    if (!Number.isFinite(valorQuantidade) || valorQuantidade <= 0) {
      Alert.alert('Quantidade inválida', 'Informe uma quantidade maior que zero.');
      return;
    }

    if (produtoSelecionado.unidade === 'un' && !Number.isInteger(valorQuantidade)) {
      Alert.alert('Quantidade inválida', 'Este produto é contado em unidades inteiras.');
      return;
    }

    if (tipoMovimento === 'saida' && valorQuantidade > Number(produtoSelecionado.quantidade)) {
      Alert.alert('Estoque insuficiente', `Disponível: ${produtoSelecionado.quantidade} ${produtoSelecionado.unidade}.`);
      return;
    }

    if (valorPreco !== undefined && (!Number.isFinite(valorPreco) || valorPreco < 0)) {
      Alert.alert('Preço inválido', 'Informe um preço válido ou deixe o campo vazio.');
      return;
    }

    const dados = {
      produto_id: produtoSelecionado.id,
      tipo: tipoMovimento,
      quantidade: valorQuantidade
    };

    if (valorPreco !== undefined) {
      dados[tipoMovimento === 'entrada' ? 'preco_custo' : 'preco_venda'] = valorPreco;
    }

    try {
      
      setCarregando(true);

      const resultado = await requisitar('/api/movimentacoes', { method: 'POST', body: dados });
      const atualizado = { ...produtoSelecionado, quantidade: resultado.produto.quantidade };

      setProdutoSelecionado(atualizado);
      setProdutos((atuais) => atuais.map((item) => (
        item.id === atualizado.id ? { ...item, quantidade: atualizado.quantidade } : item

      )));
      
      setQuantidade('');
      setPreco('');
      Alert.alert('Movimentação registrada', `Saldo atual: ${resultado.produto.quantidade} ${resultado.produto.unidade}.`);
    
    } catch (erro) {
      tratarErro(erro);
    } finally {
      setCarregando(false);
    }
  }

  async function cadastrarProduto() {

    const ean = codigo.trim();
    const valorQuantidade = quantidade.trim() ? numeroDoCampo(quantidade) : 0;

    if (!/^\d{8,13}$/.test(ean)) {
      Alert.alert('Código inválido', 'Informe um código de barras com 8 a 13 números.');
      return;
    }

    if (!nome.trim() || !categoria) {
      Alert.alert('Campos obrigatórios', 'Informe o nome e a categoria do produto.');
      return;
    }

    if (!Number.isFinite(valorQuantidade) || valorQuantidade < 0) {
      Alert.alert('Quantidade inválida', 'Informe zero ou uma quantidade válida.');
      return;
    }

    if (unidade === 'un' && !Number.isInteger(valorQuantidade)) {
      Alert.alert('Quantidade inválida', 'Produtos em unidades devem ter quantidade inteira.');
      return;
    }

    try {
      setCarregando(true);

      const criado = await requisitar('/api/produtos', {
        method: 'POST',
        body: {
          EAN: ean,
          nome: nome.trim(),
          categoria,
          unidade,
          quantidade: valorQuantidade
        }
      });

      setProdutoSelecionado(criado);
      setProdutos((atuais) => [criado, ...atuais.filter((item) => item.id !== criado.id)]
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));

      setCodigo('');
      setNome('');
      setQuantidade('');
      setUnidade('un');

      Alert.alert('Produto cadastrado', `${criado.nome} foi salvo no banco de dados.`);
      setAba('estoque');

    } catch (erro) {
      tratarErro(erro);
    } finally {
      setCarregando(false);
    }
  }

  const produtosFiltrados = produtos.filter((produto) => {
    const termo = busca.trim().toLocaleLowerCase();

    return !termo || produto.nome.toLocaleLowerCase().includes(termo) || produto.EAN.includes(termo);
  });

  if (!token) {

    return (

      <ScrollView contentContainerStyle={styles.container}>

        <Text style={styles.titulo}>Estoque</Text>
        <Text style={styles.subtitulo}>Entre para acessar o banco de dados do estoque.</Text>

        <Text style={styles.label}>Endereço do servidor</Text>

        <TextInput style={styles.input} placeholder="http://10.0.2.2:3000" value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" keyboardType="url"/>

        <Text style={styles.dica}>
          Emulador Android: 10.0.2.2. Celular físico: use o IP do computador na mesma rede Wi-Fi.
        </Text>

        <Text style={styles.label}>Usuário</Text>

        <TextInput style={styles.input} placeholder="Usuário" value={usuario}onChangeText={setUsuario} autoCapitalize="none" autoCorrect={false}/>

        <Text style={styles.label}>Senha</Text>

        <TextInput style={styles.input} placeholder="Senha" value={senha} onChangeText={setSenha} secureTextEntry/>

        <Botao titulo="Entrar" onPress={fazerLogin} carregando={carregando} />

      </ScrollView>
    );
  }

  if (escaneando) {
    if (!permissao) {
      return <View style={styles.container}><ActivityIndicator size="large" color="#2463a6" /></View>;
    }

    if (!permissao.granted) {
      return (

        <View style={styles.container}>

          <Text style={styles.subtitulo}>Precisamos de acesso à câmera para ler o código de barras.</Text>
          <Botao titulo="Permitir câmera" onPress={solicitarPermissao} />
          <Botao titulo="Voltar" secundario onPress={() => setEscaneando(false)} />

        </View>

      );
    }

    return (

      <View style={styles.cameraContainer}>

        <CameraView style={styles.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
          onBarcodeScanned={lerCodigo}/>

        <Botao titulo="Voltar" onPress={() => setEscaneando(false)} />

      </View>

    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>

      <View style={styles.topo}>

        <View>

          <Text style={styles.titulo}>Estoque</Text>
          <Text style={styles.subtitulo}>Olá, {nomeUsuario}</Text>

        </View>

        <TouchableOpacity onPress={encerrarSessao} accessibilityRole="button">
          <Text style={styles.textoSair}>Sair</Text>
        </TouchableOpacity>

      </View>

      <View style={styles.abas}>

        <Aba titulo="Estoque" ativa={aba === 'estoque'} onPress={() => setAba('estoque')} />
        <Aba titulo="Movimentar" ativa={aba === 'movimentar'} onPress={() => setAba('movimentar')} />
        <Aba titulo="Cadastrar" ativa={aba === 'cadastrar'} onPress={() => setAba('cadastrar')} />

      </View>

      {aba === 'estoque' && (

        <View>

          <Text style={styles.secaoTitulo}>Produtos cadastrados</Text>

          <TextInput style={styles.input} placeholder="Buscar por nome ou código" value={busca} onChangeText={setBusca}/>

          <View style={styles.linhaBotoes}>
            <Botao titulo="Ler código" secundario compacto onPress={() => setEscaneando(true)} />
            <Botao titulo="Atualizar" secundario compacto onPress={atualizarProdutos} carregando={carregando} />
          </View>
          
          {produtosFiltrados.length === 0 ? (
            <Text style={styles.vazio}>Nenhum produto encontrado.</Text>
          ) : produtosFiltrados.map((produto) => (
            <TouchableOpacity key={produto.id} style={styles.cartao} onPress={() => selecionarProduto(produto)} accessibilityRole="button">

              <Text style={styles.cartaoTitulo}>{produto.nome}</Text>
              <Text style={styles.textoSecundario}>{produto.EAN} · {produto.categoria_nome || produto.categoria}</Text>
              <Text style={styles.saldo}>Saldo: {produto.quantidade} {produto.unidade}</Text>

            </TouchableOpacity>

          ))}

        </View>

      )}

      {aba === 'movimentar' && (

        <View>
          <Text style={styles.secaoTitulo}>Entrada ou saída</Text>
          <Text style={styles.label}>Código de barras</Text>
          <TextInput style={styles.input} placeholder="Digite o código EAN" value={codigo} onChangeText={(valor) => {

              setCodigo(valor);

              if (produtoSelecionado && valor.trim() !== produtoSelecionado.EAN) {
                setProdutoSelecionado(null);
              }

            }}

            keyboardType="numeric"

          />

          <View style={styles.linhaBotoes}>
            <Botao titulo="Consultar" compacto onPress={() => consultarCodigo()} carregando={carregando} />
            <Botao titulo="Ler código" compacto secundario onPress={() => setEscaneando(true)} />
          </View>

          {produtoSelecionado && (

            <View style={styles.cartao}>
              <Text style={styles.cartaoTitulo}>{produtoSelecionado.nome}</Text>
              <Text style={styles.textoSecundario}>{produtoSelecionado.EAN} · {produtoSelecionado.unidade}</Text>
              <Text style={styles.saldo}>Disponível: {produtoSelecionado.quantidade} {produtoSelecionado.unidade}</Text>

              <Text style={styles.label}>Tipo de movimentação</Text>

              <View style={styles.opcoes}>
                <Opcao titulo="Entrada" ativa={tipoMovimento === 'entrada'} onPress={() => setTipoMovimento('entrada')} />
                <Opcao titulo="Saída" ativa={tipoMovimento === 'saida'} onPress={() => setTipoMovimento('saida')} />
              </View>

              <Text style={styles.label}>Quantidade ({produtoSelecionado.unidade})</Text>
              
              <TextInput style={styles.input} placeholder="Quantidade" value={quantidade} onChangeText={setQuantidade} keyboardType="decimal-pad"/>

              <Text style={styles.label}>{tipoMovimento === 'entrada' ? 'Preço de custo (opcional)' : 'Preço de venda (opcional)'}</Text>

              <TextInput style={styles.input} placeholder="0,00" value={preco} onChangeText={setPreco} keyboardType="decimal-pad"/>

              <Botao titulo="Registrar movimentação" onPress={registrarMovimento} carregando={carregando} />
            </View>

          )}

        </View>
      )}

      {aba === 'cadastrar' && (

        <View>
          <Text style={styles.secaoTitulo}>Cadastrar produto novo</Text>
          <Text style={styles.label}>Código de barras (EAN)</Text>
          <TextInput style={styles.input} placeholder="8 a 13 números" value={codigo} onChangeText={setCodigo} keyboardType="numeric"/>

          <Botao titulo="Ler código de barras" secundario onPress={() => setEscaneando(true)} />

          <Text style={styles.label}>Nome do produto</Text>
          <TextInput style={styles.input} placeholder="Nome do produto" value={nome} onChangeText={setNome} />

          <Text style={styles.label}>Categoria</Text>

          <View style={styles.opcoes}>
            {categorias.map((item) => (
              <Opcao
                key={item.id}
                titulo={item.nome}
                ativa={categoria === item.slug}
                onPress={() => setCategoria(item.slug)}
              />

            ))}

          </View>

          <Text style={styles.label}>Unidade de estoque</Text>

          <View style={styles.opcoes}>
            <Opcao titulo="Unidades" ativa={unidade === 'un'} onPress={() => setUnidade('un')} />
            <Opcao titulo="Quilos (kg)" ativa={unidade === 'kg'} onPress={() => setUnidade('kg')} />
          </View>

          <Text style={styles.label}>Quantidade inicial (opcional)</Text>

          <TextInput style={styles.input} placeholder="0" value={quantidade} onChangeText={setQuantidade} keyboardType="decimal-pad"/>
          <Botao titulo="Salvar produto" onPress={cadastrarProduto} carregando={carregando} />

        </View>

      )}

    </ScrollView>
  );
}

function Botao({ titulo, onPress, carregando = false, secundario = false, compacto = false }) {
  return (
    <TouchableOpacity  style={[styles.botao, secundario && styles.botaoSecundario, compacto && styles.botaoCompacto]} onPress={onPress} disabled={carregando} accessibilityRole="button">
      
      {carregando
        ? <ActivityIndicator color={secundario ? '#2463a6' : '#fff'} />
        : <Text style={[styles.textoBotao, secundario && styles.textoBotaoSecundario]}>{titulo}</Text>}

    </TouchableOpacity>

  );
}

function Aba({ titulo, ativa, onPress }) {
  return (

    <TouchableOpacity style={[styles.aba, ativa && styles.abaAtiva]} onPress={onPress} accessibilityRole="button">
      <Text style={[styles.textoAba, ativa && styles.textoAbaAtiva]}>{titulo}</Text>
    </TouchableOpacity>

  );
}

function Opcao({ titulo, ativa, onPress }) {
  return (

    <TouchableOpacity style={[styles.opcao, ativa && styles.opcaoSelecionada]} onPress={onPress} accessibilityRole="button">
      <Text style={[styles.textoOpcao, ativa && styles.textoSelecionado]}>{titulo}</Text>
    </TouchableOpacity>
    
  );
}

