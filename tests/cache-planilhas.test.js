const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { test } = require('node:test');
const { criarCacheArquivoJson, criarFilaPlanilhaGeral, versaoDe } = require('../lib/cache-planilhas');

const serverCode = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
const valeHtml = fs.readFileSync(path.join(__dirname, '../public/planilha_vale.html'), 'utf8');
const anmynaHtml = fs.readFileSync(path.join(__dirname, '../public/planilha_anmyna.html'), 'utf8');

test('cache de arquivo JSON só relê quando o arquivo muda', async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-planilhas-'));
    const arquivo = path.join(pasta, 'PLANILHA.JSON');
    fs.writeFileSync(arquivo, JSON.stringify({ JANEIRO: [{ a: 1 }] }));
    const cache = criarCacheArquivoJson(() => arquivo);

    const primeira = await cache.ler();
    assert.deepEqual(primeira.json, { JANEIRO: [{ a: 1 }] });
    const segunda = await cache.ler();
    assert.equal(segunda.json, primeira.json, 'sem mudança devolve o mesmo objeto, sem reler');
    assert.equal(segunda.versao, primeira.versao);

    fs.writeFileSync(arquivo, JSON.stringify({ JANEIRO: [{ a: 22 }] }));
    const futuro = new Date(Date.now() + 5000);
    fs.utimesSync(arquivo, futuro, futuro);
    const terceira = await cache.ler();
    assert.deepEqual(terceira.json, { JANEIRO: [{ a: 22 }] });
    assert.notEqual(terceira.versao, primeira.versao, 'arquivo mudou, versão muda');
});

test('cache de arquivo JSON: leituras simultâneas viram uma só e arquivo ausente dá ENOENT', async () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-planilhas-'));
    const arquivo = path.join(pasta, 'PLANILHA.JSON');
    fs.writeFileSync(arquivo, '{"x":[]}');
    const cache = criarCacheArquivoJson(() => arquivo);
    const [a, b] = await Promise.all([cache.ler(), cache.ler()]);
    assert.equal(a.json, b.json);

    const ausente = criarCacheArquivoJson(() => path.join(pasta, 'nao-existe.json'));
    await assert.rejects(ausente.ler(), { code: 'ENOENT' });
});

test('fila da planilha geral: um pedido ao robô atende todos que estão esperando', () => {
    let t = 1000;
    const fila = criarFilaPlanilhaGeral({ agora: () => t, esperaMaxMs: 60000 });
    assert.equal(fila.ultima(), null);
    assert.equal(fila.entrar('a'), true, 'primeiro pede ao robô');
    assert.equal(fila.entrar('b'), false, 'segundo espera o mesmo pedido');

    const esperando = fila.receber({ sucesso: true, cotacoes: [1] }, 'v1');
    assert.deepEqual(esperando.map(([id]) => id).sort(), ['a', 'b']);
    assert.deepEqual(fila.ultima(), { dados: { sucesso: true, cotacoes: [1] }, versao: 'v1' });
    assert.equal(fila.entrar('c'), true, 'depois da resposta, novo pedido vai ao robô');

    t += 60001;
    assert.equal(fila.entrar('d'), true, 'pedido sem resposta há muito tempo é refeito');
});

test('fila da planilha geral: erro não substitui a última leitura; invalidar e robô caído limpam', () => {
    const fila = criarFilaPlanilhaGeral();
    fila.entrar('a');
    fila.receber({ sucesso: true, cotacoes: [1] }, 'v1');
    fila.entrar('a');
    fila.receber({ sucesso: false, erro: 'x' }, null);
    assert.deepEqual(fila.ultima(), { dados: { sucesso: true, cotacoes: [1] }, versao: 'v1' });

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
    assert.ok(serverCode.includes('planilhaGeral.entrar(socket.id,'), 'pedidos simultâneos viram um só');
    assert.ok(serverCode.includes('planilhaGeral.invalidar()'), 'planilha alterada invalida a cópia');
    assert.ok(serverCode.includes('cacheAnmyna.ler()'), 'Anmyna lida pelo cache');
    assert.ok(!/retorno_planilha_anmyna_json[\s\S]{0,400}readFileSync/.test(serverCode.split("socket.on('solicitar_planilha_anmyna_json'")[1].split('socket.on(')[0]),
        'leitura da Anmyna não trava o servidor');
});

test('telas não redesenham quando os dados vêm iguais e planilha_vale pede uma vez ao abrir', () => {
    assert.equal((valeHtml.match(/DOMContentLoaded', \(\) => \{ carregarBancoDados\(true\)/g) || []).length, 1);
    assert.ok(valeHtml.includes("versao: window.versaoBanco || null"), 'planilha_vale manda a versão que já tem');
    assert.ok(valeHtml.includes('res.sem_mudanca'));
    assert.ok(anmynaHtml.includes('{ versao: versaoAnmyna }'), 'planilha_anmyna manda a versão que já tem');
    assert.ok(anmynaHtml.includes('res.sem_mudanca'));
    assert.ok(serverCode.includes('perMessageDeflate'), 'mensagens grandes do socket vão comprimidas');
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
        versaoDe,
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
    assert.ok(doCache.dados.versao, 'resposta leva a versão');

    // atualização automática de quem já tem a versão atual: só "sem mudança", sem a planilha
    enviados.length = 0;
    const versao = doCache.dados.versao;
    context.socket = admin('a');
    vm.runInNewContext(`(${handlerSolicitar})({ origem: 'todas', tela: 'planilha_vale', versao: ${JSON.stringify(versao)} })`, context);
    const curta = enviados.find(e => e.destino === 'a' && e.evento === 'retorno_planilha_json');
    assert.deepEqual(curta.dados, { sucesso: true, sem_mudanca: true, versao, clientId: 'a' });

    // robô responde a mesma planilha: quem já tinha recebe "sem mudança" de novo
    enviados.length = 0;
    context.socket = { id: 'bot' };
    vm.runInNewContext(`(${handlerRetorno})({ sucesso: true, clientId: 'c', cotacoes: [{ 'COTAÇÃO': '1' }, { 'COTAÇÃO': '2', ORIGEM_PLANILHA: 'anmyna' }], pedidos: [] })`, context);
    const paraA = enviados.find(e => e.destino === 'a');
    assert.equal(paraA.dados.sem_mudanca, true);
    assert.equal(paraA.dados.cotacoes, undefined);
});
