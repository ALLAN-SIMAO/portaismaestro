const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

// Extrai a função destinoVoltar de um arquivo e roda com um localStorage falso.
function destino(arquivo, dados) {
    const m = pub(arquivo).match(/function destinoVoltar\(\) \{[\s\S]*?\r?\n\s*\}\r?\n/);
    assert.ok(m, `${arquivo} sem destinoVoltar`);
    const localStorage = { getItem: k => (k in dados ? dados[k] : null) };
    return new Function('localStorage', `${m[0]}; return destinoVoltar();`)(localStorage);
}

for (const arquivo of ['dashboard-comum/base.js', 'dashboard-cotacoes/app.js']) {
    test(`${arquivo}: "Voltar" das estatísticas respeita quem está logado`, () => {
        assert.equal(destino(arquivo, { maestro_admin: 'true', maestro_vendedor: 'ANA' }).href, 'index.html?portais=1');
        assert.equal(destino(arquivo, { maestro_admin: 'false', maestro_vendedor: 'ANA' }).href, 'minhas_cotacoes.html');
        assert.equal(destino(arquivo, { maestro_admin: 'false', maestro_setor: 'financeiro' }).href, 'financeiro.html');
        assert.equal(destino(arquivo, { maestro_admin: 'false' }).href, 'index.html?portais=1');
    });
}

test('minhas cotações: Portais virou menu com os portais do seletor do index', () => {
    const tela = pub('minhas-cotacoes/tela.js');
    assert.doesNotMatch(tela, /<a href="index\.html\?portais=1">/, 'o botão Portais não deve mais ir para o index');
    assert.match(tela, /id="pop-portais"/);
    assert.match(tela, /getElementById\('seletor-portal'\)/, 'a lista deve ser lida do seletor do index');

    // a lista reserva (usada até o index responder) tem de bater com o <select> do index
    const sel = pub('index.html').match(/<select id="seletor-portal"[\s\S]*?<\/select>/)[0];
    const doIndex = [...sel.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map(m => [m[1], m[2].trim()]);
    const reserva = tela.match(/let portaisLista = (\[[\s\S]*?\]);/)[1];
    assert.deepEqual(new Function(`return ${reserva}`)(), doIndex);
    for (const [v] of doIndex) assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', `${v}.html`)), `${v}.html não existe`);
});
