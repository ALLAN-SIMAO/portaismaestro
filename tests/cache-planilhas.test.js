const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { test } = require('node:test');
const { criarCacheArquivoJson, criarFilaPlanilhaGeral } = require('../lib/cache-planilhas');

const serverCode = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const valeHtml = fs.readFileSync(path.join(__dirname, '../public/planilha_vale.html'), 'utf8');
const anmynaHtml = fs.readFileSync(path.join(__dirname, '../public/planilha_anmyna.html'), 'utf8');

test('cache de arquivo JSON só relê quando o arquivo muda', async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-planilhas-'));
    const arquivo = path.join(pasta, 'PLANILHA.JSON');
    fs.writeFileSync(arquivo, JSON.stringify({ JANEIRO: [{ a: 1 }] }));
    const cache = criarCacheArquivoJson(() => arquivo);

    const primeira = await cache.ler();
    assert.deepEqual(primeira, { JANEIRO: [{ a: 1 }] });
    assert.equal(await cache.ler(), primeira, 'sem mudança devolve o mesmo objeto, sem reler');

    fs.writeFileSync(arquivo, JSON.stringify({ JANEIRO: [{ a: 22 }] }));
    const futuro = new Date(Date.now() + 5000);
    fs.utimesSync(arquivo, futuro, futuro);
    assert.deepEqual(await cache.ler(), { JANEIRO: [{ a: 22 }] });
});

test('cache de arquivo JSON: leituras simultâneas viram uma só e arquivo ausente dá ENOENT', async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-planilhas-'));
    const arquivo = path.join(pasta, 'PLANILHA.JSON');
    fs.writeFileSync(arquivo, '{"x":[]}');
    const cache = criarCacheArquivoJson(() => arquivo);
    const [a, b] = await Promise.all([cache.ler(), cache.ler()]);
    assert.equal(a, b);

    const ausente = criarCacheArquivoJson(() => path.join(pasta, 'nao-existe.json'));
    await assert.rejects(ausente.ler(), { code: 'ENOENT' });
});

test('fila da planilha geral: um pedido ao robô atende todos que estão esperando', () => {
    let t = 1000;
    const fila = criarFilaPlanilhaGeral({ agora: () => t, esperaMaxMs: 60000 });
    assert.equal(fila.ultima(), null);
    assert.equal(fila.entrar('a'), true, 'primeiro pede ao robô');
    assert.equal(fila.entrar('b'), false, 'segundo espera o mesmo pedido');

    const ids = fila.receber({ sucesso: true, cotacoes: [1] });
    assert.deepEqual(ids.sort(), ['a', 'b']);
    assert.deepEqual(fila.ultima(), { sucesso: true, cotacoes: [1] });
    assert.equal(fila.entrar('c'), true, 'depois da resposta, novo pedido vai ao robô');

    t += 60001;
    assert.equal(fila.entrar('d'), true, 'pedido sem resposta há muito tempo é refeito');
});

test('fila da planilha geral: erro não substitui a última leitura; invalidar e robô caído limpam', () => {
    const fila = criarFilaPlanilhaGeral();
    fila.entrar('a');
    fila.receber({ sucesso: true, cotacoes: [1] });
    fila.entrar('a');
    fila.receber({ sucesso: false, erro: 'x' });
    assert.deepEqual(fila.ultima(), { sucesso: true, cotacoes: [1] });

    fila.invalidar();
    assert.equal(fila.ultima(), null);

    fila.entrar('a');
    fila.roboCaiu();
    assert.equal(fila.entrar('b'), true, 'com o robô caído, o próximo pedido vai de novo ao robô');
    fila.sair('b');
    assert.deepEqual(fila.receber({ sucesso: true }), []);
});

test('servidor usa o cache nas duas planilhas', () => {
    assert.ok(serverCode.includes("require('./lib/cache-planilhas')"));
    assert.ok(serverCode.includes('planilhaGeral.ultima()'), 'planilha_vale entrega a última leitura na hora');
    assert.ok(serverCode.includes('planilhaGeral.entrar(socket.id)'), 'pedidos simultâneos viram um só');
    assert.ok(serverCode.includes('planilhaGeral.invalidar()'), 'planilha alterada invalida a cópia');
    assert.ok(serverCode.includes('cacheAnmyna.ler()'), 'Anmyna lida pelo cache');
    assert.ok(!/retorno_planilha_anmyna_json[\s\S]{0,400}readFileSync/.test(serverCode.split("socket.on('solicitar_planilha_anmyna_json'")[1].split('socket.on(')[0]),
        'leitura da Anmyna não trava o servidor');
});

test('telas não redesenham quando os dados vêm iguais e planilha_vale pede uma vez ao abrir', () => {
    assert.equal((valeHtml.match(/DOMContentLoaded', \(\) => \{ carregarBancoDados\(true\)/g) || []).length, 1);
    assert.ok(valeHtml.includes('window.assinaturaBanco'));
    assert.ok(anmynaHtml.includes('assinaturaAnmyna'));
});

test('servidor: dois usuários na planilha_vale geram uma leitura só do robô e a próxima abertura sai do cache', () => {
    const vm = require('node:vm');
    const handlerSolicitar = serverCode.match(/socket\.on\('solicitar_planilha_json', (\(dados = \{\}\) => \{[\s\S]*?\n    \})\);/)[1];
    const handlerRetorno = serverCode.match(/socket\.on\('retorno_planilha_json', (\(dados\) => \{[\s\S]*?\n    \})\);/)[1];
    const enviados = [];
    const emitPara = destino => ({ emit: (evento, dados) => enviados.push({ destino, evento, dados: JSON.parse(JSON.stringify(dados)) }) });
    const admin = id => ({ id, autenticado: true, usuarioLogado: { admin: true }, emit: emitPara(id).emit });
    const context = {
        pedidosPlanilhaPorCliente: new Map(),
        planilhaGeral: criarFilaPlanilhaGeral(),
        bot_socket_id: 'bot',
        obterPrintsParaCotacoes: () => ({}), obterErrosParaCotacoes: () => ({}),
        davRespostas: { paraCotacoes: () => ({}) },
        dashboardCotacoes: { receber: () => false },
        io: { sockets: { sockets: new Map([['a', admin('a')], ['b', admin('b')], ['c', admin('c')]]) }, to: emitPara }
    };
    const pedir = id => { context.socket = admin(id); vm.runInNewContext(`(${handlerSolicitar})({ origem: 'todas', tela: 'planilha_vale' })`, context); };

    pedir('a');
    pedir('b');
    assert.equal(enviados.filter(e => e.destino === 'bot').length, 1, 'robô recebe um pedido só');

    context.socket = { id: 'bot' };
    vm.runInNewContext(`(${handlerRetorno})({ sucesso: true, clientId: 'a', cotacoes: [{ 'COTAÇÃO': '1' }, { 'COTAÇÃO': '2', ORIGEM_PLANILHA: 'anmyna' }], pedidos: [] })`, context);
    for (const id of ['a', 'b']) {
        const r = enviados.find(e => e.destino === id && e.evento === 'retorno_planilha_json');
        assert.ok(r, `resposta para ${id}`);
        assert.equal(r.dados.clientId, id);
        assert.deepEqual(r.dados.cotacoes.map(c => c['COTAÇÃO']), ['1'], 'sem Anmyna');
    }

    pedir('c');
    const doCache = enviados.find(e => e.destino === 'c' && e.evento === 'retorno_planilha_json');
    assert.ok(doCache && doCache.dados.do_cache, 'quem abre depois recebe a última leitura na hora');
    assert.equal(doCache.dados.clientId, 'c');
});
