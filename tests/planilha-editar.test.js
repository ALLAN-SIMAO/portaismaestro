// Editar dentro do detalhe expandido da Planilha Vale (public/planilhas/tabela.js + planilha_vale.html).
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { abrirPlanilha } = require('./planilha-tela');

function pagina() {
    const enviados = [];
    const socket = { emit: (ev, d) => enviados.push([ev, d]), on() {}, id: 'teste', connected: false, disconnect() {} };
    const p = abrirPlanilha('planilha_vale.html', 'PlanilhaTabela.criar', { globais: { io: () => socket } });
    return { ...p, enviados, T: p.context.PlanilhaTabela };
}

test('pedido sem VENDEDOR ganha o campo na edição; campo existente não repete', () => {
    const { T } = pagina();
    const pedido = { PEDIDO: '4513852084', 'VALOR ': '458,96', 'REQUISITANTE ': '', ORIGEM_PLANILHA: 'x' };
    assert.deepEqual([...T.camposEdicao(pedido, ['VENDEDOR'])], ['PEDIDO', 'VALOR ', 'REQUISITANTE ', 'VENDEDOR']);
    assert.deepEqual([...T.camposEdicao({ 'VENDEDOR ': 'ANA' }, ['VENDEDOR'])], ['VENDEDOR ']);
});

test('só o que mudou é enviado; campo novo vazio não entra', () => {
    const { T } = pagina();
    const pedido = { PEDIDO: '1', CIDADE: 'itabira', 'VALOR ': 458.96 };
    const lidos = { PEDIDO: '1', CIDADE: 'ITABIRA MG', 'VALOR ': '458.96', VENDEDOR: '' };
    assert.deepEqual({ ...T.mudancasEdicao(pedido, lidos) }, { CIDADE: 'ITABIRA MG' });
    assert.deepEqual({ ...T.mudancasEdicao(pedido, { ...lidos, VENDEDOR: 'ANA' }) }, { CIDADE: 'ITABIRA MG', VENDEDOR: 'ANA' });
});

test('as duas abas editam no detalhe, com vendedor, e salvam pelo comando_editar_linha', () => {
    const p = pagina();
    for (const id of ['cota', 'pedi']) {
        const v = p.visao(id);
        assert.ok(v.editavel, id);
        assert.equal(v.editavel.vendedor, 'VENDEDOR');
        assert.ok(v.editavel.extras.includes('VENDEDOR'));
    }
    p.visao('pedi').editavel.salvar({ PEDIDO: '4513852084', 'VALOR ': 458.96 }, { VENDEDOR: 'LEANDRO', 'VALOR ': '1.234,56' });
    const [ev, dados] = p.enviados.find(([e]) => e === 'comando_editar_linha');
    assert.equal(ev, 'comando_editar_linha');
    assert.deepEqual({ ...dados, novos_dados: { ...dados.novos_dados } },
        { tipo: 'pedidos', chave: '4513852084', novos_dados: { VENDEDOR: 'LEANDRO', 'VALOR ': 1234.56 } });
});

test('o modal antigo de editar saiu da página', () => {
    const { html } = pagina();
    assert.ok(!html.includes('modal-editar'));
});
