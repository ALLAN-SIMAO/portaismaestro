const assert = require('node:assert/strict');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { abrirPlanilha, scriptsInline } = require('./planilha-tela');

// A Planilha Vale filtra e ordena com a tabela comum (public/planilhas/tabela.js); as colunas e os atalhos
// vêm da configuração que a página passa para PlanilhaTabela.criar.
function page() {
    const p = abrirPlanilha('planilha_vale.html', 'PlanilhaTabela.criar');
    p.context.window.dadosBanco = {
        cotacoes: [
            { 'COTAÇÃO': '30', VENCIMENTO: '02/11/2026', VENDEDOR: 'ANA' },
            { 'COTAÇÃO': '20', VENCIMENTO: '09/10/2026', VENDEDOR: 'ANA' },
            { 'COTAÇÃO': '10', VENCIMENTO: '16/10/2026', VENDEDOR: 'BIA' },
            { 'COTAÇÃO': '40', VENCIMENTO: '-' },
            { 'COTAÇÃO': '50', VENCIMENTO: '31/02/2026' },
            { 'COTAÇÃO': '60' }
        ], pedidos: [{ PEDIDO: '123', 'Nº NOTA FISCAL': '456' }, { PEDIDO: '124', VENDEDOR: 'ana' }]
    };
    const ids = () => Array.from(p.context.window.filteredCotacoes, row => row['COTAÇÃO']);
    const venc = p.coluna('cota', 'Vencimento');
    return { ...p, ids, venc };
}

test('scripts inline têm sintaxe válida', () => {
    const { html } = page();
    scriptsInline(html).forEach(s => new vm.Script(s));
});

test('preserva menu de ações, robôs, Excel e janelas da versão boa', () => {
    const { html } = page();
    const source = html.replace(/\r\n/g, '\n');
    // Janelas de NF, cadastro automático, formulários e detalhes: iguais a 43b6c21 e seguintes, sem o modal
    // de edição (a edição agora é no detalhe expandido; ver planilha-editar.test.js).
    const from = source.indexOf('    <div id="modal-sync-nf"');
    const to = source.indexOf('    <script src=', from);
    assert.ok(from >= 0 && to > from, 'Bloco das janelas ausente');
    assert.equal(createHash('sha256').update(source.slice(from, to)).digest('hex'), '86ff6a9b0d5bc68f127bf7b9a47d90a78f8aba474f87034fd687d95b4fa2a2b6');
    // Ações do topo: registro da aba aberta, NF, Sincronizar Excel (escondido até ter acesso) e Atualizar.
    for (const trecho of [
        `data-aba="cota" onclick="abrirForm('cotacao')"`, `data-aba="pedi" onclick="abrirForm('pedido')" hidden`,
        `data-aba="cota" onclick="abrirForm('vendedor')"`, 'onclick="abrirSyncNF()"',
        'id="menu-atualizar-excel" class="txt" onclick="abrirAtualizarExcel()" hidden', 'onclick="carregarBancoDados()"',
        'id="btn-voltar-planilha"', 'href="planilha_anmyna.html"', 'id="aviso-robos"', 'id="btn-exportar-excel"',
        "socket.emit('solicitar_planilha_json', { origem: 'todas', tela: 'planilha_vale', versao: window.versaoBanco || null });",
        'if (res.sem_mudanca || (res.versao && res.versao === window.versaoBanco)) return;',
    ]) assert.ok(source.includes(trecho), `Falta: ${trecho}`);
});

test('abas mostram só o registro delas e Pedidos tem a coluna NF da planilha', () => {
    const { cfg, visao, api, context } = page();
    const botoes = [{ dataset: { aba: 'cota' }, hidden: false }, { dataset: { aba: 'pedi' }, hidden: true }];
    context.document.querySelectorAll = () => botoes;
    api.trocar('pedi');
    assert.deepEqual(botoes.map(b => b.hidden), [true, false]);
    assert.equal(context.abaPlanilha(), 'pedi');
    assert.equal(cfg().visoes.map(v => v.id).join(','), 'cota,pedi');
    const nf = visao('pedi').colunas.find(c => c.nome === 'NF');
    assert.equal(nf.val(context.window.dadosBanco.pedidos[0]), '456');
    assert.equal(nf.val(context.window.dadosBanco.pedidos[1]), '(sem NF)');
});

