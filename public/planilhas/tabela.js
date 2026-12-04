// Tabela das planilhas (Vale: cotações e pedidos; Anmyna: abas da base), no visual de Minhas cotações.
// A tela diz o que cada aba mostra (colunas, atalhos, ações) e de onde vêm os registros; aqui ficam
// a busca, os atalhos com contagem, o filtro de cada coluna (como no Excel), a ordenação, as colunas
// visíveis, a rolagem que carrega mais e o detalhe que abre embaixo da linha com os campos do JSON.
// A marcação esperada fica em planilha_vale.html e planilha_anmyna.html (ids pv-*).
(function () {
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const vazio = v => v === null || v === undefined || String(v).trim() === '';
    const NENHUM = '\u0000';          // "Selecionar tudo" desmarcado: nenhum valor passa
    const POR_VEZ = 50;               // linhas desenhadas por vez; a rolagem traz mais
    const MAX_OPCOES = 300;           // valores listados no filtro da coluna; a busca do filtro acha o resto
    const DIA = 864e5;

    // ---------- datas ----------
    const hoje0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const diasDe = ts => (ts === null || ts === undefined ? null : Math.round((ts - hoje0()) / DIA));
    const prazoTxt = (d, passado) => d === null ? '' : d < 0 ? `${passado} ${-d} ${-d === 1 ? 'dia' : 'dias'}` : d === 0 ? 'hoje' : d === 1 ? 'amanhã' : `em ${d} dias`;
    const corPrazo = d => d === null ? 'var(--apagado)' : d < 0 ? 'var(--vencida)' : d === 0 ? 'var(--hoje)' : d <= 7 ? 'var(--semana)' : 'var(--adiante)';
    const PERIODOS = [['passou', 'Já passou', d => d < 0], ['hoje', 'Hoje', d => d === 0], ['7', 'Até 7 dias', d => d >= 0 && d <= 7], ['30', 'Até 30 dias', d => d >= 0 && d <= 30]];
    const dataInput = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const dataCurta = iso => iso ? iso.split('-').reverse().slice(0, 2).join('/') : '';

    // ---------- células que as telas usam ----------
    const hue = s => [...String(s)].reduce((a, ch) => a + ch.charCodeAt(0), 0) * 47 % 360;
    const cel = {
        num: (n, sub) => `<span class="c-num">${esc(n || '-')}</span>${sub ? `<span class="c-cod">${esc(sub)}</span>` : ''}`,
        texto: t => `<div class="c-item"><b title="${esc(t)}">${esc(t || '-')}</b></div>`,
        duas: (a, b, quebra) => `<div class="c-2 ${quebra ? 'quebra' : ''}"><b>${esc(vazio(a) ? '-' : a)}</b>${vazio(b) ? '' : `<span>${esc(b)}</span>`}</div>`,
        forte: t => `<span class="c-qtd">${esc(vazio(t) ? '-' : t)}</span>`,
        data: (texto, hora, ts, passado = 'venceu há') => {
            const d = diasDe(ts);
            return `<div class="c-venc" style="--c:${corPrazo(d)}"><b>${esc(vazio(texto) ? '-' : texto)}${hora ? ` <small>${esc(hora)}</small>` : ''}</b>${d !== null ? `<span>${prazoTxt(d, passado)}</span>` : ''}</div>`;
        },
        vend: v => v
            ? `<div class="c-vend" style="--h:${hue(v)}"><i>${esc(v.slice(0, 2))}</i><span>${esc(v)}</span></div>`
            : '<div class="c-vend vazio"><i>?</i><span>Sem vendedor</span></div>',
        status: (txt, cor) => `<span class="c-resp" style="--c:${cor}"><i></i>${esc(txt)}</span>`,
    };

    // copia e mostra "Copiado" no próprio botão
    function copiar(texto, botao) {
        const pronto = () => { if (!botao) return; const t = botao.textContent; botao.textContent = 'Copiado'; setTimeout(() => { botao.textContent = t; }, 1400); };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texto).then(pronto, () => copiarVelho(texto, pronto));
        else copiarVelho(texto, pronto);
    }
    function copiarVelho(texto, pronto) {
        const t = document.createElement('textarea');
        t.value = texto; t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); pronto(); } catch (e) { /* sem área de transferência */ }
        t.remove();
    }

    const ICO_FILTRO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>';
    const ehTexto = k => { const l = k.trim().toLowerCase(); return l === 'item' || l === 'itens' || l.includes('descri') || l === 'produto' || l.includes('observa'); };
    const nomeCampo = k => k.trim().toLowerCase().replace(/^./, x => x.toUpperCase());
    const mesmaChave = (a, b) => String(a).trim().toUpperCase() === String(b).trim().toUpperCase();

    // ---------- edição dentro do detalhe (sem página: os testes usam direto) ----------
    // Campos do registro, mais os extras que ele ainda não tem (ex.: VENDEDOR num pedido sem vendedor).
    function camposEdicao(json, extras = []) {
        const ks = Object.keys(json).filter(k => k !== 'ORIGEM_PLANILHA' && (json[k] === null || typeof json[k] !== 'object'));
        extras.forEach(x => { if (!ks.some(k => mesmaChave(k, x))) ks.push(x); });
        return ks;
    }
    // Só o que mudou. Campo novo deixado vazio não entra.
    function mudancasEdicao(json, lidos) {
        const novos = {};
        Object.keys(lidos).forEach(k => { if (String(json[k] ?? '') !== lidos[k]) novos[k] = lidos[k]; });
        return novos;
    }

    // ---------- filtrar e ordenar (sem página: os testes usam direto) ----------
    // estado: { filtro: atalho, filtros: { coluna: { sel: Set, periodo, de, ate } }, ordem: { col, dir } | null, recentes }
    const textos = new WeakMap();
    const textoBusca = (v, r) => { let t = textos.get(r); if (t === undefined) { t = Object.values(v.json(r)).join(' ').toLowerCase(); textos.set(r, t); } return t; };
    function passaColunas(v, e, r, exceto = -1) {
        for (const k in e.filtros) {
            const i = Number(k), f = e.filtros[k], col = v.colunas[i];
            if (i === exceto) continue;
            if (f.sel && f.sel.size && !f.sel.has(col.val(r))) return false;
            if (f.periodo || f.de || f.ate) {
                const ts = col.ts(r);
                if (ts === null || ts === undefined) return false;
                if (f.periodo && !PERIODOS.find(p => p[0] === f.periodo)[2](diasDe(ts))) return false;
                if (f.de && ts < new Date(f.de + 'T00:00:00').getTime()) return false;
                if (f.ate && ts > new Date(f.ate + 'T23:59:59').getTime()) return false;
            }
        }
        return true;
    }
    function filtrarRegistros(v, e, busca = '') {
        const q = String(busca).trim().toLowerCase();
        const rap = (v.rapidos.find(x => x[0] === (e.filtro || 'todas')) || v.rapidos[0])[3];
        let l = v.registros().filter(r => rap(r) && passaColunas(v, e, r) && (!q || textoBusca(v, r).includes(q)));
        if (e.ordem) {
            const col = v.colunas[e.ordem.col], chave = col.ordem || (col.ts ? col.ts : col.val), dir = e.ordem.dir;
            l = l.map(r => [r, chave(r)]).sort(([, a], [, b]) => {
                const va = vazio(a), vb = vazio(b);
                if (va || vb) return va && vb ? 0 : va ? 1 : -1;   // vazios sempre no fim, nas duas direções
                return (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { numeric: true })) * dir;
            }).map(([r]) => r);
        } else if (v.ordemComPeriodo && Object.values(e.filtros || {}).some(f => f.periodo || f.de || f.ate)) {
            // com filtro de data e sem ordem escolhida, a tela pode pedir uma ordem própria (a Vale: número da cotação)
            l = l.map(r => [r, v.ordemComPeriodo(r)]).sort(([, a], [, b]) => a - b).map(([r]) => r);
        } else if (v.ordemRegistro && e.recentes !== false) l.reverse();
        return l;
    }

    function criar(cfg) {
        const $ = id => document.getElementById(id);
        const el = { abas: $('pv-abas'), rapidos: $('pv-rapidos'), q: $('pv-q'), ativos: $('pv-ativos'), cab: $('pv-cab'), linhas: $('pv-linhas'),
            fc: $('pv-fc'), mais: $('pv-mais'), btnColunas: $('pv-btn-colunas'), menuColunas: $('pv-colunas'), ordem: $('pv-ordem') };
        let visoes = cfg.visoes;
        let atual = visoes.find(v => v.id === cfg.inicial) || visoes[0];
        let carregado = false, colAberta = null, painel = null;
        const estados = {};
        const lsOcultas = v => `pv_ocultas_${cfg.nome}_${v.grupo || v.id}`;
        const est = v => (estados[v.id] ||= {
            filtro: 'todas', filtros: {}, ordem: null, aberta: null, editando: null, limite: POR_VEZ, recentes: true, lista: [],
            ocultas: new Set((() => { try { return JSON.parse(localStorage.getItem(lsOcultas(v)) || '[]'); } catch (e) { return []; } })()),
        });
        const visiveis = v => v.colunas.map((c, i) => [c, i]).filter(([, i]) => !est(v).ocultas.has(i));
        const temFiltro = (e, i) => { const f = e.filtros[i]; return !!f && (f.sel.size > 0 || !!f.periodo || !!f.de || !!f.ate); };
        function filtrar(v) {
            const e = est(v);
            const l = filtrarRegistros(v, e, el.q.value);
            e.lista = l;
            if (cfg.aoFiltrar) cfg.aoFiltrar(v.id, l);
            return l;
        }

        // ---------- desenho ----------
        function abas() {
            el.abas.innerHTML = visoes.length > 1 ? visoes.map(v => `<button type="button" class="pv-aba" role="tab" data-aba="${esc(v.id)}" aria-selected="${v === atual}">${esc(v.nome)} <b>${carregado ? v.registros().length.toLocaleString('pt-BR') : ''}</b></button>`).join('') : '';
            el.abas.hidden = visoes.length <= 1;
        }
        function rapidos() {
            const e = est(atual), regs = carregado ? atual.registros() : [];
            el.rapidos.innerHTML = atual.rapidos.map(([k, t, c, f]) =>
                `<button type="button" class="pv-rap" data-f="${esc(k)}" aria-pressed="${k === e.filtro}" style="--c:${c}"><i></i>${esc(t)} <b>${carregado ? regs.filter(f).length.toLocaleString('pt-BR') : '…'}</b></button>`).join('');
        }
        function cabecalho() {
            const e = est(atual);
            el.cab.innerHTML = visiveis(atual).map(([col, i]) => {
                const seta = e.ordem && e.ordem.col === i ? (e.ordem.dir === 1 ? ' ↑' : ' ↓') : '';
                return `<th class="${col.cls || ''}"${col.larg ? ` style="width:${col.larg}px"` : ''}><button type="button" class="th-f ${temFiltro(e, i) || seta ? 'ativo' : ''}" data-col="${i}" aria-haspopup="dialog" aria-expanded="${colAberta === i}" title="Filtrar e ordenar">${esc(col.nome)}${seta}${ICO_FILTRO}</button></th>`;
            }).join('');
            const chips = Object.keys(e.filtros).filter(k => temFiltro(e, k)).map(k => {
                const f = e.filtros[k], col = atual.colunas[k];
                const partes = [];
                if (f.periodo) partes.push(PERIODOS.find(p => p[0] === f.periodo)[1]);
                if (f.de || f.ate) partes.push(`${f.de ? `de ${dataCurta(f.de)}` : ''}${f.de && f.ate ? ' ' : ''}${f.ate ? `até ${dataCurta(f.ate)}` : ''}`);
                if (f.sel.size) partes.push(f.sel.has(NENHUM) ? 'nenhum' : f.sel.size === 1 ? [...f.sel][0] : `${f.sel.size} valores`);
                const txt = partes.join(', ');
                return `<button type="button" data-tira="${k}" title="Tirar este filtro">${esc(col.nome)}: ${esc(txt.length > 40 ? txt.slice(0, 40) + '…' : txt)} ✕</button>`;
            });
            if (e.ordem) chips.push(`<button type="button" data-tira="ordem" title="Voltar à ordem da planilha">Ordem: ${esc(atual.colunas[e.ordem.col].nome)} ${e.ordem.dir === 1 ? 'crescente' : 'decrescente'} ✕</button>`);
            el.ativos.innerHTML = chips.length ? `${chips.join('')}<button type="button" class="limpar" data-tira="todos">Limpar filtros</button>` : '';
            if (el.ordem) {
                el.ordem.hidden = !atual.ordemRegistro || !!e.ordem;
                el.ordem.textContent = e.recentes ? 'Mais recentes primeiro' : 'Mais antigas primeiro';
            }
        }
        function linha(v, r, i, aberta, cols) {
            return `<tr class="${aberta ? 'aberta' : ''}" data-i="${i}" tabindex="0" aria-expanded="${aberta}">${cols.map(([c]) => `<td class="${c.cls || ''}">${c.cel(r)}</td>`).join('')}</tr>`;
        }
        function detalheEdicao(v, r, i, ncols) {
            const json = v.json(r), ed = v.editavel, campos = camposEdicao(json, ed.extras || []);
            const ehVend = k => ed.vendedor && mesmaChave(k, ed.vendedor) && typeof window.htmlSeletorVendedores === 'function';
            const caixa = k => ehVend(k)
                ? `<div class="pe-campo" data-vend-k="${esc(k)}"><span>${esc(nomeCampo(k))}</span>${window.htmlSeletorVendedores('pe-vend', 'pe-inp', json[k] ?? '')}</div>`
                : `<label class="pe-campo${ehTexto(k) ? ' longo' : ''}"><span>${esc(nomeCampo(k))}</span>${ehTexto(k)
                    ? `<textarea class="pe-inp" data-k="${esc(k)}" rows="4">${esc(json[k] ?? '')}</textarea>`
                    : `<input class="pe-inp" data-k="${esc(k)}" value="${esc(json[k] ?? '')}" autocomplete="off">`}</label>`;
            return `<tr class="pv-det"><td colspan="${ncols}"><div class="pd pd-editando">
                <div class="pd-cab"><span class="pp-rot">Editando ${esc(v.titulo(r))}</span>
                    <div class="pp-acoes"><button type="button" class="prim" data-ed="salvar" data-i="${i}">Salvar</button><button type="button" data-ed="cancelar">Cancelar</button></div></div>
                <div class="pe-grade">${campos.filter(k => !ehTexto(k)).map(caixa).join('')}</div>
                ${campos.filter(ehTexto).map(caixa).join('')}
                <p class="pe-dica">Ctrl+Enter salva, Esc cancela.</p>
            </div></td></tr>`;
        }
        // o que está digitado agora (a tabela redesenha a cada 10 s com dados novos: nada se perde)
        function lerEdicao() {
            const lidos = {};
            el.linhas.querySelectorAll('.pd-editando [data-k]').forEach(c => { lidos[c.dataset.k] = c.value; });
            el.linhas.querySelectorAll('.pd-editando [data-vend-k]').forEach(c => { lidos[c.dataset.vendK] = window.lerVendedores(c.querySelector('.vend-multi')); });
            return lidos;
        }
        function devolverEdicao(lidos, foco) {
            el.linhas.querySelectorAll('.pd-editando [data-k]').forEach(c => { if (c.dataset.k in lidos) c.value = lidos[c.dataset.k]; });
            el.linhas.querySelectorAll('.pd-editando [data-vend-k]').forEach(c => {
                if (c.dataset.vendK in lidos) window.definirVendedores(c.querySelector('.vend-multi'), lidos[c.dataset.vendK]);
            });
            if (foco) { const c = el.linhas.querySelector(`.pd-editando [data-k="${CSS.escape(foco.k)}"]`); if (c) { c.focus(); try { c.setSelectionRange(foco.ini, foco.fim); } catch (er) { /* select */ } } }
        }
        function editar(k) { const e = est(atual); e.aberta = k; e.editando = k; linhas(); const c = el.linhas.querySelector('.pd-editando .pe-inp'); if (c) c.focus(); }
        function pararEdicao() { est(atual).editando = null; linhas(); }
        function salvarEdicao(i) {
            const r = est(atual).lista[i]; if (!r) return pararEdicao();
            const novos = mudancasEdicao(atual.json(r), lerEdicao());
            if (Object.keys(novos).length) atual.editavel.salvar(r, novos);
            pararEdicao();
        }
        function detalhe(v, r, i, ncols) {
            if (v.editavel && est(v).editando !== null && v.chave(r) === est(v).editando) return detalheEdicao(v, r, i, ncols);
            const json = v.json(r), chaves = Object.keys(json);
            const longos = chaves.filter(k => ehTexto(k) && !vazio(json[k])), outros = chaves.filter(k => !ehTexto(k) && k !== 'ORIGEM_PLANILHA');
            const valor = x => vazio(x) ? '<span class="pd-nada">-</span>' : esc(typeof x === 'object' ? JSON.stringify(x) : x).replace(/\n/g, '<br>');
            const acoes = typeof v.acoes === 'function' ? v.acoes(r) : v.acoes;
            return `<tr class="pv-det"><td colspan="${ncols}"><div class="pd">
                <div class="pd-cab"><span class="pp-rot">${esc(v.titulo(r))}</span>
                    <div class="pp-acoes">${acoes.map(([id, rot, perigo]) => `<button type="button" class="${perigo ? 'perigo' : ''}" data-acao="${esc(id)}" data-i="${i}">${esc(rot)}</button>`).join('')}</div></div>
                <div class="pd-corpo">
                    <dl class="pp-lista pd-campos">${outros.map(k => `<div><dt>${esc(nomeCampo(k))}</dt><dd>${valor(json[k])}</dd></div>`).join('')}</dl>
                    ${longos.map(k => `<div><div class="pp-sec">${esc(nomeCampo(k))}</div><div class="pd-desc">${valor(json[k])}</div></div>`).join('')}
                </div>
            </div></td></tr>`;
        }
        function linhas() {
            const v = atual, e = est(v), cols = visiveis(v);
            if (!carregado) { el.linhas.innerHTML = `<tr><td colspan="${cols.length}" class="pv-nada">Carregando…</td></tr>`; el.mais.textContent = ''; return; }
            const l = e.lista;
            if (!l.length) {
                const algum = e.filtro !== 'todas' || Object.keys(e.filtros).length || el.q.value.trim();
                el.linhas.innerHTML = `<tr><td colspan="${cols.length}" class="pv-nada">${v.registros().length ? 'Nenhum registro com esses filtros.' : 'Nenhum registro na planilha.'}${algum ? ' <button type="button" data-tira="tudo">Limpar filtros e busca</button>' : ''}</td></tr>`;
                el.mais.textContent = '';
                return;
            }
            const lidos = e.editando !== null ? lerEdicao() : null;
            const ativo = document.activeElement, foco = ativo && ativo.dataset && ativo.dataset.k && el.linhas.contains(ativo)
                ? { k: ativo.dataset.k, ini: ativo.selectionStart, fim: ativo.selectionEnd } : null;
            let html = '', achou = false;
            l.slice(0, e.limite).forEach((r, i) => {
                const aberta = !achou && e.aberta !== null && v.chave(r) === e.aberta;
                if (aberta) achou = true;
                html += linha(v, r, i, aberta, cols) + (aberta ? detalhe(v, r, i, cols.length) : '');
            });
            el.linhas.innerHTML = html;
            if (lidos) devolverEdicao(lidos, foco);
            const total = v.registros().length;
            el.mais.textContent = `Mostrando ${Math.min(e.limite, l.length).toLocaleString('pt-BR')} de ${l.length.toLocaleString('pt-BR')}${l.length !== total ? ` (${total.toLocaleString('pt-BR')} na planilha)` : ''}.${e.limite < l.length ? ' Role para ver mais.' : ''}`;
        }
        // tudo de novo (dados novos ou filtro mudou); a rolagem volta ao começo só quando o filtro muda
        function aplicar(manterLimite) {
            const e = est(atual);
            if (!manterLimite) e.limite = POR_VEZ;
            if (carregado) filtrar(atual);
            cabecalho(); linhas();
        }

        // ---------- filtro da coluna ----------
        function painelHtml() {
            const v = atual, e = est(v), i = colAberta, col = v.colunas[i], f = e.filtros[i] || { sel: new Set() };
            const termo = (painel.termo || '').toLowerCase();
            const valores = painel.valores.filter(x => !termo || x.toLowerCase().includes(termo));
            const marcado = x => f.sel.size === 0 || f.sel.has(x);
            const ord = e.ordem && e.ordem.col === i ? e.ordem.dir : 0;
            const [cres, decr] = col.ts ? ['Mais antiga primeiro', 'Mais nova primeiro'] : ['Crescente', 'Decrescente'];
            return `<div class="fc-tit"><span>${esc(col.nome)}</span><button type="button" data-fc="limpar">Limpar</button></div>
                <div class="fc-ord"><button type="button" data-ord="1" aria-pressed="${ord === 1}">${cres}</button><button type="button" data-ord="-1" aria-pressed="${ord === -1}">${decr}</button></div>
                ${col.ts ? `<div class="fc-per">${PERIODOS.map(([k, t]) => `<button type="button" data-per="${k}" aria-pressed="${f.periodo === k}">${t}</button>`).join('')}</div>
                    <div class="fc-datas"><label>De<input type="date" data-data="de" value="${esc(f.de || '')}"></label><label>Até<input type="date" data-data="ate" value="${esc(f.ate || '')}"></label></div>` : ''}
                <input type="search" id="pv-fc-busca" placeholder="Procurar valor" value="${esc(painel.termo || '')}" autocomplete="off">
                <div class="fc-lista">${valores.length
                    ? `<label class="todas"><input type="checkbox" data-fc="todas" ${f.sel.size === 0 ? 'checked' : ''}>Selecionar tudo</label>`
                      + valores.slice(0, MAX_OPCOES).map(x => `<label><input type="checkbox" data-v="${esc(x)}" ${marcado(x) ? 'checked' : ''}><span>${esc(x.length > 90 ? x.slice(0, 90) + '…' : x)}</span><small>${painel.conta.get(x).toLocaleString('pt-BR')}</small></label>`).join('')
                      + (valores.length > MAX_OPCOES ? `<div class="fc-vazio">+ ${(valores.length - MAX_OPCOES).toLocaleString('pt-BR')} valores. Digite para achar.</div>` : '')
                    : '<div class="fc-vazio">Nada encontrado.</div>'}</div>`;
        }
        function abrirFiltro(i, botao) {
            const v = atual, e = est(v), col = v.colunas[i];
            colAberta = i;
            const conta = new Map();
            v.registros().forEach(r => { if (passaColunas(v, e, r, i)) { const x = col.val(r); conta.set(x, (conta.get(x) || 0) + 1); } });
            painel = { conta, termo: '', valores: [...conta.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })) };
            el.fc.innerHTML = painelHtml(); el.fc.hidden = false;
            const r = botao.getBoundingClientRect();
            el.fc.style.top = `${Math.min(r.bottom + 8, innerHeight - el.fc.offsetHeight - 8)}px`;
            el.fc.style.left = `${Math.max(8, Math.min(r.left - 8, innerWidth - el.fc.offsetWidth - 8))}px`;
            $('pv-fc-busca').focus();
            cabecalho();
        }
        function fecharFiltro() { if (colAberta === null) return; colAberta = null; painel = null; el.fc.hidden = true; cabecalho(); }
        function redesenharPainel(focoBusca) {
            const b = $('pv-fc-busca'), pos = b ? b.selectionStart : 0;
            el.fc.innerHTML = painelHtml();
            if (focoBusca) { const n = $('pv-fc-busca'); n.focus(); n.setSelectionRange(pos, pos); }
            aplicar();
        }
        const filtroCol = i => (est(atual).filtros[i] ||= { sel: new Set(), periodo: '', de: '', ate: '' });
        function limparVazios() { const e = est(atual); Object.keys(e.filtros).forEach(k => { if (!temFiltro(e, k)) delete e.filtros[k]; }); }

        // ---------- colunas visíveis ----------
        function menuColunas() {
            const e = est(atual);
            el.menuColunas.innerHTML = `<div class="fc-tit"><span>Colunas</span></div><div class="fc-lista">${atual.colunas.map((c, i) =>
                `<label><input type="checkbox" data-col-vis="${i}" ${e.ocultas.has(i) ? '' : 'checked'} ${i === 0 ? 'disabled' : ''}><span>${esc(c.nome)}</span></label>`).join('')}</div>`;
        }

        // ---------- eventos ----------
        el.abas.addEventListener('click', ev => {
            const b = ev.target.closest('[data-aba]'); if (!b) return;
            trocar(b.dataset.aba);
        });
        el.rapidos.addEventListener('click', ev => {
            const b = ev.target.closest('.pv-rap'); if (!b) return;
            est(atual).filtro = b.dataset.f;
            el.rapidos.querySelectorAll('.pv-rap').forEach(x => x.setAttribute('aria-pressed', x === b));
            aplicar();
        });
        let espera = null;
        el.q.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(() => aplicar(), 160); });
        const alternar = tr => {
            const i = Number(tr.dataset.i), r = est(atual).lista[i]; if (!r) return;
            const e = est(atual), k = atual.chave(r);
            e.aberta = e.aberta === k ? null : k;
            if (e.editando !== null && e.aberta !== e.editando) e.editando = null;
            linhas();
        };
        el.linhas.addEventListener('click', ev => {
            const ed = ev.target.closest('[data-ed]');
            if (ed) { if (ed.dataset.ed === 'salvar') salvarEdicao(Number(ed.dataset.i)); else pararEdicao(); return; }
            const acao = ev.target.closest('[data-acao]');
            if (acao) {
                const i = Number(acao.dataset.i), r = est(atual).lista[i];
                if (acao.dataset.acao === 'editar' && atual.editavel && r) return editar(atual.chave(r));
                atual.aoAcao(acao.dataset.acao, r, i, acao); return;
            }
            if (ev.target.closest('[data-tira="tudo"]')) { const e = est(atual); e.filtros = {}; e.filtro = 'todas'; el.q.value = ''; rapidos(); aplicar(); return; }
            if (ev.target.closest('.pv-det')) return;
            const tr = ev.target.closest('tr[data-i]'); if (tr) alternar(tr);
        });
        el.linhas.addEventListener('keydown', ev => {
            if (ev.target.closest && ev.target.closest('.pd-editando')) {
                if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); pararEdicao(); }
                else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); const b = el.linhas.querySelector('.pd-editando [data-ed="salvar"]'); if (b) salvarEdicao(Number(b.dataset.i)); }
                return;
            }
            if (ev.key === 'Enter' && ev.target.matches('tr[data-i]')) alternar(ev.target);
        });
        el.cab.addEventListener('click', ev => {
            const b = ev.target.closest('.th-f'); if (!b) return;
            ev.stopPropagation();
            const i = Number(b.dataset.col);
            colAberta === i ? fecharFiltro() : abrirFiltro(i, b);
        });
        el.fc.addEventListener('input', ev => {
            if (ev.target.id === 'pv-fc-busca') { painel.termo = ev.target.value; const b = ev.target, pos = b.selectionStart; el.fc.innerHTML = painelHtml(); const n = $('pv-fc-busca'); n.focus(); n.setSelectionRange(pos, pos); }
        });
        el.fc.addEventListener('change', ev => {
            const d = ev.target.closest('[data-data]'); if (!d) return;
            filtroCol(colAberta)[d.dataset.data] = d.value; limparVazios(); redesenharPainel();
        });
        el.fc.addEventListener('click', ev => {
            ev.stopPropagation();   // o painel é redesenhado: o alvo sai da página e o "clique fora" fecharia o filtro
            const i = colAberta, e = est(atual);
            const ord = ev.target.closest('[data-ord]');
            if (ord) { const dir = Number(ord.dataset.ord); e.ordem = e.ordem && e.ordem.col === i && e.ordem.dir === dir ? null : { col: i, dir }; return redesenharPainel(); }
            const per = ev.target.closest('[data-per]');
            if (per) { const f = filtroCol(i); f.periodo = f.periodo === per.dataset.per ? '' : per.dataset.per; limparVazios(); return redesenharPainel(); }
            if (ev.target.closest('button[data-fc="limpar"]')) { delete e.filtros[i]; if (e.ordem && e.ordem.col === i) e.ordem = null; painel.termo = ''; return redesenharPainel(); }
            const chk = ev.target.closest('input[type=checkbox]'); if (!chk) return;
            const f = filtroCol(i);
            const todos = painel.valores;
            if (chk.dataset.fc === 'todas') f.sel = chk.checked ? new Set() : new Set([NENHUM]);
            else {
                const sel = f.sel.size === 0 ? new Set(todos) : new Set(f.sel); sel.delete(NENHUM);
                chk.checked ? sel.add(chk.dataset.v) : sel.delete(chk.dataset.v);
                f.sel = todos.every(x => sel.has(x)) ? new Set() : (sel.size ? sel : new Set([NENHUM]));
            }
            limparVazios();
            redesenharPainel(true);
        });
        el.ativos.addEventListener('click', ev => {
            const b = ev.target.closest('[data-tira]'); if (!b) return;
            const e = est(atual), t = b.dataset.tira;
            if (t === 'todos') { e.filtros = {}; e.ordem = null; } else if (t === 'ordem') e.ordem = null; else delete e.filtros[t];
            fecharFiltro(); aplicar();
        });
        if (el.ordem) el.ordem.addEventListener('click', () => { const e = est(atual); e.recentes = !e.recentes; aplicar(); });
        if (el.btnColunas) {
            el.btnColunas.addEventListener('click', ev => {
                ev.stopPropagation();
                if (!el.menuColunas.hidden) { el.menuColunas.hidden = true; return; }
                menuColunas(); el.menuColunas.hidden = false;
                const r = el.btnColunas.getBoundingClientRect();
                el.menuColunas.style.top = `${r.bottom + 8}px`;
                el.menuColunas.style.left = `${Math.max(8, Math.min(r.left - 8, innerWidth - el.menuColunas.offsetWidth - 8))}px`;
            });
            el.menuColunas.addEventListener('click', ev => ev.stopPropagation());
            el.menuColunas.addEventListener('change', ev => {
                const c = ev.target.closest('[data-col-vis]'); if (!c) return;
                const e = est(atual), i = Number(c.dataset.colVis);
                c.checked ? e.ocultas.delete(i) : e.ocultas.add(i);
                try { localStorage.setItem(lsOcultas(atual), JSON.stringify([...e.ocultas])); } catch (er) { /* sem armazenamento */ }
                cabecalho(); linhas();
            });
        }
        document.addEventListener('click', ev => {
            if (colAberta !== null && !ev.target.closest('#pv-fc')) fecharFiltro();
            if (el.menuColunas && !el.menuColunas.hidden && !ev.target.closest('#pv-colunas')) el.menuColunas.hidden = true;
        });
        addEventListener('resize', fecharFiltro);
        addEventListener('keydown', ev => {
            if (ev.key === 'Escape') {
                if (colAberta !== null) return fecharFiltro();
                if (el.menuColunas && !el.menuColunas.hidden) { el.menuColunas.hidden = true; return; }
                if (document.querySelector('[role="dialog"][style*="flex"], [id^="modal"][style*="flex"], #container-forms-modal[style*="flex"]')) return;   // a janela aberta cuida do Esc
                const e = est(atual); if (e.editando !== null) return;
                if (e.aberta !== null) { e.aberta = null; linhas(); }
                return;
            }
            if (ev.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.activeElement.isContentEditable) { ev.preventDefault(); el.q.focus(); }
        });
        // rolagem: perto do fim, desenha mais linhas
        addEventListener('scroll', () => {
            if (colAberta !== null) fecharFiltro();
            const e = est(atual);
            if (!carregado || e.limite >= e.lista.length) return;
            if (innerHeight + scrollY >= document.body.offsetHeight - 300) { e.limite += POR_VEZ; linhas(); }
        }, { passive: true });

        function trocar(id) {
            const v = visoes.find(x => x.id === id); if (!v || v === atual) return;
            fecharFiltro();
            atual = v;
            el.q.placeholder = v.busca;
            if (cfg.aoMudarAba) cfg.aoMudarAba(v.id);
            abas(); rapidos(); aplicar(true);
            scrollTo(0, 0);
        }

        el.q.placeholder = atual.busca;
        if (cfg.aoMudarAba) cfg.aoMudarAba(atual.id);
        abas(); rapidos(); cabecalho(); linhas();

        return {
            // dados novos: mantém filtros, ordem, linha aberta e quantas linhas já estavam desenhadas
            atualizar() { carregado = true; fecharFiltro(); abas(); rapidos(); aplicar(true); },
            carregando() { carregado = false; abas(); rapidos(); linhas(); },
            erro(msg) { el.linhas.innerHTML = `<tr><td colspan="${visiveis(atual).length}" class="pv-nada erro">Erro: ${esc(msg)}</td></tr>`; el.mais.textContent = ''; },
            aba: () => atual.id,
            // a Anmyna tem as abas que a planilha tiver: troca a lista e fica na aba aberta, se ela ainda existir
            trocarVisoes(novas) {
                visoes = novas;
                const antes = atual;
                atual = novas.find(v => v.id === antes.id) || novas[0];
                if (atual.id !== antes.id) { fecharFiltro(); el.q.placeholder = atual.busca; if (cfg.aoMudarAba) cfg.aoMudarAba(atual.id); }
            },
            trocar,
            lista: () => est(atual).lista,
        };
    }

    window.PlanilhaTabela = { criar, cel, copiar, diasDe, esc, filtrarRegistros, passaColunas, camposEdicao, mudancasEdicao };
})();
