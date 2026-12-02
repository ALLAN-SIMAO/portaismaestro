const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { lerSessao } = require('./dashboard-cotacoes');
const { ipDe } = require('./dashboard-auditoria');

// Botão "Atualizar Excel" da planilha_vale.html (admin ou planilha_access): planilha dos estagiários ⇄ portal.
// O portal roda os scripts Python de scripts/sync_excel com o Python do servidor:
// - cotações: scripts/sync_excel/sync_cotacoes.py (código deste repositório);
// - pedidos: scripts/sync_excel/pedidos.py, que usa o sync_planilha_portal.py já instalado
//   na pasta do serviço de NF (uma cópia só da regra, a mesma das 12:30).
// Travas e backups ficam na pasta SYNC_NF_DADOS, as mesmas do serviço de NF.
const PASTA_SCRIPTS = path.join(__dirname, '..', 'scripts', 'sync_excel');
const PADRAO = {
    planilha: '\\\\SERVIDOR2\\Publico\\PLANILHA DE CONTROLE VALE - ESTAGIARIOS (copia 1).xlsx',
    banco: '\\\\SERVIDOR2\\Publico\\ALLAN\\database\\Banco-de-dados',
    dados: '\\\\SERVIDOR2\\Publico\\ALLAN\\database\\sync_nf',
    cotafrete: '\\\\SERVIDOR2\\Publico\\ALLAN\\NUVEM\\server2012\\sync_nf',
};
const LIMITE_MS = 10 * 60 * 1000;     // a planilha tem ~15 mil linhas e fica na rede: leva segundos, não minutos
const MAX_TEXTO = 500;
// Quem pode abrir a Planilha Vale pode usar o botão (mesma regra das outras ações da planilha em server.js).
const podePlanilha = user => !!(user && (user.admin === true || user.planilha_access === true));

function configurar(env = process.env) {
    return {
        python: env.MAESTRO_PYTHON || '',
        planilha: env.PLANILHA_VALE || PADRAO.planilha,
        banco: env.MAESTRO_BANCO_DIR || PADRAO.banco,
        dados: env.SYNC_NF_DADOS || PADRAO.dados,
        cotafrete: env.COTAFRETE_SYNC_DIR || PADRAO.cotafrete,
    };
}

// Caminho absoluto do python.exe pelo PATH: no Windows o spawn procuraria antes na pasta atual
// (um python.exe plantado ali rodaria no lugar do verdadeiro).
function acharPython(env = process.env, existe = fs.existsSync) {
    const nomes = process.platform === 'win32' ? ['python.exe'] : ['python3', 'python'];
    for (const pasta of String(env.PATH || env.Path || '').split(path.delimiter)) {
        if (!pasta || !path.isAbsolute(pasta)) continue;
        for (const nome of nomes) {
            const cand = path.join(pasta, nome);
            if (existe(cand)) return cand;
        }
    }
    return null;
}

// Última linha do stdout é o JSON do script; o resto (stderr) é andamento.
function lerResultado(saida) {
    const linhas = String(saida || '').trim().split(/\r?\n/);
    for (let i = linhas.length - 1; i >= 0; i--) {
        try {
            const r = JSON.parse(linhas[i]);
            if (r && typeof r === 'object' && typeof r.sucesso === 'boolean') return r;
        } catch { /* linha que não é o resultado */ }
    }
    return null;
}

