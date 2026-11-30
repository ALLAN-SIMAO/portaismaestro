// Diálogo "Imprimir arquivos": escolha da impressora num clique (no lugar de prompt() + confirm()).
// Mesmo visual do coupa.html. Uso:
//   escolherImpressora({ texto: 'Todos os relatórios prontos do ME vão para a impressora escolhida.',
//                        aoEscolher: impressora => socket.emit('solicitar_impressao', { portal: 'me', impressora }) });
(function () {
    const IMPRESSORAS = [
        { nome: 'Brother DCP-L5512DN', valor: 'Brother DCP-L5512DN Printer' },
        { nome: 'HP LaserJet P205X', valor: 'HP LaserJet P205X series PCL6 Class Driver' }
    ];

    const CSS = `
    .mi-fundo { position: fixed; inset: 0; z-index: 100000; display: none; align-items: center; justify-content: center;
        background: rgba(8, 30, 32, 0.6); opacity: 0; transition: opacity 0.25s ease; }
    .mi-fundo.aberto { display: flex; }
    .mi-fundo.visivel { opacity: 1; }
    .mi-caixa { width: calc(100% - 32px); max-width: 420px; padding: 28px; border-radius: 18px;
        background: #EEF2F1; color: #0E2A2E; box-shadow: 0 24px 60px rgba(0,0,0,0.3);
        font-family: 'Manrope', 'Inter', system-ui, sans-serif; text-align: left;
        transform: scale(0.95); transition: transform 0.25s ease; }
    .mi-fundo.visivel .mi-caixa { transform: scale(1); }
    .mi-titulo { margin: 0 0 8px 0; font-size: 1.25rem; font-weight: 800; color: #0E2A2E; }
    .mi-texto { margin: 0 0 20px 0; font-size: 0.95rem; line-height: 1.5; color: #5B6B6E; }
    .mi-lista { display: grid; gap: 8px; margin-bottom: 4px; }
    .mi-botao { width: 100%; display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 13px 14px;
        border-radius: 12px; border: 1.5px solid #C6D0CE; background: #EEF2F1; color: #0E2A2E;
        font: inherit; font-size: 0.95rem; font-weight: 700; cursor: pointer; text-align: left;
        transition: background 0.15s, border-color 0.15s; }
    .mi-botao:hover { background: #D0D9D7; border-color: #AEBBB9; }
    .mi-botao:focus-visible { outline: 2px solid #00A69C; outline-offset: 2px; }
    .mi-botao svg { width: 16px; height: 16px; flex-shrink: 0; }
    .mi-cancelar { justify-content: center; margin-top: 2px; border-color: transparent; background: transparent; color: #5B6B6E; }
    .mi-cancelar:hover { background: #D0D9D7; border-color: transparent; }
    @media (prefers-reduced-motion: reduce) { .mi-fundo, .mi-caixa { transition: none; } }
    `;
    const ICONE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 2h12v6H6z"/><path d="M4 9h16a2 2 0 0 1 2 2v6h-4v4H6v-4H2v-6a2 2 0 0 1 2-2zm4 7v3h8v-3z"/></svg>';

    let fundo = null, aoEscolherAtual = null, focoAntes = null;

    function montar() {
        if (fundo) return;
        const estilo = document.createElement('style');
        estilo.textContent = CSS;
        document.head.appendChild(estilo);
        fundo = document.createElement('div');
        fundo.className = 'mi-fundo';
        fundo.innerHTML = `
            <div class="mi-caixa" role="dialog" aria-modal="true" aria-labelledby="mi-titulo" aria-describedby="mi-texto">
                <h3 id="mi-titulo" class="mi-titulo">Imprimir arquivos</h3>
                <p id="mi-texto" class="mi-texto"></p>
                <div class="mi-lista">
                    ${IMPRESSORAS.map(i => `<button type="button" class="mi-botao" data-impressora="${i.valor}">${ICONE} ${i.nome}</button>`).join('')}
                </div>
                <button type="button" class="mi-botao mi-cancelar">Cancelar</button>
            </div>`;
        document.body.appendChild(fundo);
        fundo.addEventListener('click', e => {
            const botao = e.target.closest('.mi-botao');
            if (e.target === fundo || (botao && botao.classList.contains('mi-cancelar'))) { fechar(); return; }
            if (botao) {
                const escolha = botao.dataset.impressora, callback = aoEscolherAtual;
                fechar();
                if (callback) callback(escolha);
            }
        });
        document.addEventListener('keydown', e => {
            if (!fundo.classList.contains('aberto')) return;
            if (e.key === 'Escape') { e.preventDefault(); fechar(); return; }
            if (e.key === 'Tab') {
                const botoes = [...fundo.querySelectorAll('.mi-botao')];
                const primeiro = botoes[0], ultimo = botoes[botoes.length - 1];
                if (!fundo.contains(document.activeElement)) { e.preventDefault(); primeiro.focus(); }
                else if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
                else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
            }
        });
    }

    function fechar() {
        if (!fundo) return;
        fundo.classList.remove('visivel');
        setTimeout(() => fundo.classList.remove('aberto'), 250);
        aoEscolherAtual = null;
        if (focoAntes && document.contains(focoAntes)) focoAntes.focus();
        focoAntes = null;
    }

    window.escolherImpressora = function ({ titulo = 'Imprimir arquivos', texto = 'Os arquivos prontos vão para a impressora escolhida.', aoEscolher }) {
        montar();
        fundo.querySelector('.mi-titulo').textContent = titulo;
        fundo.querySelector('.mi-texto').textContent = texto;
        aoEscolherAtual = aoEscolher;
        focoAntes = document.activeElement;
        fundo.classList.add('aberto');
        requestAnimationFrame(() => {
            fundo.classList.add('visivel');
            fundo.querySelector('.mi-botao').focus();
        });
    };
})();
