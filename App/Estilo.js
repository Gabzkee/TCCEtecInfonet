import { StyleSheet } from 'react-native';

export default StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: '#f2f4f7',
    padding: 20,
    paddingTop: 36
  },
  titulo: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#243447',
    marginBottom: 4
  },
  subtitulo: {
    fontSize: 15,
    color: '#667085',
    marginBottom: 18
  },
  topo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  textoSair: {
    color: '#c0392b',
    fontWeight: 'bold',
    padding: 8
  },
  label: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#344054',
    marginBottom: 7,
    marginTop: 12
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d0d5dd',
    borderRadius: 9,
    padding: 13,
    marginBottom: 10,
    fontSize: 16,
    color: '#243447'
  },
  dica: {
    color: '#667085',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 12
  },
  botao: {
    backgroundColor: '#2463a6',
    padding: 15,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    marginTop: 8,
    marginBottom: 8
  },
  botaoSecundario: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#2463a6'
  },
  botaoCompacto: {
    flex: 1,
    marginHorizontal: 3
  },
  textoBotao: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
    textAlign: 'center'
  },
  textoBotaoSecundario: {
    color: '#2463a6'
  },
  abas: {
    flexDirection: 'row',
    backgroundColor: '#e4e7ec',
    borderRadius: 9,
    padding: 4,
    marginBottom: 18
  },
  aba: {
    flex: 1,
    paddingVertical: 11,
    alignItems: 'center',
    borderRadius: 7
  },
  abaAtiva: {
    backgroundColor: '#2463a6'
  },
  textoAba: {
    color: '#475467',
    fontSize: 13,
    fontWeight: 'bold'
  },
  textoAbaAtiva: {
    color: '#fff'
  },
  secaoTitulo: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#243447',
    marginBottom: 8
  },
  linhaBotoes: {
    flexDirection: 'row',
    marginHorizontal: -3,
    marginBottom: 10
  },
  cartao: {
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e4e7ec',
    padding: 14,
    marginBottom: 10
  },
  cartaoTitulo: {
    fontSize: 16,
    color: '#243447',
    fontWeight: 'bold',
    marginBottom: 4
  },
  textoSecundario: {
    color: '#667085',
    fontSize: 13,
    marginBottom: 5
  },
  saldo: {
    color: '#2463a6',
    fontSize: 14,
    fontWeight: 'bold',
    marginTop: 4
  },
  vazio: {
    color: '#667085',
    textAlign: 'center',
    paddingVertical: 24
  },
  opcoes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 4
  },
  opcao: {
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d0d5dd',
    backgroundColor: '#fff',
    marginRight: 7,
    marginBottom: 7
  },
  opcaoSelecionada: {
    backgroundColor: '#2463a6',
    borderColor: '#2463a6'
  },
  textoOpcao: {
    color: '#344054',
    fontWeight: 'bold',
    fontSize: 13
  },
  textoSelecionado: {
    color: '#fff'
  },
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000'
  },
  camera: {
    flex: 1
  }
});
