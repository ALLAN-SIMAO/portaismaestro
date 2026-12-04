const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const XLSX = require('./vendor/xlsx-0.20.3.mini.min.js');
const ExcelJS = require('../public/vendor/exceljs-4.4.0.min.js');

function setupMinhasCotacoesEnv(options = {}) {
    const htmlPath = path.join(__dirname, '../public/minhas_cotacoes.html');
    const html = fs.readFileSync(htmlPath, 'utf8');

    const downloads = [];
    const alerts = [];
    const elements = {};
    const handlers = {};
    const emitted = [];
    const docListeners = {};
    const anexados = [];

    let blobCaptured = null;

    const mockLocalStorage = {
        getItem(k) {
            if (k === 'maestro_session') return 'sess-123';
            if (k === 'maestro_vendedor') return options.vendedor || 'ROBERTO';
            if (k === 'maestro_admin') return 'false';
            return null;
        },
        setItem() {},
        clear() {},
        removeItem() {}
    };

    const context = vm.createContext({
        window: {
            location: { href: '' },
            addEventListener() {}
        },
        Buffer,
        atob: str => Buffer.from(str, 'base64').toString('binary'),
        document: {
            getElementById: id => elements[id] || null,
            querySelectorAll: selector => {
                if (selector === '.chk-filtro-localidade') return elements._chkLocalidades || [];
                if (selector === '.chk-filtro-marca') return elements._chkMarcas || [];
                return [];
            },
            addEventListener(tipo, fn) { docListeners[tipo] = fn; },
            body: { appendChild(el) { anexados.push(el); } },
            createElement(tag) {
                if (tag === 'a') {
                    return {
                        style: {},
                        remove() {},
                        click() {
                            downloads.push({
                                filename: this.download,
                                buffer: blobCaptured ? blobCaptured.buffer : null
                            });
                        }
                    };
                }
                const el = { style: {}, attrs: {}, removido: false, setAttribute(k, v) { this.attrs[k] = v; }, remove() { this.removido = true; } };
                return el;
            }
        },
        fetch: options.fetch,
        localStorage: mockLocalStorage,
        io() {
            return {
                emit: (...args) => emitted.push(args),
                on: (ev, fn) => { handlers[ev] = fn; }
            };
        },
        alert: msg => alerts.push(msg),
        confirm: () => true,
        console,
        setTimeout,
        clearTimeout,
        setImmediate,
        AbortController,
        clearImmediate,
        Blob: class {
            constructor(parts, opts = {}) {
                this.parts = parts;
                this.type = opts.type;
                if (parts && parts.length) {
                    const bufs = parts.map(p => {
                        if (Buffer.isBuffer(p)) return p;
                        if (p instanceof ArrayBuffer) return Buffer.from(p);
                        if (ArrayBuffer.isView(p)) return Buffer.from(p.buffer, p.byteOffset, p.byteLength);
                        return Buffer.from(String(p || ''));
                    });
                    this.buffer = Buffer.concat(bufs);
                } else {
                    this.buffer = Buffer.alloc(0);
                }
                blobCaptured = this;
            }
        },
        URL: {
            createObjectURL(b) {
                blobCaptured = b;
                return 'blob:test-export';
            },
            revokeObjectURL() {}
        }
    });

    if (options.useJSZip !== false) {
        const jszipPath = path.join(__dirname, '../public/vendor/jszip.min.js');
        if (fs.existsSync(jszipPath)) {
            vm.runInContext(fs.readFileSync(jszipPath, 'utf8'), context);
            context.JSZip = context.window.JSZip;
        }
    }

    if (options.useExcelJS !== false) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/vendor/exceljs-4.4.0.min.js'), 'utf8'), context);
        context.ExcelJS = context.window.ExcelJS;
    }

    if (options.useTemplate !== false) {
        const tplPath = path.join(__dirname, '../public/vendor/template_planilha_base.js');
        if (fs.existsSync(tplPath)) {
            vm.runInContext(fs.readFileSync(tplPath, 'utf8'), context);
        }
    }

    const scriptMatch = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
    const mainScript = scriptMatch.find(m => m[1].includes('exportarMinhasCotacoesExcel'))[1];

    vm.runInContext(mainScript, context);
    if (options.tela !== false) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/minhas-cotacoes/tela.js'), 'utf8'), context);
    }

    return { context, elements, downloads, alerts, html, handlers, emitted, docListeners, anexados };
}


const V3 = path.join(__dirname, '../public/PLANILHA BASE.xlsx');

