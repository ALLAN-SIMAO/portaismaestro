# Gerar DAV dentro do Maestro — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** GERAR DAV em `minhas_cotacoes` abre uma janela flutuante com a tela `/dav` do Cotafrete, já logada pelo Maestro, criando a conta do Cotafrete quando falta.

**Architecture:** O portal emite um bilhete HMAC curto; o iframe abre `cotafrete.ventura.inf.br/maestro/entrar?bilhete=...&destino=/dav`; o Cotafrete confere, acha ou cria a conta, transfere para ela os DAVs da API (`maestro:*`), abre a sessão normal e redireciona. O Cotafrete libera iframe só para as origens do Maestro, só em `/dav*` e `/maestro/entrar`.

**Tech Stack:** Cotafrete: Python 3.12+, FastAPI, SQLite, pytest. Portal: Node 16 (produção), Express 5, `node --test`.

**Spec:** `portaismaestro/docs/superpowers/specs/2026-12-01-gerar-dav-no-maestro-design.md`

## Global Constraints

- Dois repositórios: `C:\Users\USER\Desktop\maestro\cotafrete` (tarefas 1–4) e `C:\Users\USER\Desktop\maestro\portaismaestro` (tarefas 5–6). Ambos têm mudanças não commitadas de outro trabalho: trabalhar em branch nova `feat/dav-no-maestro` a partir de `origin/main`, num worktree (`superpowers:using-git-worktrees`); não tocar nas mudanças existentes.
- Commits sem `Co-Authored-By` e sem "Generated with Claude Code" (preferência do usuário).
- Segredo compartilhado: `COTAFRETE_SSO_SEGREDO` (32+ caracteres) no `.env` dos dois lados. Sem ele: portal responde 503 "Gerar DAV no Maestro não configurado"; Cotafrete `/maestro/entrar` responde 503.
- Bilhete: `base64url(JSON payload) + "." + base64url(HMAC-SHA256(segredo, parte1))`, sem padding. Payload `{v: vendedor, e: email, n: nome, exp: epoch segundos, nonce: 32 hex}`. Validade **60 s**. Uso único.
- Origens do Maestro no Cotafrete: `MAESTRO_ORIGENS` (separadas por espaço), padrão `https://maestro.ventura.inf.br`.
- URL do Cotafrete no portal: `COTAFRETE_PUBLICO_URL`, padrão `https://cotafrete.ventura.inf.br`.
- `destino` só aceita caminho que começa com `/dav` (sem `//`, sem esquema); qualquer outro vira `/dav`.
- Portal roda em Node 16 em produção: nada de `fetch` global nem sintaxe acima do Node 16.
- Frases fixas: "Cotafrete fora do alcance. Tente de novo em alguns minutos." · "Sua conta não tem vendedor vinculado." · "Conta ambígua no Cotafrete, peça ao administrador." · "Este acesso expirou. Feche e abra de novo pelo Maestro."

Fixture comum aos dois lados (segredo `segredo-de-teste-com-32-caracteres!`, agora = `1764590400`, payload `{v:"MICHELI", e:"micheli@exemplo.com", n:"MICHELI DA SILVA RIBEIRO", exp:1764590460, nonce:"00112233445566778899aabbccddeeff"}`, nessa ordem de chaves):

```
eyJ2IjoiTUlDSEVMSSIsImUiOiJtaWNoZWxpQGV4ZW1wbG8uY29tIiwibiI6Ik1JQ0hFTEkgREEgU0lMVkEgUklCRUlSTyIsImV4cCI6MTc2NDU5MDQ2MCwibm9uY2UiOiIwMDExMjIzMzQ0NTU2Njc3ODg5OWFhYmJjY2RkZWVmZiJ9.IvlEEs0PVkrnD9J9fozz5ShgtjooxFRBOykJvhu7VdY
```

## Review Focus

- Vendedor abre a janela duas vezes seguidas (dois bilhetes): os dois entram; o mesmo bilhete reaberto (F5 no iframe) mostra "Este acesso expirou..." — teste em Tarefa 2.
- Conta já existe com outra caixa/acento (`micheli`, `Michéli`): entra nela, não cria outra — teste em Tarefa 1.
- Conta existente **sem senha** (convite aberto): o login pelo Maestro define a senha aleatória e entra; o convite deixa de valer — teste em Tarefa 1.
- DAV da API em andamento quando a conta é vinculada: a ponte do gerenciador continua consultando `GET /api/dav/{id}` com sucesso — teste em Tarefa 4.
- Página fora de `/dav*` (ex.: `/`, `/adm`) continua com `X-Frame-Options: DENY` mesmo com `MAESTRO_ORIGENS` definido — teste em Tarefa 3.

