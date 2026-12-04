const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pasta = path.join(__dirname, '../public');
const codigo = fs.readFileSync(path.join(pasta, 'dashboard-comum/captcha-global.js'), 'utf8');

// DOM mínimo: o bastante para o modal montar, abrir e fechar
function elemento() {
    const filhos = {};
    const ouvintes = {};
    const el = {
        hidden: false, textContent: '', src: '', className: '', style: {},
        set innerHTML(v) { this._html = v; },
        get innerHTML() { return this._html || ''; },
        appendChild(f) { return f; },
        addEventListener(tipo, fn) { (ouvintes[tipo] = ouvintes[tipo] || []).push(fn); },
        disparar(tipo, ev) { (ouvintes[tipo] || []).forEach(fn => fn(ev)); },
        querySelector(sel) { return (filhos[sel] = filhos[sel] || elemento()); },
        getBoundingClientRect: () => ({ left: 10, top: 20, width: 150, height: 75 }),
        naturalWidth: 300, naturalHeight: 150,
    };
    return el;
}

function carregar({ comIo = true } = {}) {
    const ouvintesDoc = {};
    const document = {
        title: 'Tela', currentScript: { src: 'http://x/dashboard-comum/captcha-global.js' },
        head: elemento(), body: elemento(),
        createElement: () => elemento(),
        getElementById: () => null,
        addEventListener(tipo, fn) { (ouvintesDoc[tipo] = ouvintesDoc[tipo] || []).push(fn); },
    };
    const sockets = [];
    const window = { addEventListener() {} };
    if (comIo) {
        window.io = function () {
            const handlers = {}, emitidos = [];
            const s = { handlers, emitidos, on: (ev, fn) => { handlers[ev] = fn; }, emit: (...a) => emitidos.push(a) };
            sockets.push(s);
            return s;
        };
        window.io.versao = '4';
    }
    const ctx = { window, document, localStorage: { getItem: () => null }, setTimeout, clearTimeout };
    vm.createContext(ctx);
    vm.runInContext(codigo, ctx);
    return { window, document, sockets };
}

test('envolve o io() da tela: o socket da página já escuta o captcha', () => {
    const { window, sockets } = carregar();
    assert.equal(window.io.versao, '4', 'mantém as propriedades do io original');
    const s = window.io({});
    assert.equal(sockets.length, 1);
    for (const ev of ['nova_imagem', 'captcha_resolvido', 'clique_captcha_recusado']) {
        assert.equal(typeof s.handlers[ev], 'function', `escuta ${ev}`);
    }
});

test('quadro do robô abre o modal; resolvido fecha; captcha novo reabre', () => {
    const { window, document, sockets } = carregar();
    const s = window.io({});
    assert.equal(window.CaptchaGlobal.aberto(), false);
    s.handlers.nova_imagem({ imagem: 'AAAA' });
    assert.equal(window.CaptchaGlobal.aberto(), true);
    assert.match(document.title, /^⚠️ Captcha · Tela$/);

    s.handlers.captcha_resolvido();
    assert.equal(window.CaptchaGlobal.aberto(), false);
    assert.equal(document.title, 'Tela');

    s.handlers.nova_imagem({ imagem: 'BBBB' });
    assert.equal(window.CaptchaGlobal.aberto(), true, 'captcha novo reabre');
    window.CaptchaGlobal.encerrar();
    assert.equal(sockets.length, 1);
});

test('ignora quadro sem imagem', () => {
    const { window } = carregar();
    const s = window.io({});
    s.handlers.nova_imagem({});
    s.handlers.nova_imagem(null);
    assert.equal(window.CaptchaGlobal.aberto(), false);
});

test('toda tela do portal com socket inclui o modal logo depois do socket.io (menos o Coupa, que tem o seu)', () => {
    const paginas = fs.readdirSync(pasta).filter(f => f.endsWith('.html') && !f.includes('backup'));
    for (const nome of paginas) {
        const html = fs.readFileSync(path.join(pasta, nome), 'utf8');
        const temSocket = /socket\.io(\/4\.7\.2)?\/socket\.io\.js/.test(html);
        if (!temSocket || nome === 'coupa.html') continue;
        assert.match(html, /socket\.io\.js"( defer)?><\/script>\s*<script src="dashboard-comum\/captcha-global\.js"( defer)?><\/script>/,
            `${nome} deve incluir captcha-global.js logo após o socket.io`);
    }
});