test('tela: GERAR DAV e um botao no topo da tela, sem link para nova aba', () => {
    const tela = fs.readFileSync(path.join(__dirname, '../public/minhas-cotacoes/tela.js'), 'utf8');
    assert.match(tela, /<button type="button" class="button" data-acao="gerar-dav"[^>]*>[^<]*GERAR DAV<\/button>/);
    assert.doesNotMatch(tela, /<a [^>]*>[^<]*GERAR DAV/);
});

const URL_BILHETE = 'https://cotafrete.ventura.inf.br/maestro/entrar?bilhete=x&destino=%2Fdav';
const cliqueGerarDav = (docListeners, acao = 'gerar-dav') => docListeners.click({
    target: { id: '', closest: sel => (sel === '[data-acao]' ? { dataset: { acao }, closest: () => null, tagName: 'BUTTON' } : null) }
});
const esperar = () => new Promise(r => setImmediate(() => setImmediate(r)));

test('GERAR DAV abre janela com o iframe do bilhete', async () => {
    const chamadas = [];
    const { context, docListeners, anexados } = setupMinhasCotacoesEnv({
        fetch: async (url, opts) => { chamadas.push({ url, opts }); return { ok: true, json: async () => ({ url: URL_BILHETE }) }; }
    });
    cliqueGerarDav(docListeners);
    await esperar();
    assert.equal(chamadas.length, 2);
    assert.equal(chamadas[1].url, 'https://cotafrete.ventura.inf.br/login');   // sonda antes do iframe
    assert.equal(chamadas[0].url, '/api/cotafrete/bilhete');
    assert.equal(chamadas[0].opts.method, 'POST');
    assert.equal(chamadas[0].opts.headers['x-session-id'], 'sess-123');
    assert.equal(anexados.length, 1);
    const janela = anexados[0];
    assert.equal(janela.className, 'b-janela-dav');
    assert.equal(janela.attrs.role, 'dialog');
    assert.equal(janela.attrs['aria-modal'], 'true');
    assert.match(janela.innerHTML, /<iframe title="Gerar DAV no Cotafrete" src="https:\/\/cotafrete\.ventura\.inf\.br\/maestro\/entrar\?bilhete=x&amp;destino=%2Fdav"/);
    assert.match(janela.innerHTML, /data-acao="fechar-dav"/);
    assert.match(janela.innerHTML, /data-acao="dav-nova-aba"/);
    // clicar de novo com a janela aberta nao empilha outra
    cliqueGerarDav(docListeners); await esperar();
    assert.equal(anexados.length, 1);
    // Esc fecha e remove (o iframe sai junto)
    docListeners.keydown({ key: 'Escape', preventDefault() {}, target: {} });
    assert.equal(janela.removido, true);
    // reabrir pede bilhete novo
    cliqueGerarDav(docListeners); await esperar();
    assert.equal(chamadas.length, 4);
    assert.equal(anexados.length, 2);
});

test('GERAR DAV: Abrir em nova aba abre a aba no clique e depois aponta para o bilhete novo', async () => {
    const abertas = [];
    let n = 0;
    const { context, docListeners } = setupMinhasCotacoesEnv({
        fetch: async url => (String(url).includes('/api/cotafrete/bilhete')
            ? { ok: true, json: async () => ({ url: URL_BILHETE + (++n) }) }
            : { ok: true })
    });
    const w = { opener: 'x', location: { href: '' }, closed: false, close() { this.closed = true; } };
    context.window.open = (...a) => { abertas.push(a); return w; };
    cliqueGerarDav(docListeners); await esperar();
    cliqueGerarDav(docListeners, 'dav-nova-aba');
    assert.equal(abertas.length, 1, 'abriu de forma sincrona, antes do await');
    assert.equal(abertas[0][0], 'about:blank');
    assert.equal(abertas[0][1], '_blank');
    await esperar();
    assert.equal(w.location.href, URL_BILHETE + '2');
    assert.equal(w.opener, null);
    assert.equal(w.closed, false);
});

test('GERAR DAV: nova aba bloqueada avisa e nao pede bilhete', async () => {
    const chamadas = [];
    const { context, elements, docListeners } = setupMinhasCotacoesEnv({
        fetch: async url => { chamadas.push(url); return { ok: true, json: async () => ({ url: URL_BILHETE }) }; }
    });
    elements.toast = { classList: { add() {}, remove() {} }, innerHTML: '' };
    context.window.open = () => null;
    cliqueGerarDav(docListeners, 'dav-nova-aba'); await esperar();
    assert.equal(chamadas.length, 0);
    assert.equal(elements.toast.innerHTML, 'O navegador bloqueou a nova aba.');
});