---

### Task 1: Banco do Cotafrete — conta pelo Maestro, nonce e vínculo `maestro:*`

**Files:**
- Modify: `cotafrete/core/banco.py` (esquema perto da linha 183; métodos perto de `criar_conta`, linha 911)
- Test: `cotafrete/tests/test_maestro_sso_banco.py` (novo)

**Interfaces:**
- Produces (métodos de `Banco`):
  - `contas_por_nome_solto(nome: str) -> list[dict]` — contas cujo nome, sem acento e `casefold()`, é igual ao de `nome`.
  - `garantir_conta_maestro(nome: str) -> tuple[str, bool]` — devolve `(nome_da_conta, criada)`; levanta `ContaAmbigua` (nova exceção em `core/banco.py`) quando `contas_por_nome_solto` dá 2+; cria quando dá 0; se a conta achada/criada tem `senha_hash` NULL, grava `sessao.hash_senha(secrets.token_urlsafe(32))` e `definida_em` (via `definir_senha`).
  - `usar_nonce(nonce: str, expira_em: int) -> bool` — `True` só na primeira vez; tabela nova `sso_nonce(nonce TEXT PRIMARY KEY, expira_em INTEGER NOT NULL)`; apaga vencidos a cada chamada.
  - `vincular_maestro(conta: str, donos: list[str]) -> int` — grava `conta_maestro(dono TEXT PRIMARY KEY, conta TEXT NOT NULL)` (INSERT OR REPLACE) e faz `UPDATE dav SET usuario = conta WHERE usuario IN (donos)` na mesma transação; devolve quantos DAVs mudaram de dono.
  - `conta_do_dono_maestro(dono: str) -> str | None`.

- [ ] **Step 1: Testes que falham** em `tests/test_maestro_sso_banco.py`, com `Banco(tmp_path / "t.db")`:
  - `test_acha_conta_sem_caixa_e_acento`: `criar_conta("Michéli")`; `contas_por_nome_solto("MICHELI")` tem 1 item com `nome == "Michéli"`.
  - `test_garantir_cria_conta_com_senha`: `garantir_conta_maestro("ARTHUR") == ("ARTHUR", True)`; `conta("ARTHUR")["senha_hash"]` não é None e `definida_em` não é None.
  - `test_garantir_usa_existente`: `criar_conta("arthur")`; resultado `("arthur", False)`; `len(contas()) == 1`.
  - `test_garantir_fecha_convite_aberto`: `criar_conta("renata")` (senha NULL); depois de `garantir_conta_maestro("RENATA")`, `senha_hash` não é None.
  - `test_garantir_nao_troca_senha_existente`: conta com senha definida antes; `senha_hash` igual depois.
  - `test_conta_ambigua`: `criar_conta("Ana")`, `criar_conta("ANA")`; `pytest.raises(ContaAmbigua)`.
  - `test_nonce_uso_unico`: `usar_nonce("n1", agora+60)` True, depois False; `usar_nonce("n2", agora-1)` apaga vencidos e devolve True.
  - `test_vincular_transfere_davs`: `dav_criar("maestro:MICHELI", ...)` e `dav_criar("maestro:m@x.com", ...)` e um de `"outro"`; `vincular_maestro("micheli", ["maestro:MICHELI", "maestro:m@x.com"]) == 2`; `dav(id, "micheli")` acha os dois; o de `"outro"` não muda; `conta_do_dono_maestro("maestro:MICHELI") == "micheli"`.

- [ ] **Step 2: Rodar e ver falhar**
  Run: `.venv\Scripts\python -m pytest tests/test_maestro_sso_banco.py -q`
  Expected: FAIL (`AttributeError`/`ImportError` de `ContaAmbigua`).

- [ ] **Step 3: Implementar** as tabelas no bloco de esquema e os métodos acima. Normalização: `unicodedata.normalize("NFKD", s)` sem `combining`, `.strip().casefold()`.

- [ ] **Step 4: Rodar e ver passar** — mesmo comando, mais `-q tests/test_login.py tests/test_dav_banco.py` sem regressão.

- [ ] **Step 5: Commit** `feat(dav): contas e vínculo maestro:* para login pelo Maestro`

