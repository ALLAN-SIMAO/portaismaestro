const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { criarAtualizarExcel, acharPython, lerResultado, configurar } = require('../lib/atualizar-excel');

// Processo falso: devolve, por script, o JSON e o andamento que o Python mandaria.
function processoFalso(respostas, chamadas) {
  return (cmd, args, op) => {
    const script = path.basename(args[0]);
    chamadas.push({ cmd, script, args: args.slice(1), op });
    const p = new EventEmitter();
    p.stdout = new EventEmitter();
    p.stderr = new EventEmitter();
    p.kill = () => {};
    setImmediate(() => {
      const r = respostas[script];
      if (r instanceof Error) return p.emit('error', r);
      p.stderr.emit('data', Buffer.from(`lendo ${script}\n`));
      p.stdout.emit('data', Buffer.from(typeof r === 'string' ? r : `aviso solto\n${JSON.stringify(r)}\n`));
      p.emit('close', 0);
    });
    return p;
  };
}

function setup({ user = { admin: true }, respostas = {} } = {}) {
  const sessions = new Map(), handlers = {}, recebidos = { cliente: [], outro: [] }, auditados = [], fechados = [],
    chamadas = [], salas = [];
  let invalidado = 0;
  const socket = (id, sessionId) => ({ id, sessionId, handshake: { address: '10.0.0.9' },
    on: (e, fn) => { if (id === 'cliente') handlers[e] = fn; }, emit: (e, d) => recebidos[id].push({ e, d }) });
  const cliente = socket('cliente', 's1'), outro = socket('outro', 's2');
  sessions.set('s1', JSON.stringify({ email: 'admin@example.test', expires: Date.now() + 100000, ...user }));
  sessions.set('s2', JSON.stringify({ email: 'vendedor@example.test', expires: Date.now() + 100000, admin: false }));
  const io = {
    to: sala => ({ emit: (e, d) => salas.push({ sala, e, d }) }),
    sockets: { adapter: { rooms: new Map([['frontend', new Set(['cliente', 'outro'])]]) },
      sockets: new Map([['cliente', cliente], ['outro', outro]]) },
  };
  const ax = criarAtualizarExcel({ sessoes: sessions, io,
    registrar: d => { auditados.push(d); return { id: 'aud-' + auditados.length }; },
    fechar: (id, dados) => fechados.push({ id, dados }), invalidar: () => { invalidado++; },
    env: { MAESTRO_PYTHON: 'C:\\Python38\\python.exe' }, spawnar: processoFalso(respostas, chamadas) });
  ax.conectar(cliente);
  const pedir = d => handlers.solicitar_atualizar_excel(d);
  const retorno = () => recebidos.cliente.filter(m => m.e === 'retorno_atualizar_excel').at(-1)?.d;
  return { ax, pedir, retorno, recebidos, auditados, fechados, chamadas, salas, invalidado: () => invalidado };
}

// Espera a rodada terminar e o retorno chegar, sem prazo fixo: com a máquina ocupada 20 ms não bastavam.
async function esperar(s) {
  for (let i = 0; i < 300 && !(s.ax.rodando() === null && s.retorno()); i++) await new Promise(r => setTimeout(r, 10));
}

test('prévia roda cotações e depois pedidos sem --gravar, e só admins veem', async () => {
  const s = setup({ respostas: {
    'sync_cotacoes.py': { sucesso: true, gravou: false, mensagem: 'Cotações — faltam no Excel: 2' },
    'pedidos.py': { sucesso: true, gravou: false, mensagem: 'Pedidos — faltam no Excel: 1' } } });
  await s.pedir({ gravar: false, requestId: 'r1' });
  await esperar(s);
  assert.deepEqual(s.chamadas.map(c => c.script), ['sync_cotacoes.py', 'pedidos.py']);
  assert.ok(s.chamadas.every(c => !c.args.includes('--gravar')));
  assert.equal(s.chamadas[0].cmd, 'C:\\Python38\\python.exe');
  assert.match(s.chamadas[0].args.join(' '), /COTAÇÕES\.json/);
  assert.match(s.chamadas[1].args.join(' '), /--cotafrete .*sync_nf/);
  assert.equal(s.chamadas[0].op.env.PYTHONIOENCODING, 'utf-8');
  const r = s.retorno();
  assert.equal(r.sucesso, true);
  assert.equal(r.requestId, 'r1');
  assert.equal(r.mensagem, 'Cotações — faltam no Excel: 2\nPedidos — faltam no Excel: 1');
  assert.ok(s.recebidos.cliente.some(m => m.e === 'progresso_atualizar_excel' && m.d.mensagem === 'lendo pedidos.py'));
  assert.equal(s.recebidos.outro.length, 0);                        // vendedor não recebe nada
  assert.equal(s.invalidado(), 0);
  assert.equal(s.auditados[0].acao, 'previa_excel');
});

