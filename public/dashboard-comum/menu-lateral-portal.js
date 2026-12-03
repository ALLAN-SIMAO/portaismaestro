// Menu lateral do portal para o setor comercial, igual ao de Minhas cotações, nas telas que não usam
// o tela.js (planilhas, portais, Cotabot, Estatísticas, tela principal). Monta navegação, perfil e Sair;
// a tela só inclui este arquivo e o menu-lateral-portal.css. Quem não é do comercial não vê nada
// diferente: o "Voltar" de cada tela só some quando o menu está ligado (body.mlp-on).
// O admin também recebe o menu, com todas as telas (gestão, planilhas, portais, operação e administração);
// nele o topo e o menu interno das telas de gestão somem (body.mlp-admin), porque tudo fica aqui.
// A preferência de recolher é a mesma de Minhas cotações.
(function () {
    if (document.querySelector('.mlp')) return;
    const ls = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    if (!ls('maestro_session') || (ls('maestro_setor') !== 'comercial' && ls('maestro_admin') !== 'true')) return;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const P = {
        cotacoes: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
        casa: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/>',
        tabela: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>',
        base: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
        robo: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4M9 14h.01M15 14h.01"/>',
        busca: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
        grafico: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
        seta: '<path d="m6 9 6 6 6-6"/>',
        sair: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
        recolher: '<path d="m15 18-6-6 6-6"/>',
        dav: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 12v6M9 15h6"/>',
        atualizar: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
        // portais: mesmos desenhos da barra dos portais (cubo, carrinho, indústria, nuvem, martelo, fogo; Vale: montanha)
        p_coupa: '<path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="m3 7 9 5 9-5M12 12v10"/>',
        p_vale: '<path d="m2 20 7-12 4.5 7 2.5-3.5L22 20z"/>',
        p_me: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.2a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6"/>',
        p_findes: '<path d="M3 21V10l6 4v-4l6 4V4h4v17z"/><path d="M2 21h20"/>',
        p_ariba: '<path d="M7 18h10a4.5 4.5 0 0 0 .6-8.96A6 6 0 0 0 6.2 10.1 4 4 0 0 0 7 18z"/>',
        p_comprasgov: '<path d="m13 3 8 8M9.5 6.5l8 8M11.25 4.75l-4.5 4.5M19.25 12.75l-4.5 4.5M10.5 11.5 3 19l2 2 7.5-7.5"/>',
        p_arcelormittal: '<path d="M12 22c4 0 7-2.7 7-6.5 0-4.5-4-6.5-4-11-2.5 1.5-4.5 4-4.5 7-1-1-1.5-2.5-1.5-3.5C7 9.5 5 12 5 15.5 5 19.3 8 22 12 22z"/>',
        grade: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
        pessoas: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a5 5 0 0 1 3.5 6"/>',
        historico: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
        email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
        // telas de administração (mesmas do menu da gestão)
        sync: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
        nfs: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h4"/>',
        monitor: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
        servidor: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
        rodar: '<path d="m6 4 14 8-14 8z"/>',
        conta: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
        escudo: '<path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z"/>',
        config: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    };
    const ic = (n, cls) => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}>${P[n]}</svg>`;

    const admin = ls('maestro_admin') === 'true';
    const vendedor = (ls('maestro_vendedor') || '').trim();
    const usuario = (ls('maestro_user') || '').trim();
    const podePlanilha = admin || ls('maestro_planilha') === 'true';
    const podePortais = admin || ls('maestro_portais') === 'true' || ls('maestro_dashboard') === 'true';
    const podeEstat = admin || ls('maestro_dashboard') === 'true';
    const podeCotabot = admin || ls('maestro_cotabot') === 'true';
    const podeEmails = admin || ls('maestro_emails') === 'true';

    const aqui = (location.pathname.split('/').pop() || '').toLowerCase();
    const atual = f => (aqui === f ? ' aria-current="page"' : '');
    const item = (href, icone, texto, titulo) => `<a class="mlp-item" href="${href}"${atual(href.split('?')[0])} title="${esc(titulo || texto)}">${ic(icone)}<span>${esc(texto)}</span></a>`;

    // Portais: mesma lista reserva do tela.js; depois tenta ler o <select id="seletor-portal"> do index
    const portaisReserva = [['coupa', 'Coupa Enterprise'], ['vale', 'Portal Vale Metais'], ['me', 'Mercado Eletrônico'],
        ['findes', 'Sistema Findes'], ['ariba', 'SAP Ariba'], ['comprasgov', 'ComprasGov'], ['arcelormittal', 'ArcelorMittal']];
    // "Portal Vale Metais" (vale.html) só redireciona para o Coupa Enterprise: no menu fica só o Coupa
    const itensPortais = lista => lista.filter(([v]) => v !== 'vale').map(([v, t]) => item(`${v}.html`, P['p_' + v] ? 'p_' + v : 'robo', t)).join('');

    const planilhas = [['planilha_vale.html', 'base', 'Planilha Vale'], ['planilha_anmyna.html', 'cotacoes', 'Planilha Anmyna']];
    // admin: sincronização da planilha e NFs ficam no mesmo grupo
    if (admin) planilhas.push(['sync.html', 'sync', 'Sincronização'], ['nfs.html', 'nfs', 'Notas fiscais (NFs)']);
    const numaPlanilha = planilhas.some(p => p[0] === aqui);

    // Estatísticas: a lista abre no menu; as visões são as mesmas do menu da própria tela (dashboard2.html?view=)
    const VISOES = [['overview', 'grade', 'Visão geral'], ['vendors', 'pessoas', 'Vendedores'], ['quotes', 'cotacoes', 'Cotações'], ['history', 'historico', 'Histórico']];
    // admin: Auditoria e Usuários também são visões da dashboard2 (vão na seção Controle e admin)
    const VISOES_ADMIN = [['audit', 'escudo', 'Auditoria'], ['users', 'pessoas', 'Usuários e apelidos']];
    const TODAS_VISOES = admin ? VISOES.concat(VISOES_ADMIN) : VISOES;
    const naEstat = aqui === 'dashboard2.html';
    const visaoUrl = () => { const v = new URLSearchParams(location.search).get('view'); return TODAS_VISOES.some(x => x[0] === v) ? v : 'overview'; };
    const itemVisao = ([v, icone, texto]) => `<a class="mlp-item" href="dashboard2.html?view=${v}" data-mlp-view="${v}"${naEstat && visaoUrl() === v ? ' aria-current="page"' : ''} title="${esc(texto)}">${ic(icone)}<span>${esc(texto)}</span></a>`;
    const estatisticas = `<details class="mlp-grupo">
                <summary class="mlp-item" title="Estatísticas">${ic('grafico')}<span>Estatísticas</span>${ic('seta', 'mlp-seta')}</summary>
                <div class="mlp-sub">${VISOES.map(itemVisao).join('')}${podeEmails ? item('emails.html', 'email', 'E-mails') : ''}</div></details>`;

    // Menu do admin: tudo o que antes ficava na tela de portais, na gaveta e no menu interno da gestão
    const grupoPlanilhas = () => `<details class="mlp-grupo"${numaPlanilha ? ' open' : ''}>
                <summary class="mlp-item" title="Planilhas">${ic('tabela')}<span>Planilhas</span>${ic('seta', 'mlp-seta')}</summary>
                <div class="mlp-sub">${planilhas.map(p => item(p[0], p[1], p[2])).join('')}</div></details>`;
    const grupoPortais = () => `<details class="mlp-grupo">
                <summary class="mlp-item" title="Portais">${ic('robo')}<span>Portais</span>${ic('seta', 'mlp-seta')}</summary>
                <div class="mlp-sub portais" id="mlp-portais">${itensPortais(portaisReserva)}</div></details>`;
    const configAberta = aqui === 'dashboard.html' && new URLSearchParams(location.search).get('config') === '1';
    const itemPag = (href, icone, texto, marcado) => `<a class="mlp-item" href="${href}"${marcado ? ' aria-current="page"' : ''} title="${esc(texto)}">${ic(icone)}<span>${esc(texto)}</span></a>`;
    const navAdmin = () => `
        <span class="mlp-tit">Gestão comercial</span><span class="mlp-sep"></span>
        <nav class="mlp-links" aria-label="Gestão comercial">
            ${vendedor ? item('minhas_cotacoes.html', 'cotacoes', 'Minhas cotações') : ''}
            ${VISOES.map(itemVisao).join('')}
            ${item('emails.html', 'email', 'E-mails')}
            ${item('cotabot.html', 'busca', 'Cotabot')}
        </nav>
        <span class="mlp-tit">Planilhas e portais</span><span class="mlp-sep"></span>
        <nav class="mlp-links" aria-label="Planilhas e portais">${grupoPlanilhas()}${grupoPortais()}</nav>
        <span class="mlp-tit">Operação e robôs</span><span class="mlp-sep"></span>
        <nav class="mlp-links" aria-label="Operação e robôs">
            ${item('monitoramento.html', 'monitor', 'Monitoramento')}
            ${item('atividade.html', 'grafico', 'Atividade')}
            ${item('servidor.html', 'servidor', 'Servidor')}
            ${item('sincronizar.html', 'rodar', 'Rodar agora')}
        </nav>
        <span class="mlp-tit">Controle e admin</span><span class="mlp-sep"></span>
        <nav class="mlp-links" aria-label="Controle e administração">
            ${itemPag('dashboard.html', 'conta', 'Contas e acessos', aqui === 'dashboard.html' && !configAberta)}
            ${VISOES_ADMIN.map(itemVisao).join('')}
            ${itemPag('dashboard.html?config=1', 'config', 'Configurações', configAberta)}
        </nav>`;

    const nome = (vendedor || usuario || '').toUpperCase();
    const aside = document.createElement('aside');
    aside.className = 'mlp';
    aside.setAttribute('aria-label', 'Menu');
    aside.innerHTML = `
        <div class="mlp-cab">
            <a class="mlp-brand" href="${admin ? 'dashboard2.html' : (vendedor ? 'minhas_cotacoes.html' : 'index.html?portais=1')}"><span class="mlp-logo"><img src="img/logo-maestro-dashboard.png" alt=""></span><span>MAESTRO</span></a>
            <button type="button" class="mlp-recolher" title="Recolher menu" aria-label="Recolher menu">${ic('recolher')}</button>
        </div>
        <span class="mlp-tit">Ações</span><span class="mlp-sep"></span>
        <div class="mlp-links">
            <button type="button" class="mlp-item" data-mlp="dav" title="Abrir o Gerar DAV do Cotafrete numa janela">${ic('dav')}<span>Gerar DAV</span></button>
            <button type="button" class="mlp-item" data-mlp="atualizar" title="Buscar os dados desta tela de novo">${ic('atualizar')}<span>Atualizar</span></button>
        </div>
        ${admin ? navAdmin() : `<span class="mlp-tit">Navegar</span><span class="mlp-sep"></span>
        <nav class="mlp-links">
            ${vendedor ? item('minhas_cotacoes.html', 'cotacoes', 'Minhas cotações') : ''}
            ${podePlanilha ? `<details class="mlp-grupo"${numaPlanilha ? ' open' : ''}>
                <summary class="mlp-item" title="Planilhas">${ic('tabela')}<span>Planilhas</span>${ic('seta', 'mlp-seta')}</summary>
                <div class="mlp-sub">${planilhas.map(p => item(p[0], p[1], p[2])).join('')}</div></details>` : ''}
            ${podePortais ? `<details class="mlp-grupo">
                <summary class="mlp-item" title="Portais">${ic('robo')}<span>Portais</span>${ic('seta', 'mlp-seta')}</summary>
                <div class="mlp-sub portais" id="mlp-portais">${itensPortais(portaisReserva)}</div></details>` : ''}
            ${podeCotabot ? item('cotabot.html', 'busca', 'Cotabot') : ''}
            ${podeEstat ? estatisticas : (podeEmails ? item('emails.html', 'email', 'E-mails') : '')}
        </nav>`}
        <div class="mlp-rodape">
            <div class="mlp-perfil" title="${nome ? 'Usuário logado' : 'Sem usuário'}">
                <span class="mlp-avatar" aria-hidden="true">${esc(nome.slice(0, 2) || '?')}</span>
                <div class="mlp-perfil-txt"><b>${esc(nome || 'Sem vendedor vinculado')}</b><span class="mlp-con off"><i></i><span>Conectando…</span></span></div>
                <button type="button" class="mlp-sair" title="Sair" aria-label="Sair">${ic('sair')}</button>
            </div>
        </div>`;
    document.body.prepend(aside);
    document.body.classList.add('mlp-on');
    // admin: some o topo e o menu interno das telas de gestão (tudo está neste menu)
    if (admin) document.body.classList.add('mlp-admin', 'mlp-sem-menu-tela');
    // grupo (Planilhas, Portais) da tela aberta já vem expandido
    const abrirGrupoAtual = () => aside.querySelectorAll('.mlp-grupo').forEach(d => { if (d.querySelector('[aria-current="page"]')) d.open = true; });
    abrirGrupoAtual();

    // Ao trocar de tela o menu volta como estava: mesmos grupos abertos e mesma rolagem (só nesta aba)
    const CHAVE_ESTADO = 'mlp_estado';
    const grupoNome = d => (d.querySelector('summary') || {}).title || '';
    try {
        const salvo = JSON.parse(sessionStorage.getItem(CHAVE_ESTADO) || 'null');
        if (salvo) {
            aside.querySelectorAll('.mlp-grupo').forEach(d => { if ((salvo.abertos || []).includes(grupoNome(d))) d.open = true; });
            aside.scrollTop = Number(salvo.rolagem) || 0;
        }
    } catch (e) {}
    const guardarEstado = () => {
        try {
            sessionStorage.setItem(CHAVE_ESTADO, JSON.stringify({
                rolagem: aside.scrollTop,
                abertos: [...aside.querySelectorAll('.mlp-grupo')].filter(d => d.open).map(grupoNome),
            }));
        } catch (e) {}
    };
    aside.addEventListener('click', e => { if (e.target.closest('a[href]')) guardarEstado(); });
    window.addEventListener('pagehide', guardarEstado);

    // Na tela de Estatísticas o menu da própria tela fica escondido (CSS); trocar de visão usa os botões dela,
    // sem recarregar. Se o botão não existir (ainda carregando), o link recarrega com ?view=.
    const marcarVisao = v => aside.querySelectorAll('[data-mlp-view]').forEach(a => {
        if (a.dataset.mlpView === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (naEstat) {
        aside.addEventListener('click', e => {
            const a = e.target.closest('[data-mlp-view]');
            if (!a) return;
            const botao = document.querySelector(`#app .sidebar [data-view="${a.dataset.mlpView}"]`);
            if (!botao) return;
            e.preventDefault();
            botao.click();
            marcarVisao(a.dataset.mlpView);
            try { history.replaceState(null, '', `dashboard2.html?view=${a.dataset.mlpView}`); } catch (err) {}
        });
        // links dentro da tela ("Ver equipe", "Ver todas") também mudam a visão
        document.addEventListener('click', e => {
            const b = e.target.closest && e.target.closest('#app [data-view]');
            if (b && TODAS_VISOES.some(x => x[0] === b.dataset.view)) marcarVisao(b.dataset.view);
        });
        if (!admin) document.body.classList.add('mlp-sem-menu-tela');
    }
    if (aqui === 'emails.html' && !admin) document.body.classList.add('mlp-sem-menu-tela');

    if (podePortais && typeof fetch === 'function') {
        fetch('index.html', { cache: 'no-cache' }).then(r => (r.ok ? r.text() : '')).then(html => {
            const sel = html && new DOMParser().parseFromString(html, 'text/html').getElementById('seletor-portal');
            const lista = sel ? [...sel.options].filter(o => o.value && /^[\w-]+$/.test(o.value)).map(o => [o.value, o.textContent.trim()]) : [];
            const menu = document.getElementById('mlp-portais');
            if (lista.length && menu) { menu.innerHTML = itensPortais(lista); abrirGrupoAtual(); }
        }).catch(() => {});
    }

    // recolher: lembra a escolha (mesma chave de Minhas cotações); tela estreita fica sempre recolhida
    const estreita = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
    let preferido = ls('ml_recolhido') === '1';
    const aplicar = () => document.body.classList.toggle('ml-recolhido', preferido || !!(estreita && estreita.matches));
    aplicar();
    if (estreita && estreita.addEventListener) estreita.addEventListener('change', aplicar);
    aside.querySelector('.mlp-recolher').addEventListener('click', () => {
        preferido = !document.body.classList.contains('ml-recolhido');
        try { localStorage.setItem('ml_recolhido', preferido ? '1' : '0'); } catch (e) {}
        aplicar();
    });

    // ---------- Ações: as mesmas de Minhas cotações ----------
    function aviso(msg) {
        let t = document.querySelector('.mlp-toast');
        if (!t) { t = document.createElement('div'); t.className = 'mlp-toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.append(t); }
        t.textContent = msg;
        t.classList.add('ver');
        clearTimeout(aviso.timer);
        aviso.timer = setTimeout(() => t.classList.remove('ver'), 4000);
    }
    // Atualizar: a planilha recarrega só os dados; as outras telas recarregam a página
    aside.querySelector('[data-mlp="atualizar"]').addEventListener('click', () => {
        if (typeof window.carregarBancoDados === 'function') window.carregarBancoDados();
        else location.reload();
    });
    // Gerar DAV: Cotafrete numa janela, já logado (bilhete de uso único), igual ao tela.js
    let janelaDav = null, gatilhoDav = null;
    async function pedirBilheteDav() {
        try {
            const resp = await fetch('/api/cotafrete/bilhete', { method: 'POST', headers: { 'x-session-id': ls('maestro_session') || '' } });
            const dados = await resp.json().catch(() => ({}));
            if (resp.ok && dados && dados.url) return dados.url;
            aviso((dados && dados.error) || 'Não foi possível abrir o Gerar DAV. Tente de novo.');
        } catch (_) {
            aviso('Maestro sem conexão. Tente de novo.');
        }
        return null;
    }
    // o Cotafrete responde? sem isso o iframe abriria em branco
    async function cotafreteNoAr(url) {
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = setTimeout(() => { if (ctl) ctl.abort(); }, 4000);
        try {
            await fetch(String(url).match(/^https?:\/\/[^\/?#]+/)[0] + '/login', { mode: 'no-cors', cache: 'no-store', signal: ctl ? ctl.signal : undefined });
            return true;
        } catch (_) {
            return false;
        } finally {
            clearTimeout(timer);
        }
    }
    function fecharDav() {
        const el = janelaDav;
        janelaDav = null;
        if (el && el !== true) el.remove();
        if (gatilhoDav && gatilhoDav.focus) gatilhoDav.focus();
        gatilhoDav = null;
    }
    async function abrirDav() {
        if (janelaDav) return;
        janelaDav = true;   // trava cliques repetidos enquanto o bilhete vem
        gatilhoDav = document.activeElement || null;
        const url = await pedirBilheteDav();
        if (!url) { janelaDav = null; return; }
        if (!(await cotafreteNoAr(url))) { aviso('Cotafrete fora do alcance. Tente de novo em alguns minutos.'); janelaDav = null; return; }
        const el = document.createElement('div');
        el.className = 'mlp-dav';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.setAttribute('aria-label', 'Gerar DAV');
        el.innerHTML = `<div class="mlp-dav-caixa"><div class="mlp-dav-barra"><strong>Gerar DAV</strong><span></span>
            <button type="button" data-dav="aba">Abrir em nova aba</button><button type="button" data-dav="fechar">Fechar</button></div>
            <iframe title="Gerar DAV no Cotafrete" src="${esc(url)}"></iframe></div>`;
        el.addEventListener('click', async e => {
            const b = e.target.closest('[data-dav]');
            if (!b) return;
            if (b.dataset.dav === 'fechar') { fecharDav(); return; }
            // a aba abre já no clique, senão o bloqueador de pop-up barra; o bilhete da janela já foi gasto: pede outro
            const w = window.open('about:blank', '_blank');
            if (!w) { aviso('O navegador bloqueou a nova aba.'); return; }
            const nova = await pedirBilheteDav();
            if (!nova) { w.close(); return; }
            w.opener = null;
            w.location.href = nova;
        });
        document.body.append(el);
        janelaDav = el;
        el.querySelector('[data-dav="fechar"]').focus();
    }
    aside.querySelector('[data-mlp="dav"]').addEventListener('click', abrirDav);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && janelaDav && janelaDav !== true) { e.preventDefault(); e.stopImmediatePropagation(); fecharDav(); }
    }, true);

    aside.querySelector('.mlp-sair').addEventListener('click', () => {
        try { localStorage.clear(); } catch (e) {}
        location.href = 'index.html';
    });

    // conexão: usa o socket da própria tela, se houver
    const con = aside.querySelector('.mlp-con');
    const marcar = ok => { con.classList.toggle('off', !ok); con.lastElementChild.textContent = ok ? 'Ao vivo' : 'Reconectando…'; };
    let s = null;
    try { s = typeof socket !== 'undefined' ? socket : null; } catch (e) { s = null; }
    if (s && typeof s.on === 'function') {
        marcar(!!s.connected);
        s.on('connect', () => marcar(true));
        s.on('disconnect', () => marcar(false));
    } else {
        con.style.display = 'none';
    }
})();