test('GERAR DAV: nova aba fecha a aba em branco se o bilhete falhar', async () => {
    const { context, elements, docListeners } = setupMinhasCotacoesEnv({
        fetch: async () => ({ ok: false, status: 400, json: async () => ({ error: 'Sem vendedor.' }) })
    });
    elements.toast = { classList: { add() {}, remove() {} }, innerHTML: '' };
    const w = { location: { href: '' }, closed: false, close() { this.closed = true; } };
    context.window.open = () => w;
    cliqueGerarDav(docListeners, 'dav-nova-aba'); await esperar();
    assert.equal(w.closed, true);
    assert.equal(w.location.href, '');
    assert.match(elements.toast.innerHTML, /Sem vendedor\./);
});

test('GERAR DAV: erro do servidor aparece no toast e nao abre janela', async () => {
    const { context, elements, docListeners, anexados } = setupMinhasCotacoesEnv({
        fetch: async () => ({ ok: false, status: 400, json: async () => ({ error: 'Sua conta não tem vendedor vinculado.' }) })
    });
    elements.toast = { classList: { add() {}, remove() {} }, innerHTML: '' };
    cliqueGerarDav(docListeners); await esperar();
    assert.equal(anexados.length, 0);
    assert.match(elements.toast.innerHTML, /Sua conta não tem vendedor vinculado\./);
});

test('GERAR DAV: falha do portal mostra Maestro sem conexao', async () => {
    const { context, elements, docListeners, anexados } = setupMinhasCotacoesEnv({
        fetch: async () => { throw new Error('rede'); }
    });
    elements.toast = { classList: { add() {}, remove() {} }, innerHTML: '' };
    cliqueGerarDav(docListeners); await esperar();
    assert.equal(anexados.length, 0);
    assert.equal(elements.toast.innerHTML, 'Maestro sem conexão. Tente de novo.');
});

test('GERAR DAV: Cotafrete fora do ar mostra aviso, nao monta o iframe e destrava', async () => {
    const chamadas = [];
    let noAr = false;
    const { context, elements, docListeners, anexados } = setupMinhasCotacoesEnv({
        fetch: async (url, opts) => {
            chamadas.push({ url, opts });
            if (String(url).includes('/api/cotafrete/bilhete')) return { ok: true, json: async () => ({ url: URL_BILHETE }) };
            if (!noAr) throw new Error('fora');
            return { ok: true };
        }
    });
    elements.toast = { classList: { add() {}, remove() {} }, innerHTML: '' };
    cliqueGerarDav(docListeners); await esperar();
    assert.equal(anexados.length, 0);
    assert.equal(elements.toast.innerHTML, 'Cotafrete fora do alcance. Tente de novo em alguns minutos.');
    const sonda = chamadas[1];
    assert.equal(sonda.url, 'https://cotafrete.ventura.inf.br/login');
    assert.equal(sonda.opts.mode, 'no-cors');
    assert.equal(sonda.opts.cache, 'no-store');
    assert.ok(sonda.opts.signal);
    // destravou: da para tentar de novo
    noAr = true;
    cliqueGerarDav(docListeners); await esperar();
    assert.equal(anexados.length, 1);
});

test('GERAR DAV: com a janela aberta so o Esc age; foco vai ao Fechar e volta ao botao', async () => {
    const foco = [];
    const { context, docListeners, anexados } = setupMinhasCotacoesEnv({
        fetch: async () => ({ ok: true, json: async () => ({ url: URL_BILHETE }) })
    });
    const botao = { tagName: 'BUTTON', focus() { foco.push('botao'); } };
    context.document.activeElement = botao;
    const fechar = { focus() { foco.push('fechar'); } };
    const orig = context.document.createElement;
    context.document.createElement = function (...a) {
        const el = orig.apply(this, a);
        el.querySelector = sel => (sel === '[data-acao="fechar-dav"]' ? fechar : null);
        return el;
    };
    cliqueGerarDav(docListeners); await esperar();
    assert.deepEqual(foco, ['fechar']);
    let agiu = false;
    docListeners.keydown({ key: '/', preventDefault() { agiu = true; }, target: {} });
    assert.equal(agiu, false);
    assert.equal(anexados[0].removido, false);
    docListeners.keydown({ key: 'Escape', preventDefault() {}, target: {} });
    assert.equal(anexados[0].removido, true);
    assert.deepEqual(foco, ['fechar', 'botao']);
});

