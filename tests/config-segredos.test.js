const test = require('node:test');
const assert = require('node:assert/strict');
const { MASCARA, criarCofreConfig } = require('../lib/config-segredos');

test('config: senhas saem mascaradas e voltam com o valor real quando intocadas', () => {
    const cofre = criarCofreConfig();
    const visto = cofre.mascarar({ SMTP_USER: 'robo@x.com', SMTP_PASSWORD: 'segredo123', PASTA: 'C:\\impressao', VAZIA_PASSWORD: '' });
    assert.equal(visto.SMTP_PASSWORD, MASCARA);
    assert.equal(visto.VAZIA_PASSWORD, '');
    assert.equal(visto.SMTP_USER, 'robo@x.com');
    assert.doesNotMatch(JSON.stringify(visto), /segredo123/);

    assert.deepEqual(cofre.restaurar({ ...visto, PASTA: 'D:\\nova' }).SMTP_PASSWORD, 'segredo123');
    assert.equal(cofre.restaurar({ ...visto, SMTP_PASSWORD: 'nova!' }).SMTP_PASSWORD, 'nova!');
});

test('config: sem valor guardado, a máscara não é gravada como senha', () => {
    const cofre = criarCofreConfig();
    const salvo = cofre.restaurar({ SMTP_PASSWORD: MASCARA, PASTA: 'x' });
    assert.equal('SMTP_PASSWORD' in salvo, false);
    assert.equal(salvo.PASTA, 'x');
});
