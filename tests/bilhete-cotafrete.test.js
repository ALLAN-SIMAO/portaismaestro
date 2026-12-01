const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
globalThis.WebSocket ??= require('ws');
const { io } = require('../node_modules/socket.io/client-dist/socket.io.js');

const root = path.join(__dirname, '..');
const SEGREDO = 'segredo-de-teste-com-32-caracteres!';
function event(socket, name, timeout = 4000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { socket.off(name, handler); reject(new Error('Sem evento: ' + name)); }, timeout);
        function handler(data) { clearTimeout(timer); resolve(data); }
        socket.once(name, handler);
    });
}
async function portFree() {
    const listener = net.createServer(); await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
    const port = listener.address().port; await new Promise(resolve => listener.close(resolve)); return port;
}
function post(port, headers) {
    return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: '/api/cotafrete/bilhete', method: 'POST', headers }, res => {
            let corpo = ''; res.on('data', d => corpo += d);
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: JSON.parse(corpo) }));
        });
        req.on('error', reject); req.end();
    });
}
async function subir(t, extraEnv) {
    const port = await portFree(), robo = crypto.randomBytes(32).toString('hex');
    const sockets = [];
    const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), ROBO_SECRET: robo, MASTER_SECRET: crypto.randomBytes(32).toString('hex'), ...extraEnv };
    for (const k of Object.keys(extraEnv)) if (extraEnv[k] === undefined) delete env[k];
    const child = spawn(process.env.NODE_DO_SERVIDOR || process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    t.after(() => { sockets.forEach(s => s.disconnect()); child.kill(); });
    await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Servidor não iniciou.')), 10000);
        child.stdout.on('data', d => { if (String(d).includes('rodando na porta')) { clearTimeout(timer); resolve(); } });
        child.once('exit', code => { clearTimeout(timer); reject(new Error('Servidor encerrou: ' + code)); });
    });
    async function client(auth = {}) {
        const s = io(`http://127.0.0.1:${port}`, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
        sockets.push(s); await event(s, 'connect'); return s;
    }
    const bot = await client({ robo_secret: robo });
    const pronto = event(bot, 'sincronizar_estado'); bot.emit('sou_o_robo'); await pronto;
    bot.on('validar_login', d => bot.emit('resultado_login', { sucesso: true, user: d.user, vendedor: d.user.startsWith('sem') ? '' : 'MICHELI', nome: 'MICHELI DA SILVA RIBEIRO', clientId: d.clientId }));
    async function login(user) {
        const s = await client(), r = event(s, 'resposta_login');
        s.emit('solicitar_login', { user, pass: 'x' });
        const dados = await r; s.disconnect(); return dados.sessionId;
    }
    return { port, login };
}

test('rota do bilhete: 401 sem sessão ou com sessão inválida', async t => {
    const { port } = await subir(t, { COTAFRETE_SSO_SEGREDO: SEGREDO });
    assert.equal((await post(port, {})).status, 401);
    const r = await post(port, { 'x-session-id': 'inexistente' });
    assert.equal(r.status, 401);
    assert.equal(r.json.error, 'Sessão inválida ou expirada. Entre novamente.');
});

test('rota do bilhete: 503 sem COTAFRETE_SSO_SEGREDO', async t => {
    const { port, login } = await subir(t, { COTAFRETE_SSO_SEGREDO: undefined });
    const r = await post(port, { 'x-session-id': await login('micheli@exemplo.com') });
    assert.equal(r.status, 503);
    assert.equal(r.json.error, 'Gerar DAV no Maestro não configurado.');
});

test('rota do bilhete: 400 sem vendedor vinculado', async t => {
    const { port, login } = await subir(t, { COTAFRETE_SSO_SEGREDO: SEGREDO });
    const r = await post(port, { 'x-session-id': await login('sem@exemplo.com') });
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'Sua conta não tem vendedor vinculado.');
});

test('rota do bilhete: 200 com URL de entrada e bilhete do vendedor da sessão', async t => {
    const { port, login } = await subir(t, { COTAFRETE_SSO_SEGREDO: SEGREDO, COTAFRETE_PUBLICO_URL: 'https://cota.exemplo.test' });
    const r = await post(port, { 'x-session-id': await login('micheli@exemplo.com') });
    assert.equal(r.status, 200);
    assert.equal(r.headers['cache-control'], 'no-store');
    const prefixo = 'https://cota.exemplo.test/maestro/entrar?bilhete=';
    assert.ok(r.json.url.startsWith(prefixo), r.json.url);
    const u = new URL(r.json.url);
    assert.equal(u.searchParams.get('destino'), '/dav');
    const [parte1, assinatura] = u.searchParams.get('bilhete').split('.');
    const esperada = crypto.createHmac('sha256', SEGREDO).update(parte1, 'ascii').digest().toString('base64url');
    assert.equal(assinatura, esperada);
    const payload = JSON.parse(Buffer.from(parte1, 'base64url').toString('utf8'));
    assert.equal(payload.v, 'MICHELI');
    assert.equal(payload.e, 'micheli@exemplo.com');
});