test('gravar avisa as telas para recarregar e erro de um lado não esconde o outro', async () => {
  const s = setup({ respostas: {
    'sync_cotacoes.py': { sucesso: true, gravou: true, mensagem: 'Cotações — Excel: +2' },
    'pedidos.py': { sucesso: false, erro: 'Portal mudou; recalcular.' } } });
  await s.pedir({ gravar: true });
  await esperar(s);
  assert.ok(s.chamadas.every(c => c.args.includes('--gravar')));
  const r = s.retorno();
  assert.equal(r.sucesso, false);
  assert.match(r.erro, /Cotações — Excel: \+2/);
  assert.match(r.erro, /Pedidos — erro: Portal mudou/);
  assert.equal(s.invalidado(), 1);
  assert.ok(s.salas.some(m => m.sala === 'frontend' && m.e === 'planilha_atualizada'));
  assert.equal(s.fechados[0].id, 'aud-1');
  assert.equal(s.fechados[0].dados.sucesso, false);
});

test('sem admin e sem acesso à planilha é recusado sem rodar nem auditar', async () => {
  const s = setup({ user: { admin: false } });
  await s.pedir({ gravar: true, requestId: 'x' });
  assert.equal(s.retorno().codigo, 'SEM_PERMISSAO');
  assert.equal(s.chamadas.length, 0);
  assert.equal(s.auditados.length, 0);
});

test('quem tem acesso à planilha (sem ser admin) pode rodar', async () => {
  const s = setup({ user: { admin: false, planilha_access: true }, respostas: {
    'sync_cotacoes.py': { sucesso: true, mensagem: 'a' }, 'pedidos.py': { sucesso: true, mensagem: 'b' } } });
  await s.pedir({ gravar: false, requestId: 'p1' });
  await esperar(s);
  assert.equal(s.retorno().sucesso, true);
  assert.equal(s.chamadas.length, 2);
});

test('segundo clique com a primeira rodada no meio é recusado', async () => {
  const s = setup({ respostas: { 'sync_cotacoes.py': { sucesso: true, mensagem: 'a' }, 'pedidos.py': { sucesso: true, mensagem: 'b' } } });
  const primeira = s.pedir({ gravar: true });
  await s.pedir({ gravar: false, requestId: 'r2' });
  assert.match(s.retorno().erro, /já está rodando/);
  await primeira;
  await esperar(s);
  assert.equal(s.ax.rodando(), null);
});

test('python que não roda ou script sem resultado viram erro legível', async () => {
  const s = setup({ respostas: { 'sync_cotacoes.py': new Error('spawn ENOENT'), 'pedidos.py': 'Traceback...\nImportError: openpyxl\n' } });
  await s.pedir({ gravar: false });
  await esperar(s);
  const r = s.retorno();
  assert.equal(r.sucesso, false);
  assert.match(r.erro, /Não consegui rodar o Python: spawn ENOENT/);
  assert.match(r.erro, /sem resultado.*ImportError: openpyxl/);
});

test('acharPython só aceita pasta absoluta do PATH e lerResultado pega a última linha JSON', () => {
  const pasta = path.resolve('py38');
  const esperado = path.join(pasta, process.platform === 'win32' ? 'python.exe' : 'python3');
  assert.equal(acharPython({ PATH: ['.', 'relativa', pasta].join(path.delimiter) }, () => true), esperado);
  assert.equal(acharPython({ PATH: ['.', 'relativa'].join(path.delimiter) }, () => true), null);
  assert.deepEqual(lerResultado('x\n{"sucesso":true,"mensagem":"m"}\n'), { sucesso: true, mensagem: 'm' });
  assert.equal(lerResultado('{"outra":1}'), null);
  assert.equal(configurar({ PLANILHA_VALE: 'C:\\p.xlsx' }).planilha, 'C:\\p.xlsx');
});
