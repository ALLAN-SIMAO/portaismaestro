// Cache das planilhas que as telas pedem o tempo todo (planilha_vale.html e planilha_anmyna.html).
const fs = require('node:fs');
const crypto = require('node:crypto');

// Versão de um conteúdo: o navegador manda a que já tem e, se for a mesma, não recebe tudo de novo
function versaoDe(conteudo) {
    return crypto.createHash('sha1').update(JSON.stringify(conteudo)).digest('hex').slice(0, 16);
}

// JSON lido do disco (ou da rede): só relê quando a data ou o tamanho do arquivo mudam.
// Leitura assíncrona: um arquivo lento na rede não trava o servidor para os outros usuários.
function criarCacheArquivoJson(obterCaminho) {
    let guardado = null;   // { caminho, mtimeMs, size, json }
    let lendo = null;      // leitura em andamento, dividida entre quem pedir ao mesmo tempo

    async function lerDoDisco() {
        const caminho = obterCaminho();
        const st = await fs.promises.stat(caminho);   // arquivo ausente: o erro (ENOENT) sobe para quem chamou
        if (guardado && guardado.caminho === caminho && guardado.mtimeMs === st.mtimeMs && guardado.size === st.size) {
            return guardado;
        }
        const json = JSON.parse(await fs.promises.readFile(caminho, 'utf-8'));
        guardado = { caminho, mtimeMs: st.mtimeMs, size: st.size, json, versao: `${st.mtimeMs}-${st.size}` };
        return guardado;
    }

    // devolve { json, versao }; a versão muda quando o arquivo muda
    function ler() {
        if (!lendo) lendo = lerDoDisco().finally(() => { lendo = null; });
        return lendo.then(g => ({ json: g.json, versao: g.versao }));
    }

    return { ler, limpar: () => { guardado = null; } };
}

// Planilha geral (planilha_vale): quem tem acesso a ela recebe sempre os mesmos dados.
// Guarda a última resposta do robô (a tela abre na hora com ela) e junta os pedidos
// que chegam enquanto o robô ainda está lendo, para ele ler a planilha uma vez só.
function criarFilaPlanilhaGeral({ agora = Date.now, esperaMaxMs = 60000 } = {}) {
    let ultima = null;      // { dados, versao }
    let pedidoEm = 0;
    const aguardando = new Map();   // id do cliente -> versão que ele já tem

    return {
        ultima: () => ultima,
        // true: é preciso pedir ao robô; false: já há um pedido em andamento que vai servir este cliente
        entrar(id, versaoDoCliente = null) {
            aguardando.set(id, versaoDoCliente);
            if (pedidoEm && agora() - pedidoEm < esperaMaxMs) return false;
            pedidoEm = agora();
            return true;
        },
        // resposta do robô chegou: guarda se deu certo e devolve quem estava esperando, [id, versão que ele tem]
        receber(dados, versao) {
            if (dados && dados.sucesso) ultima = { dados, versao };
            pedidoEm = 0;
            const esperando = [...aguardando];
            aguardando.clear();
            return esperando;
        },
        sair(id) { aguardando.delete(id); },
        // a planilha mudou: a cópia guardada deixa de valer
        invalidar() { ultima = null; },
        // robô caiu: o pedido em andamento não vai voltar
        roboCaiu() { pedidoEm = 0; aguardando.clear(); }
    };
}

module.exports = { criarCacheArquivoJson, criarFilaPlanilhaGeral, versaoDe };
