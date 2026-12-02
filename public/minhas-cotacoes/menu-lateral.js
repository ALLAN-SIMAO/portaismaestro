// Menu lateral (setor comercial): reaproveita o nav do tela.js e põe nele Gerar DAV, Atualizar e Limpar filtros.
// Os botões usam data-acao, então o clique cai nas mesmas ações da tela.
(function () {
    const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
    const I = {
        dav: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 12v6M9 15h6"/>',
        atualizar: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
        excel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m8 8 8 8M16 8l-8 8"/>',
        word: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13l1.5 5 2.5-4 2.5 4 1.5-5"/>',
        visao: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
        busca: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
        limpar: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/><path d="m16 3 5 5M21 3l-5 5"/>',
        recolher: '<path d="m15 18-6-6 6-6"/>',
    };
    // só o setor comercial usa o menu lateral; os outros ficam com o topo de sempre
    let setor = '';
    try { setor = localStorage.getItem('maestro_setor') || ''; } catch (e) {}
    if (setor !== 'comercial') return;
    const nav = document.querySelector('#topo .dash-nav');
    if (!nav) return;
    document.body.classList.add('mc-lateral');
    const brand = nav.querySelector('.brand');
    const cab = document.createElement('div');
    cab.className = 'ml-cab';
    brand.replaceWith(cab);
    cab.append(brand);
    cab.insertAdjacentHTML('beforeend', `<button type="button" class="ml-recolher" id="ml-recolher" title="Recolher menu" aria-label="Recolher menu">${svg(I.recolher)}</button>`);

    const links = nav.querySelector('.dash-nav-links');

    // Tela principal (só admin), primeiro item da navegação, igual ao menu das outras telas
    let ehAdmin = false;
    try { ehAdmin = localStorage.getItem('maestro_admin') === 'true'; } catch (e) {}
    if (ehAdmin) links.insertAdjacentHTML('afterbegin', `<a href="index.html?portais=1" title="Tela principal">${svg('<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>')}<span>Tela principal</span></a>`);

    // Estatísticas vira uma lista (as visões da tela de Estatísticas), igual ao menu das outras telas
    const estat = links.querySelector('a[href="dashboard2.html"]');
    if (estat) {
        let adm = false, emails = false;
        try { adm = localStorage.getItem('maestro_admin') === 'true'; emails = adm || localStorage.getItem('maestro_emails') === 'true'; } catch (e) {}
        const V = {
            grade: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
            pessoas: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 3.5 6"/>',
            cotacoes: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
            historico: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
            email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
            grafico: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
            seta: '<path d="m6 9 6 6 6-6"/>',
        };
        const it = (href, ico, texto) => `<a href="${href}" role="menuitem" title="${texto}">${svg(V[ico])}<span>${texto}</span></a>`;
        const grupo = document.createElement('details');
        grupo.className = 'pc-pop pc-nav-planilhas ml-estat';
        grupo.innerHTML = `<summary class="pc-nav-btn-planilhas" aria-label="Estatísticas">${svg(V.grafico)}<span>Estatísticas</span>${svg(V.seta)}</summary>
            <div class="pc-menu pc-menu-planilhas" role="menu">
                ${it('dashboard2.html?view=overview', 'grade', 'Visão geral')}${it('dashboard2.html?view=vendors', 'pessoas', 'Vendedores')}
                ${it('dashboard2.html?view=quotes', 'cotacoes', 'Cotações')}${it('dashboard2.html?view=history', 'historico', 'Histórico')}
                ${emails ? it('emails.html', 'email', 'E-mails') : ''}
            </div>`;
        estat.replaceWith(grupo);
    }
    // Ações logo abaixo do logo: abrir Portais/Estatísticas só empurra a navegação, nunca os botões
    links.insertAdjacentHTML('beforebegin', '<span class="ml-tit">Navegar</span>');
    cab.insertAdjacentHTML('afterend', `<div class="ml-acoes">
        <span class="ml-tit">Ações</span><span class="ml-tit-sep"></span>
        <button type="button" class="ml-btn" data-acao="gerar-dav" title="Abrir o Gerar DAV do Cotafrete numa janela">${svg(I.dav)}<span>Gerar DAV</span></button>
        <button type="button" class="ml-btn" data-acao="atualizar" title="Buscar de novo na planilha">${svg(I.atualizar)}<span>Atualizar</span></button>
        <button type="button" class="ml-btn" data-acao="limpar-filtros" id="ml-limpar" hidden title="Limpar todos os filtros">${svg(I.limpar)}<span>Limpar filtros</span></button>
        <div class="ml-atalhos"><kbd>←</kbd> <kbd>→</kbd> cotação anterior e próxima<br><kbd>Esc</kbd> fechar</div>
    </div>`);

    // perfil: avatar + nome + conexão + Sair num bloco só (o #mc-conexao segue sendo atualizado pela tela)
    const dir = nav.querySelector('.dash-nav-right');
    const conta = dir.querySelector('.admin-account'), pill = dir.querySelector('#mc-conexao'), sair = dir.querySelector('[data-acao="sair"]');
    const nome = conta.querySelector('span:last-child').textContent;
    const perfil = document.createElement('div');
    perfil.className = 'ml-perfil';
    perfil.title = conta.title;
    const txt = document.createElement('div');
    txt.className = 'ml-perfil-txt';
    txt.innerHTML = '<b></b>';
    txt.firstChild.textContent = nome;
    txt.append(pill);
    perfil.append(conta.querySelector('.avatar'), txt, sair);
    dir.replaceChildren(perfil);

    // atalhos de teclado ficam depois da navegação, longe dos botões
    const atalhos = nav.querySelector('.ml-atalhos');
    if (atalhos) links.after(atalhos);

    const estreita = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
    let preferido = false;
    try { preferido = localStorage.getItem('ml_recolhido') === '1'; } catch (e) {}
    const aplicar = () => document.body.classList.toggle('ml-recolhido', preferido || !!(estreita && estreita.matches));
    aplicar();
    if (estreita && estreita.addEventListener) estreita.addEventListener('change', aplicar);
    document.getElementById('ml-recolher').addEventListener('click', () => {
        preferido = !document.body.classList.contains('ml-recolhido');
        try { localStorage.setItem('ml_recolhido', preferido ? '1' : '0'); } catch (e) {}
        aplicar();
    });

    // o menu acompanha a tela: Limpar filtros só aparece com filtro ativo
    function sincronizar() {
        const main = document.getElementById('main');
        document.getElementById('ml-limpar').hidden = !main.querySelector('.pc-filtros [data-acao="limpar-filtros"]');
    }
    new MutationObserver(sincronizar).observe(document.getElementById('main'), { childList: true, subtree: true });
    document.addEventListener('toggle', sincronizar, true);
    sincronizar();
})();