test('PLANILHA BASE.xlsx e o template embutido sao a v3 (mesmo conteudo)', async () => {
    const { context } = setupMinhasCotacoesEnv();
    const emb = Buffer.from(context.window.__TEMPLATE_PLANILHA_BASE_BASE64, 'base64');
    for (const buf of [emb, fs.readFileSync(V3)]) {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buf);
        assert.equal(wb.worksheets[0].name, 'ORÇAMENTO');
        assert.equal(wb.worksheets[0].getCell('L1').value, 'CÓDIGO HSE');
        assert.equal(wb.worksheets[0].getCell('S1').value, 'DESCRIÇÃO NO DAV');
        assert.equal(wb.worksheets[0].getCell('B38').value, 'Frete');
        assert.equal(wb.worksheets[0].getCell('B39').value, 'ITEM 1');
        // sem Local de entrega: o robô do Cotafrete recusa a planilha que ainda tem o rótulo na linha 30
        assert.equal(wb.worksheets[0].getCell('B30').value, null);
        assert.equal(wb.worksheets[0].getRow(30).hidden, true);
        assert.match(wb.worksheets[0].getCell('B31').value, /^Cliente/);
    }
});

test('exportar cotacao de 2 itens: v3 com Nº na A, itens em B2:B3, L1, B33 e aba LISTAS; validacoes de C33 registradas', async () => {
    const { context, downloads, alerts } = setupMinhasCotacoesEnv();
    await context.exportarCotacaoPlanilhaBase({
        'COTAÇÃO': '5551',
        'ITEM': 'Item 01 : 01 unid. Parafuso M12\n• Item 02 : 02 unid. Porca M12',
        'OBSERVAÇÕES': 'entregar cedo'
    });
    assert.equal(downloads.length, 1);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(downloads[0].buffer);
    const ws = wb.getWorksheet('ORÇAMENTO');
    // mesmo modelo do cotafrete: coluna A = Nº do item (=ROW()-1), PRODUTO na B
    assert.equal(ws.getCell('A1').value, 'Nº');
    assert.equal(ws.getCell('A2').value.formula, 'ROW()-1');
    assert.equal(ws.getCell('B1').value, 'PRODUTO');
    assert.equal(ws.getCell('L1').value, 'CÓDIGO HSE');
    assert.equal(ws.getCell('B33').value, 'VENDEDOR');
    assert.equal(ws.getCell('B2').value, 'Parafuso M12');
    assert.equal(ws.getCell('B3').value, 'Porca M12');
    assert.equal(ws.getCell('C3').value, 2);
    assert.equal(ws.getCell('C26').value, 'entregar cedo');
    assert.ok(ws.getCell('I2').value.formula, 'H mantem formula v3');
    assert.equal(ws.getCell('J26').value.formula, 'SUM(J2:J25)');
    for (const c of ['L2', 'M2', 'R2', 'C30', 'C31', 'C33', 'C37']) assert.equal(ws.getCell(c).value, null, c + ' nao e escrita');
    assert.ok(wb.getWorksheet('LISTAS'), 'aba LISTAS existe');
    // ExcelJS 4.4 descarta as validacoes x14 da v3: a exportacao reaplica as listas
    assert.equal(ws.getCell('C33').dataValidation?.type, 'list', 'B33 com lista suspensa no arquivo exportado');
    assert.ok(!alerts.some(a => a.includes('listas de seleção')));
});

test('exportar com CNPJ ENTREGA salvo: Cliente (C31) ja vem com o CNPJ, como texto', async () => {
    const { context, downloads } = setupMinhasCotacoesEnv();
    await context.exportarCotacaoPlanilhaBase({
        'COTAÇÃO': '5553', 'ITEM': 'Item 01 : 01 unid. Cadeira',
        'CNPJ ENTREGA': '33592510005547\n33931478000275'
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(downloads[0].buffer);
    const ws = wb.getWorksheet('ORÇAMENTO');
    assert.match(ws.getCell('B31').value, /^Cliente/);
    assert.strictEqual(ws.getCell('C31').value, '33592510005547');
});

test('exportar mais de 24 itens: so 24 vao e a tela avisa, sem sobrescrever as linhas 26+', async () => {
    const { context, downloads, alerts } = setupMinhasCotacoesEnv();
    const itens = Array.from({ length: 30 }, (_, i) => 'Item ' + String(i + 1).padStart(2, '0') + ' : 01 unid. Peca ' + (i + 1)).join('\n');
    await context.exportarCotacaoPlanilhaBase({ 'COTAÇÃO': '5552', 'ITEM': itens });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(downloads[0].buffer);
    const ws = wb.getWorksheet('ORÇAMENTO');
    assert.equal(ws.getCell('B25').value, 'Peca 24');
    assert.equal(ws.getCell('B26').value, 'OBSERVAÇÕES:');
    assert.equal(ws.getCell('B29').value, 'INFORMAÇÕES ESSENCIAIS');
    assert.ok(alerts.some(a => /24 itens/.test(a) && /30/.test(a)));
});
