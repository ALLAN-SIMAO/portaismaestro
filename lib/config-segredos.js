/* Senhas do CONFIG.json do gerenciador nunca chegam ao navegador: o servidor troca o valor por
   MASCARA ao repassar e, ao salvar, devolve o valor real guardado quando o campo veio intocado. */
'use strict';

const MASCARA = '********';
const CHAVE_SECRETA = /PASS|SENHA|SECRET|TOKEN|API_?KEY/i;

const ehSecreta = chave => CHAVE_SECRETA.test(String(chave));

function criarCofreConfig() {
    let guardados = {};

    // config vinda do gerenciador: guarda os segredos reais e devolve cópia mascarada
    function mascarar(config) {
        if (!config || typeof config !== 'object') return config;
        const copia = {};
        for (const [chave, valor] of Object.entries(config)) {
            if (ehSecreta(chave)) {
                guardados[chave] = valor;
                copia[chave] = valor === '' || valor == null ? '' : MASCARA;
            } else copia[chave] = valor;
        }
        return copia;
    }

    // config vinda do navegador: campo secreto ainda com a máscara = manter o valor real
    function restaurar(config) {
        if (!config || typeof config !== 'object') return config;
        const copia = { ...config };
        for (const [chave, valor] of Object.entries(copia)) {
            if (!ehSecreta(chave) || valor !== MASCARA) continue;
            if (Object.prototype.hasOwnProperty.call(guardados, chave)) copia[chave] = guardados[chave];
            else delete copia[chave];
        }
        return copia;
    }

    return { mascarar, restaurar };
}

module.exports = { MASCARA, ehSecreta, criarCofreConfig };
