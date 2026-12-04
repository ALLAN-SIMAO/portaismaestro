// Modal do captcha em todas as telas do portal: quando um robô para num captcha, todo usuário logado,
// em qualquer tela aberta, vê o desafio por cima da página e pode resolvê-lo clicando na imagem
// (o servidor aceita o clique de qualquer logado enquanto o robô transmite quadros, ver 'clique_no_captcha').
//
// Incluir logo DEPOIS do socket.io.js e ANTES do script da tela: assim o modal usa o mesmo socket da tela
// (envolve window.io e escuta todo socket criado). Tela sem socket.io: o script abre uma conexão própria.
// O modal some sozinho quando o robô avisa 'captcha_resolvido' ou para de mandar quadros (8 s).
// "Fechar" esconde até o próximo captcha; o aviso volta no próximo desafio.
(function () {
    if (window.CaptchaGlobal) return;
    const ls = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const SEM_QUADRO_MS = 8000;
    const CSS = (document.currentScript && document.currentScript.src || '/dashboard-comum/captcha-global.js')
        .replace(/\.js(\?.*)?$/, '.css');

    let socketAtual = null;
    let aberto = false;
    let dispensado = false;   // usuário fechou: só reabre num captcha novo
    let timer = null;
    let el = null;

    function srcDe(imagem) {
        const s = String(imagem);
        return s.startsWith('data:image') ? s : `data:image/png;base64,${s}`;
    }

    function montar() {
        if (el) return el;
        if (!document.getElementById('cg-estilo')) {
            const link = document.createElement('link');
            link.id = 'cg-estilo';
            link.rel = 'stylesheet';
            link.href = CSS;
            document.head.appendChild(link);
        }
        el = document.createElement('div');
        el.className = 'cg-fundo';
        el.hidden = true;
        el.innerHTML = `
            <div class="cg-modal" role="alertdialog" aria-modal="true" aria-labelledby="cg-titulo" aria-describedby="cg-texto">
                <div class="cg-topo">
                    <div>
                        <h2 id="cg-titulo">Captcha no portal</h2>
                        <p id="cg-texto">O robô parou num captcha. Qualquer pessoa logada pode resolver: clique na imagem como clicaria no site.</p>
                    </div>
                    <button type="button" class="cg-fechar" aria-label="Fechar aviso do captcha">&times;</button>
                </div>
                <div class="cg-palco"><img class="cg-img" alt="Captcha do portal (clique para responder)"></div>
                <p class="cg-status" aria-live="polite"></p>
            </div>`;
        document.body.appendChild(el);
        el.querySelector('.cg-fechar').addEventListener('click', () => { dispensado = true; esconder(); });
        el.querySelector('.cg-img').addEventListener('click', clicar);
        document.addEventListener('keydown', e => { if (aberto && e.key === 'Escape') { dispensado = true; esconder(); } });
        return el;
    }

    function status(msg) {
        if (el) el.querySelector('.cg-status').textContent = msg || '';
    }

    function clicar(e) {
        const img = e.currentTarget;
        const rect = img.getBoundingClientRect();
        if (!rect.width || !rect.height || !socketAtual) return;
        const x = Math.round((e.clientX - rect.left) * ((img.naturalWidth || rect.width) / rect.width));
        const y = Math.round((e.clientY - rect.top) * ((img.naturalHeight || rect.height) / rect.height));
        socketAtual.emit('clique_no_captcha', { x, y });
        status('Clique enviado ao robô. Aguarde a imagem atualizar.');
    }

    function receber(dados, socket) {
        if (!dados || typeof dados.imagem !== 'string' || !dados.imagem) return;
        socketAtual = socket;
        clearTimeout(timer);
        timer = setTimeout(encerrar, SEM_QUADRO_MS);   // robô parou de transmitir: captcha acabou
        if (dispensado) return;
        if (!document.body) return;
        montar().querySelector('.cg-img').src = srcDe(dados.imagem);
        if (!aberto) {
            aberto = true;
            el.hidden = false;
            status('');
            document.title = `⚠️ Captcha · ${document.title.replace(/^⚠️ Captcha · /, '')}`;
        }
    }

    function esconder() {
        if (!aberto) return;
        aberto = false;
        if (el) el.hidden = true;
        document.title = document.title.replace(/^⚠️ Captcha · /, '');
    }

    // Captcha terminou (resolvido ou sem quadros): o próximo desafio volta a abrir mesmo se foi fechado
    function encerrar() {
        clearTimeout(timer);
        timer = null;
        dispensado = false;
        esconder();
    }

    function escutar(socket) {
        if (!socket || socket.__captchaGlobal) return socket;
        socket.__captchaGlobal = true;
        socket.on('nova_imagem', d => receber(d, socket));
        socket.on('captcha_resolvido', encerrar);
        socket.on('clique_captcha_recusado', d => status(`Clique não enviado: ${(d && d.erro) || 'recusado'}`));
        return socket;
    }

    let socketsDaTela = 0;
    function envolverIo() {
        const original = window.io;
        if (typeof original !== 'function' || original.__captchaGlobal) return false;
        const envolto = function () {
            const s = original.apply(this, arguments);
            socketsDaTela++;
            return escutar(s);
        };
        Object.keys(original).forEach(k => { envolto[k] = original[k]; });
        envolto.__captchaGlobal = true;
        window.io = envolto;
        return true;
    }

    // Tela sem socket próprio: abre uma conexão só para o captcha
    function conexaoPropria() {
        const sessao = ls('maestro_session');
        if (!sessao || socketsDaTela) return;
        const conectar = () => {
            if (socketsDaTela || typeof window.io !== 'function') return;
            const s = window.io({ auth: { sessionId: sessao }, transports: ['websocket'], upgrade: false });
            s.on('connect', () => s.emit('sou_frontend', { sessionId: sessao, usuario: ls('maestro_user') }));
        };
        if (typeof window.io === 'function') return conectar();
        const tag = document.createElement('script');
        tag.src = '/socket.io/socket.io.js';
        tag.onload = () => { envolverIo(); conectar(); };
        document.head.appendChild(tag);
    }

    envolverIo();
    window.addEventListener('load', () => setTimeout(conexaoPropria, 0));

    window.CaptchaGlobal = { escutar, receber, encerrar, aberto: () => aberto };
})();