---

### Task 2: Rota `/maestro/entrar` no Cotafrete

**Files:**
- Create: `cotafrete/web/maestro_sso.py`
- Modify: `cotafrete/web/app.py` (`_abrir_sessao`, linha ~1045; ligação dos módulos perto da linha 941; `include_router`)
- Test: `cotafrete/tests/test_maestro_sso.py` (novo)

**Interfaces:**
- Consumes: Tarefa 1 (`garantir_conta_maestro`, `usar_nonce`, `vincular_maestro`, `ContaAmbigua`).
- Produces:
  - `ler_bilhete(bilhete: str, segredo: str, agora: int) -> dict | None` — `None` para assinatura errada (comparar com `hmac.compare_digest`), formato inválido, `exp < agora` ou `exp > agora + 120`, ou `v` vazio.
  - `destino_seguro(destino: str) -> str` — devolve `destino` se casa `^/dav(/[A-Za-z0-9_\-/?=&%.]*)?$`, senão `"/dav"`.
  - `GET /maestro/entrar?bilhete=&destino=` → 303 para o destino com o cookie `cotafrete_usuario`; 503 sem `COTAFRETE_SSO_SEGREDO`; 401 HTML "Este acesso expirou. Feche e abra de novo pelo Maestro." para bilhete inválido/reusado; 409 HTML "Conta ambígua no Cotafrete, peça ao administrador.".
  - `_abrir_sessao(nome: str, https: bool = False, destino: str = "/")` em `app.py` (padrão mantém o comportamento atual); `maestro_sso.abrir_sessao = _abrir_sessao` e `maestro_sso.banco = banco` no mesmo padrão de `dav_ui.COOKIE = COOKIE`.
  - Donos vinculados no login: `["maestro:" + v, "maestro:" + e]` (o `e` só se não vazio) — o mesmo texto que `server.js:2240` manda como `vendedor` à API.

- [ ] **Step 1: Testes que falham** (`TestClient`, fixture parecida com `tests/test_api_dav.py::app_web`, `monkeypatch.setenv("COTAFRETE_SSO_SEGREDO", "segredo-de-teste-com-32-caracteres!")`):
  - `test_ler_bilhete_fixture`: a string da fixture com `agora=1764590400` devolve dict com `v == "MICHELI"`, `e == "micheli@exemplo.com"`.
  - `test_ler_bilhete_recusa`: fixture com último caractere trocado → None; `agora=1764590461` → None; segredo diferente → None.
  - `test_destino_seguro`: `"/dav"`, `"/dav/12"`, `"/dav?origem=3"` passam; `"//evil.com"`, `"https://x"`, `"/adm"`, `"/dav/../adm"` → `"/dav"`.
  - `test_entrar_cria_conta_e_abre_sessao`: bilhete gerado no teste com `exp = agora_real + 60`; `GET /maestro/entrar?...&destino=/dav`, `follow_redirects=False` → 303, `location == "/dav"`, cookie `cotafrete_usuario` presente; `GET /dav` com o cookie → 200 (não redireciona para `/login`).
  - `test_entrar_bilhete_reusado`: segunda chamada com o mesmo bilhete → 401 e o texto fixo.
  - `test_entrar_transfere_davs_da_api`: DAV com dono `"maestro:MICHELI"` existe antes; depois do login, `banco.dav(id, "MICHELI")` acha.
  - `test_entrar_sem_segredo`: sem a variável → 503.
  - `test_entrar_conta_ambigua`: contas `Ana` e `ANA` → 409.

- [ ] **Step 2: Rodar e ver falhar** — `.venv\Scripts\python -m pytest tests/test_maestro_sso.py -q` → FAIL (módulo não existe).

- [ ] **Step 3: Implementar** `web/maestro_sso.py` (router sem prefixo, `include_in_schema=False`) e as mudanças em `app.py`. `https` do cookie: o mesmo `_pedido_https(request)` que o login usa. Nunca logar o bilhete.

- [ ] **Step 4: Rodar e ver passar** — o arquivo novo mais `tests/test_login.py tests/test_sessao.py tests/test_dav_tela.py`.

- [ ] **Step 5: Commit** `feat(dav): login pelo Maestro com bilhete assinado`

---

### Task 3: Iframe liberado só para o Maestro

**Files:**
- Modify: `cotafrete/web/app.py` (middleware `_cabecalhos_de_seguranca`, linhas ~224–245)
- Test: `cotafrete/tests/test_maestro_sso.py` (acrescentar)

