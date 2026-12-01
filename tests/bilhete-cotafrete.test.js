const test = require('node:test');
const assert = require('node:assert');
const { criarBilhete, urlEntrada } = require('../lib/bilhete-cotafrete');

const SEGREDO = 'segredo-de-teste-com-32-caracteres!';
const FIXTURE = 'eyJ2IjoiTUlDSEVMSSIsImUiOiJtaWNoZWxpQGV4ZW1wbG8uY29tIiwibiI6Ik1JQ0hFTEkgREEgU0lMVkEgUklCRUlSTyIsImV4cCI6MTc2NDU5MDQ2MCwibm9uY2UiOiIwMDExMjIzMzQ0NTU2Njc3ODg5OWFhYmJjY2RkZWVmZiJ9.IvlEEs0PVkrnD9J9fozz5ShgtjooxFRBOykJvhu7VdY';
const FICHA = { vendedor: 'MICHELI', email: 'micheli@exemplo.com', nome: 'MICHELI DA SILVA RIBEIRO' };

test('criarBilhete fixture', () => {
    assert.strictEqual(criarBilhete(FICHA, SEGREDO, 1764590400, '00112233445566778899aabbccddeeff'), FIXTURE);
});

test('urlEntrada sem barra dupla e com destino codificado', () => {
    assert.strictEqual(
        urlEntrada('https://cotafrete.ventura.inf.br/', 'a.b'),
        'https://cotafrete.ventura.inf.br/maestro/entrar?bilhete=a.b&destino=%2Fdav'
    );
});

test('nonces diferentes geram bilhetes diferentes', () => {
    assert.notStrictEqual(criarBilhete(FICHA, SEGREDO), criarBilhete(FICHA, SEGREDO));
});
