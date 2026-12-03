// Abre o script principal de uma planilha (planilha_vale.html ou planilha_anmyna.html) num vm, sem
// navegador: a página é de mentira (elementos vazios), o socket não conecta, e a tabela real
// (public/planilhas/tabela.js) filtra e ordena. A configuração que a página passa para
// PlanilhaTabela.criar fica guardada, para o teste filtrar com as mesmas colunas e atalhos da tela.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function elemento() {
    return {
        style: {}, dataset: {}, value: '', hidden: false, innerHTML: '', textContent: '', disabled: false,
        classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        addEventListener() {}, appendChild() {}, remove() {}, focus() {}, click() {},
        querySelector: () => elemento(), querySelectorAll: () => [],
    };
}

function scriptsInline(html) {
    return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(m => !/\bsrc=/.test(m[1])).map(m => m[2]);
}

// marca: um trecho que só existe no script principal da página
function abrirPlanilha(arquivo, marca, extras = {}) {
    const html = fs.readFileSync(path.join(__dirname, '../public', arquivo), 'utf8');
    const principal = scriptsInline(html).find(s => s.includes(marca));
    if (!principal) throw new Error(`script com "${marca}" não achado em ${arquivo}`);
    const elementos = {};
    const document = {
        getElementById: id => (elementos[id] ||= elemento()),
        querySelector: () => elemento(), querySelectorAll: () => [],
        addEventListener() {}, createElement: () => elemento(), body: elemento(),
        ...(extras.document || {}),
    };
    const socket = { emit() {}, on() {}, id: 'teste', connected: false, disconnect() {} };
    const context = vm.createContext({
        console, document, sessionAtual: 'teste',
        localStorage: { getItem: () => null, setItem() {}, removeItem() {}, clear() {} },
        io: () => socket, ligarSeletorVendedores: () => () => {}, montarSeletor() {}, definirVendedores() {}, lerVendedores: () => '',
        setInterval() {}, setTimeout, clearTimeout, setImmediate, alert() {}, confirm: () => true,
        location: {}, navigator: {}, addEventListener() {}, scrollTo() {},
        ...extras.globais,
    });
    context.window = context;   // no navegador, window é o próprio escopo global
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/planilhas/tabela.js'), 'utf8'), context);
    const real = context.PlanilhaTabela;
    let cfg = null, aba = null;
    const api = {
        atualizar() {}, carregando() {}, erro() {}, lista: () => [],
        aba: () => aba,
        trocar(id) { aba = id; if (cfg.aoMudarAba) cfg.aoMudarAba(id); },
        trocarVisoes(novas) { cfg.visoes = novas; },
    };
    context.PlanilhaTabela = { ...real, criar(c) { cfg = c; aba = c.inicial || c.visoes[0].id; return api; } };
    if (extras.antes) extras.antes(context);
    vm.runInContext(principal, context);

    const visao = id => cfg.visoes.find(v => v.id === id);
    return {
        context, html, elementos, api,
        cfg: () => cfg,
        visao,
        // índice da coluna pelo nome que aparece no cabeçalho
        coluna: (id, nome) => { const i = visao(id).colunas.findIndex(c => c.nome === nome); if (i < 0) throw new Error(`coluna ${nome}`); return i; },
        // filtra como a tela: estado = { filtro, filtros: { coluna: { sel, periodo, de, ate } }, ordem, recentes }
        filtrar(id, estado = {}, busca = '') {
            const lista = real.filtrarRegistros(visao(id), { filtro: 'todas', filtros: {}, ordem: null, ...estado }, busca);
            if (cfg.aoFiltrar) cfg.aoFiltrar(id, lista);
            return lista;
        },
    };
}

module.exports = { abrirPlanilha, scriptsInline };