test('ordena todas as datas, deixa ausentes/inválidas no fim e mantém a origem', () => {
    const { filtrar, ids, venc, context } = page();
    filtrar('cota', { ordem: { col: venc, dir: 1 } });
    assert.deepEqual(ids(), ['20', '10', '30', '40', '50', '60']);
    filtrar('cota', { ordem: { col: venc, dir: -1 } });
    assert.deepEqual(ids(), ['30', '10', '20', '40', '50', '60']);
    assert.equal(context.window.dadosBanco.cotacoes[0]['COTAÇÃO'], '30');
    filtrar('pedi');
    assert.equal(context.window.filteredPedidos[0].PEDIDO, '123');
    filtrar('cota');   // sem ordem: a da planilha
    assert.deepEqual(ids(), ['30', '20', '10', '40', '50', '60']);
});

test('combina ordenação com período, busca e vendedor', () => {
    const { filtrar, ids, venc, coluna } = page();
    const periodo = { [venc]: { sel: new Set(), de: '2026-10-09', ate: '2026-10-16' } };
    filtrar('cota', { filtros: periodo, ordem: { col: venc, dir: 1 } });
    assert.deepEqual(ids(), ['20', '10']);
    filtrar('cota', { filtros: periodo, ordem: { col: venc, dir: -1 } });
    assert.deepEqual(ids(), ['10', '20']);
    filtrar('cota', { filtros: periodo, ordem: { col: venc, dir: -1 } }, 'ANA');
    assert.deepEqual(ids(), ['20']);
    const vend = coluna('cota', 'Vendedor');
    filtrar('cota', { filtros: { ...periodo, [vend]: { sel: new Set(['BIA']) } }, ordem: { col: venc, dir: -1 } });
    assert.deepEqual(ids(), ['10']);
});

test('padrão com período põe o menor número de cotação no topo e o parser valida datas', () => {
    const { filtrar, ids, venc, context } = page();
    filtrar('cota', { filtros: { [venc]: { sel: new Set(), de: '2026-10-09', ate: '2026-10-16' } } });
    assert.deepEqual(ids(), ['10', '20']);
    assert.equal(context.parseVencimento('31/02/2026'), null);
    assert.equal(context.parseVencimento('texto'), null);
    assert.equal(context.parseVencimento('10/16/2026'), context.parseVencimento('16/10/2026'));
    assert.notEqual(context.parseVencimento('29/02/2024'), null);
    assert.equal(context.parseVencimento('29/02/2026'), null);
});

test('atalhos contam sem vendedor, sem resposta e o filtro da coluna ignora a própria coluna', () => {
    const { filtrar, ids, visao, coluna, context } = page();
    context.window.dadosBanco.cotacoes[0].RESPOSTA = 'RESPONDIDA';
    context.window.dadosBanco.cotacoes[1].RESPOSTA = 'NÃO RESPONDIDA';
    filtrar('cota', { filtro: 'semvend' });
    assert.deepEqual(ids(), ['40', '50', '60']);
    filtrar('cota', { filtro: 'semresp' });
    assert.deepEqual(ids(), ['20', '10', '40', '50', '60']);
    const vend = coluna('cota', 'Vendedor');
    const estado = { filtros: { [vend]: { sel: new Set(['ANA']) } } };
    const { passaColunas } = context.window.PlanilhaTabela;
    const v = visao('cota');
    // a lista de valores do filtro de Vendedor considera as outras colunas, não o próprio filtro
    assert.equal(context.window.dadosBanco.cotacoes.filter(r => passaColunas(v, estado, r, vend)).length, 6);
    assert.equal(context.window.dadosBanco.cotacoes.filter(r => passaColunas(v, estado, r)).length, 2);
});