**Interfaces:**
- Produces: `cabecalho_de_iframe(caminho: str, origens: str) -> str | None` em `web/maestro_sso.py` — devolve `"frame-ancestors " + origens` quando `origens` não está vazio e `caminho` é `/dav`, começa com `/dav/` ou é `/maestro/entrar`; senão `None`. Origens vêm de `MAESTRO_ORIGENS` (padrão `https://maestro.ventura.inf.br`).
- No middleware: quando devolve valor, define `Content-Security-Policy` com ele e **não** define `X-Frame-Options`; senão, comportamento atual.

- [ ] **Step 1: Testes que falham:**
  - `test_iframe_liberado_no_dav`: `GET /dav` (logado) → `content-security-policy == "frame-ancestors https://maestro.ventura.inf.br"` e sem `x-frame-options`.
  - `test_iframe_bloqueado_fora_do_dav`: `GET /login` → `x-frame-options == "DENY"` e CSP `frame-ancestors 'none'`.
  - `test_iframe_caminho_parecido`: `cabecalho_de_iframe("/davx", ...)` → None.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — mais a suíte inteira: `.venv\Scripts\python -m pytest -q`.
- [ ] **Step 5: Commit** `feat(dav): tela do DAV pode abrir dentro do Maestro`

---

### Task 4: API do DAV grava na conta vinculada

**Files:**
- Modify: `cotafrete/web/api_dav.py` (linhas 86–87 e 100)
- Test: `cotafrete/tests/test_api_dav.py` (acrescentar)

**Interfaces:**
- Consumes: Tarefa 1 (`conta_do_dono_maestro`).
- Muda: em `receber`, `usuario = banco.conta_do_dono_maestro(PREFIXO + vendedor) or PREFIXO + vendedor`. Na checagem de leitura (linha 87), aceitar o DAV quando `d.get("api_cotacao")` é verdadeiro, sem exigir o prefixo no dono.

- [ ] **Step 1: Testes que falham:**
  - `test_api_grava_na_conta_vinculada`: `vincular_maestro("micheli", ["maestro:MICHELI"])`; `POST /api/dav` com `vendedor=MICHELI` → `banco.dav(id, "micheli")` acha.
  - `test_api_consulta_dav_transferido`: DAV criado pela API, depois `vincular_maestro(...)`; `GET /api/dav/{id}` → 200 com o mesmo `estado`.
  - `test_api_nao_le_dav_da_tela`: DAV criado por `dav_criar("micheli", ...)` sem `api_cotacao` → `GET /api/dav/{id}` → 404.
- [ ] **Step 2: Rodar e ver falhar** — `.venv\Scripts\python -m pytest tests/test_api_dav.py -q`.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** (arquivo inteiro).
- [ ] **Step 5: Commit** `feat(dav): API grava DAV na conta do vendedor vinculada`

---

### Task 5: Portal — bilhete e rota `POST /api/cotafrete/bilhete`

**Files:**
- Create: `portaismaestro/lib/bilhete-cotafrete.js`
- Modify: `portaismaestro/server.js` (rota nova perto das do Cotabot, linha ~2377), `portaismaestro/.env.example`
- Test: `portaismaestro/tests/bilhete-cotafrete.test.js` (novo)

**Interfaces:**
- Produces:
  - `criarBilhete({ vendedor, email, nome }, segredo, agoraSeg = Math.floor(Date.now()/1000), nonce = crypto.randomBytes(16).toString('hex')) -> string` — payload com chaves nessa ordem: `v, e, n, exp (agoraSeg + 60), nonce`.
  - `urlEntrada(base, bilhete, destino = '/dav') -> string` — `${base}/maestro/entrar?bilhete=${encodeURIComponent(b)}&destino=${encodeURIComponent(destino)}`, sem barra dupla.
  - `POST /api/cotafrete/bilhete` com cabeçalho `x-session-id` (mesmo padrão de `fichaCotabot`, sem exigir permissão extra): 401 sessão inválida; 503 sem `COTAFRETE_SSO_SEGREDO`; 400 `{error: "Sua conta não tem vendedor vinculado."}` quando `ficha.vendedor` vazio; 200 `{url}`. Auditoria `acao: 'cotafrete_entrar'` como no Cotabot.

