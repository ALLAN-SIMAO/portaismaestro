// Bilhete de entrada no Cotafrete: base64url(JSON) + "." + base64url(HMAC-SHA256(segredo, parte1)).
// Validade curta (60 s) e uso único do lado do Cotafrete. Nunca registrar o bilhete em log/auditoria.
const crypto = require('crypto');

function criarBilhete({ vendedor, email, nome }, segredo, agoraSeg = Math.floor(Date.now() / 1000), nonce = crypto.randomBytes(16).toString('hex')) {
    const payload = { v: vendedor, e: email, n: nome, exp: agoraSeg + 60, nonce };
    const parte1 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const assinatura = crypto.createHmac('sha256', segredo).update(parte1, 'ascii').digest().toString('base64url');
    return parte1 + '.' + assinatura;
}

function urlEntrada(base, bilhete, destino = '/dav') {
    return `${String(base).replace(/\/+$/, '')}/maestro/entrar?bilhete=${encodeURIComponent(bilhete)}&destino=${encodeURIComponent(destino)}`;
}

module.exports = { criarBilhete, urlEntrada };
