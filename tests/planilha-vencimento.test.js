const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { test } = require('node:test');

const html = fs.readFileSync(path.join(__dirname, '../public/planilha_vale.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter((match) => !/\bsrc=/.test(match[1]));

function page() {
    const elements = Object.fromEntries([
        'global-search', 'filtro-data-inicio', 'filtro-data-fim',
        'filtro-ordem-vencimento', 'menu-filtro-periodo', 'view-cota', 'total-count'
    ].map(id => [id, { value: '', style: {} }]));
    const context = vm.createContext({
        window: {},
        document: { getElementById: id => elements[id], addEventListener() {} },
        renderizarCotacoes() {}, renderizarPedidos() {}
    });
    const script = scripts.find(match => match[2].includes('function aplicarFiltroGlobal()'))[2];
    vm.runInContext(script, context);
    context.window.dadosBanco = {
        cotacoes: [
            { 'COTAÇÃO': '30', VENCIMENTO: '02/11/2026', VENDEDOR: 'ANA' },
            { 'COTAÇÃO': '20', VENCIMENTO: '09/10/2026', VENDEDOR: 'ANA' },
            { 'COTAÇÃO': '10', VENCIMENTO: '16/10/2026', VENDEDOR: 'BIA' },
            { 'COTAÇÃO': '40', VENCIMENTO: '-' },
            { 'COTAÇÃO': '50', VENCIMENTO: '31/02/2026' },
            { 'COTAÇÃO': '60' }
        ], pedidos: [{ PEDIDO: '123' }]
    };
    const ids = () => Array.from(context.window.filteredCotacoes, row => row['COTAÇÃO']);
    return { context, elements, ids };
}

test('scripts inline têm sintaxe válida', () => {
    scripts.forEach(match => new vm.Script(match[2]));
});

test('preserva menu, painel, robôs e coluna NF da versão boa 43b6c21', () => {
    const source = html.replace(/\r\n/g, '\n').replace(/            <button id="btn-exportar-excel"[\s\S]*?<\/button>\n/, '')
        .replace(/        <a id="aba-cotacoes-vendedores"[^\n]*<\/a>\n/, '');
    // Hashes dos blocos originais em 43b6c21:public/planilha_vale.html.
    const blocks = [
        // be085d4 e seguintes: links de Minhas Cotações e Planilha Anmyna no menu.
        // 917312d/aad96f3: botão Voltar do admin (id btn-voltar-planilha + script). O resto do bloco segue igual a 43b6c21
        // fix(responsivo): class="nav-acoes" no grupo de botões do topo, para quebrar linha no celular
        // feat(atualizar-excel): sai o hambúrguer; barra de ações (sub-navbar) com o registro da aba atual, "Atualizar Excel" e o modal
        ['<body>', '    <div id="menu-filtro-periodo"', '55f5d99ba914e62040bd049ef7af9e1fdf5cb604ca5ebb3ed596438887b6676b'],
        // feat(atualizar-excel): botão e modal passam a se chamar "Sincronizar Excel"
        // feat(atualizar-excel): botão liberado também para quem tem acesso à planilha (comentário)
        // refactor(atualizar-excel): o comentário do botão aponta para lib/atualizar-excel.js
        // 6f0f5b4: o campo do vendedor vira o seletor (div.vend-multi no lugar do input de texto)
        ['    <div id="modal-sync-nf"', '    <script src=', 'cc523831931eead5a8868d8fd2cc920208c70d39d48f635a55551d40b028549b'],
        // b34566a: manterTipo. 86bfde6: sessionAtual sobe para o início da página. Sincronização, conferência e 61ab1b9 mudam o bloco.
        // 6f0f5b4: seletor de vendedores (ligarSeletorVendedores, lerVendedores, definirVendedores, htmlSeletorVendedores)
        // perf(planilhas): um pedido só ao abrir, mandando a versão que a tela já tem; "Atualizar" e erro zeram a versão
        ['        const socket = io({ auth: { sessionId', '        window.filteredCotacoes = [];', '726c8e943dccfd1835b64fd2123962a30a87ab087fe4d0b166c25c3d195a714a'],
        // feat(atualizar-excel): textos "Sincronizando..." e "Resultado da sincronização"
        // feat(atualizar-excel): "Atualizar Excel" aparece para admin ou maestro_planilha
        // refactor(atualizar-excel): o modal fala com solicitar_atualizar_excel (o portal roda o Python), não com o serviço de NF
        // feat(atualizar-excel): Esc fecha o modal, "Atualizar Excel" só para admin, e o fluxo prévia -> gravar do "Atualizar Excel" (solicitar_sincronizacao)
        // perf(planilhas): resposta "sem mudança" (mesma versão) não redesenha a tabela nem zera os filtros
        ['        window.pageCota = 0;', '    // Add logic for global search', 'ad8e58d4b46daec01551b5dfd58eff9d109a2cbe4c72907a622c468da9157d4b']
    ];
    for (const [start, end, expected] of blocks) {
        const from = source.indexOf(start);
        const to = source.indexOf(end, from);
        assert.ok(from >= 0 && to > from, `Bloco ausente: ${start}`);
        assert.equal(createHash('sha256').update(source.slice(from, to)).digest('hex'), expected, start);
    }
});

test('ordena todas as datas, deixa ausentes/inválidas no fim e mantém a origem', () => {
    const { context, elements, ids } = page();
    elements['filtro-ordem-vencimento'].value = '1';
    context.aplicarFiltroPeriodo();
    assert.deepEqual(ids(), ['20', '10', '30', '40', '50', '60']);
    elements['filtro-ordem-vencimento'].value = '-1';
    context.aplicarFiltroPeriodo();
    assert.deepEqual(ids(), ['30', '10', '20', '40', '50', '60']);
    context.aplicarFiltroGlobal(); // A atualização dos dados usa esta mesma função.
    assert.deepEqual(ids(), ['30', '10', '20', '40', '50', '60']);
    assert.equal(context.window.dadosBanco.cotacoes[0]['COTAÇÃO'], '30');
    assert.equal(context.window.filteredPedidos[0].PEDIDO, '123');
    context.limparFiltroPeriodo();
    assert.deepEqual(ids(), ['30', '20', '10', '40', '50', '60']);
    assert.equal(elements['filtro-ordem-vencimento'].value, '0');
});

test('combina ordenação com período, busca e vendedor', () => {
    const { context, elements, ids } = page();
    elements['filtro-ordem-vencimento'].value = '1';
    elements['filtro-data-inicio'].value = '2026-10-09';
    elements['filtro-data-fim'].value = '2026-10-16';
    context.aplicarFiltroPeriodo();
    assert.deepEqual(ids(), ['20', '10']);
    elements['filtro-ordem-vencimento'].value = '-1';
    context.aplicarFiltroPeriodo();
    assert.deepEqual(ids(), ['10', '20']);
    elements['global-search'].value = 'ANA';
    context.aplicarFiltroGlobal();
    assert.deepEqual(ids(), ['20']);
    elements['global-search'].value = '';
    context.window.vendedoresUnicos = ['ANA', 'BIA'];
    context.window.filtroVendedorAtivo.add('BIA');
    context.aplicarFiltroGlobal();
    assert.deepEqual(ids(), ['10']);
});

test('padrão preserva a ordenação existente com período e parser valida datas', () => {
    const { context, elements, ids } = page();
    elements['filtro-ordem-vencimento'].value = '0';
    elements['filtro-data-inicio'].value = '2026-10-09';
    elements['filtro-data-fim'].value = '2026-10-16';
    context.aplicarFiltroPeriodo();
    assert.deepEqual(ids(), ['10', '20']);
    assert.equal(context.parseVencimento('31/02/2026'), null);
    assert.equal(context.parseVencimento('texto'), null);
    assert.equal(context.parseVencimento('10/16/2026'), context.parseVencimento('16/10/2026'));
    assert.notEqual(context.parseVencimento('29/02/2024'), null);
    assert.equal(context.parseVencimento('29/02/2026'), null);
});