- [ ] **Step 1: Testes que falham** (`node:test`):
  - `criarBilhete fixture`: com o segredo, `agoraSeg = 1764590400` e o nonce da fixture → igual à string da fixture.
  - `urlEntrada`: `urlEntrada('https://cotafrete.ventura.inf.br/', 'a.b')` → `'https://cotafrete.ventura.inf.br/maestro/entrar?bilhete=a.b&destino=%2Fdav'`.
  - `nonces diferentes`: duas chamadas sem nonce dão bilhetes diferentes.
- [ ] **Step 2: Rodar e ver falhar** — `node --test tests/bilhete-cotafrete.test.js`.
- [ ] **Step 3: Implementar** lib e rota; acrescentar `COTAFRETE_SSO_SEGREDO=` e `COTAFRETE_PUBLICO_URL=` ao `.env.example` com comentário.
- [ ] **Step 4: Rodar e ver passar** — o arquivo novo e `npm test`.
- [ ] **Step 5: Commit** `feat(minhas-cotacoes): bilhete de entrada no Cotafrete`

---

### Task 6: Portal — janela flutuante do GERAR DAV

**Files:**
- Modify: `portaismaestro/public/minhas-cotacoes/tela.js` (linha 1165 e tratador de cliques), `portaismaestro/public/minhas-cotacoes/tela.css`, `portaismaestro/public/docs.html` (linha 605)
- Test: `portaismaestro/tests/minhas-cotacoes-navegacao.test.js` (acrescentar; usa o mesmo carregamento por `vm` das outras)
- Test: `portaismaestro/tests/minhas-cotacoes-gerar-dav.test.js:140` — o teste "link GERAR DAV abre o Cotafrete em nova aba" fixa o comportamento antigo; trocar por um que afirma o `<button data-acao="gerar-dav">` e a ausência de `target="_blank"`.

**Interfaces:**
- Consumes: Tarefa 5 (`POST /api/cotafrete/bilhete` → `{url}` ou `{error}`).
- Produces: botão `<button type="button" class="button" data-acao="gerar-dav">GERAR DAV</button>` no lugar do `<a>`; função `abrirJanelaDav()` que pede o bilhete (com `x-session-id` do `localStorage.maestro_session`) e monta `<div class="b-janela-dav" role="dialog" aria-modal="true">` com título "Gerar DAV", botão "Abrir em nova aba" (pede bilhete novo e abre `url` em `_blank`), botão "Fechar" e `<iframe title="Gerar DAV no Cotafrete" src="{url}">`. Erro do servidor → `toast(error)`; falha de rede → `toast("Cotafrete fora do alcance. Tente de novo em alguns minutos.")`. `Esc` fecha. Fechar remove o iframe.
- CSS: janela 92vw × 90vh centralizada sobre fundo escurecido; em telas < 768 px ocupa a tela toda.

- [ ] **Step 1: Teste que falha** `GERAR DAV abre janela com o iframe do bilhete`: simula clique em `[data-acao="gerar-dav"]` com `fetch` falso devolvendo `{url: "https://cotafrete.ventura.inf.br/maestro/entrar?bilhete=x&destino=%2Fdav"}`; afirma que o `fetch` foi para `/api/cotafrete/bilhete` com `x-session-id: sess-123` e que um iframe com esse `src` foi criado; outro caso com `{error: "Sua conta não tem vendedor vinculado."}` afirma o toast.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** e trocar a linha de `docs.html` para: "GERAR DAV abre o Cotafrete numa janela dentro do Maestro, já logado."
- [ ] **Step 4: Rodar e ver passar** — `npm test`.
- [ ] **Step 5: Conferir no navegador** com o portal local e o Cotafrete local: `COTAFRETE_PUBLICO_URL=http://localhost:8001`, `MAESTRO_ORIGENS=http://localhost:8000` (em `localhost` os dois são o mesmo site). Abrir `minhas_cotacoes`, clicar GERAR DAV, ver a tela `/dav` logada dentro da janela, enviar uma planilha de teste até a conferência, fechar e abrir de novo.
- [ ] **Step 6: Commit** `feat(minhas-cotacoes): GERAR DAV abre o Cotafrete numa janela`

---

## Instalação (depois do merge; não é tarefa de código)

1. Gerar um segredo (32+ caracteres) e pôr `COTAFRETE_SSO_SEGREDO` no `.env` do Cotafrete e do portal.
2. Atualizar o Cotafrete primeiro, depois o portal.
3. Testar com uma conta real abrindo o Maestro por `https://maestro.ventura.inf.br`.