function criarAtualizarExcel({ sessoes, io, registrar, fechar, invalidar = () => {}, env = process.env,
    spawnar = spawn, achar = acharPython }) {
    const cfg = configurar(env);
    let rodando = null;   // { gravar, desde }

    // Todos que podem usar o botão veem o andamento (ninguém clica de novo achando que parou).
    function emitirAdmins(evento, dados) {
        for (const id of [...(io.sockets.adapter.rooms.get('frontend') || [])]) {
            const s = io.sockets.sockets.get(id);
            if (s && podePlanilha(lerSessao(sessoes, s))) s.emit(evento, dados);
        }
    }

    function autorizar(socket, requestId) {
        const user = lerSessao(sessoes, socket);
        if (!user) { socket.emit('sessao_invalida'); return null; }
        if (!podePlanilha(user)) {
            socket.emit('retorno_atualizar_excel', { sucesso: false, codigo: 'SEM_PERMISSAO', requestId,
                erro: 'Você não tem acesso à Planilha Vale.' });
            return null;
        }
        return user;
    }

    function rodarScript(script, args, progresso) {
        return new Promise((resolve) => {
            const python = cfg.python || achar(env);
            if (!python) return resolve({ sucesso: false, erro: 'Não achei o Python no servidor (defina MAESTRO_PYTHON).' });
            let saida = '', resto = '', terminou = false;
            let filho;
            try {
                filho = spawnar(python, [path.join(PASTA_SCRIPTS, script), ...args], {
                    cwd: PASTA_SCRIPTS, windowsHide: true,
                    env: { ...env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
                });
            } catch (e) {
                return resolve({ sucesso: false, erro: `Não consegui rodar o Python: ${e.message}` });
            }
            const fim = r => { if (!terminou) { terminou = true; clearTimeout(relogio); resolve(r); } };
            const relogio = setTimeout(() => {
                try { filho.kill(); } catch { /* já saiu */ }
                fim({ sucesso: false, erro: 'Demorou mais de 10 minutos; parei. Confira se a planilha ou a rede estão travadas.' });
            }, LIMITE_MS);
            filho.stdout.on('data', d => { saida += d.toString('utf8'); });
            filho.stderr.on('data', d => {
                resto += d.toString('utf8');
                const linhas = resto.split(/\r?\n/);
                resto = linhas.pop();
                for (const l of linhas) if (l.trim()) progresso(l.trim());
            });
            filho.on('error', e => fim({ sucesso: false, erro: `Não consegui rodar o Python: ${e.message}` }));
            filho.on('close', (codigo) => {
                const r = lerResultado(saida);
                if (r) return fim(r);
                const ultima = (resto.trim() || saida.trim()).split(/\r?\n/).pop() || '';
                fim({ sucesso: false, erro: `O script parou sem resultado (código ${codigo}). ${ultima}`.trim() });
            });
        });
    }

    async function executar(gravar, progresso) {
        const comuns = ['--planilha', cfg.planilha, '--dados', cfg.dados, ...(gravar ? ['--gravar'] : [])];
        progresso('Comparando cotações...');
        const cot = await rodarScript('sync_cotacoes.py',
            ['--cotacoes', path.win32.join(cfg.banco, 'COTAÇÕES.json'), ...comuns], progresso);
        progresso('Comparando pedidos...');
        const ped = await rodarScript('pedidos.py',
            ['--cotafrete', cfg.cotafrete, '--pedidos', path.win32.join(cfg.banco, 'PEDIDOS.json'), ...comuns], progresso);
        const texto = r => String((r.sucesso ? r.mensagem : r.erro) || '').slice(0, MAX_TEXTO);
        return {
            sucesso: cot.sucesso && ped.sucesso,
            mensagem: [cot.sucesso ? texto(cot) : `Cotações — erro: ${texto(cot)}`,
                ped.sucesso ? texto(ped) : `Pedidos — erro: ${texto(ped)}`].join('\n'),
            gravou: !!(cot.gravou || ped.gravou),
        };
    }

    async function solicitar(socket, dados) {
        const requestId = typeof dados?.requestId === 'string' ? dados.requestId.slice(0, 80) : '';
        const user = autorizar(socket, requestId);
        if (!user) return;
        const gravar = dados?.gravar === true;
        if (rodando) {
            return socket.emit('retorno_atualizar_excel', { sucesso: false, gravar, requestId,
                erro: `${rodando.gravar ? 'Uma atualização' : 'Uma conferência'} do Excel já está rodando. Espere terminar.` });
        }
        rodando = { gravar, desde: Date.now() };
        const reg = registrar({ email: user.email || null, ip: ipDe(socket), area: 'planilha',
            acao: gravar ? 'atualizar_excel' : 'previa_excel', alvo: 'Planilha Vale (Excel)', detalhes: { gravar } });
        emitirAdmins('progresso_atualizar_excel', { gravar, mensagem: `Disparado por ${user.email || 'um usuário da planilha'}.` });
        let r;
        try {
            r = await executar(gravar, mensagem => emitirAdmins('progresso_atualizar_excel', { gravar, mensagem: mensagem.slice(0, MAX_TEXTO) }));
        } catch (e) {
            r = { sucesso: false, mensagem: '', erro: e.message };
        } finally {
            rodando = null;
        }
        fechar(reg && reg.id, { sucesso: r.sucesso, [r.sucesso ? 'mensagem' : 'erro']: r.sucesso ? r.mensagem : (r.erro || r.mensagem) });
        if (r.gravou) {
            invalidar();
            io.to('frontend').emit('planilha_atualizada');
        }
        // Erro de um lado não esconde o resumo do outro: a mensagem leva os dois.
        emitirAdmins('retorno_atualizar_excel', { sucesso: r.sucesso, gravar, requestId,
            ...(r.sucesso ? { mensagem: r.mensagem } : { erro: r.erro || r.mensagem }) });
    }

    function conectar(socket) {
        socket.on('solicitar_atualizar_excel', (dados = {}) => { solicitar(socket, dados); });
    }

    return { conectar, executar, rodando: () => rodando };
}

module.exports = { criarAtualizarExcel, configurar, acharPython, lerResultado, PASTA_SCRIPTS };
