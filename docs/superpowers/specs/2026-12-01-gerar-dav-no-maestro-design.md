# Gerar DAV dentro do Maestro — design

Data: 01/12/2026. Repositórios: `portaismaestro` (portal) e `cotafrete`.

## Intenção

Hoje o botão **GERAR DAV** de `minhas_cotacoes.html` (`public/minhas-cotacoes/tela.js:1165`) abre
`cotafrete.ventura.inf.br/dav` numa aba nova, e o vendedor faz login de novo no Cotafrete.
O vendedor não deve sair do Maestro nem fazer dois logins: ao clicar em GERAR DAV, abre uma
**janela flutuante** com a tela de DAV do Cotafrete, já logado, caindo direto nela.

## Objetivos

- Janela flutuante no Maestro com o Cotafrete de verdade dentro (iframe), na tela `/dav`.
- Tudo o que o vendedor faz no DAV do Cotafrete funciona ali: enviar planilha, conferência,
  "Confirmar e gerar DAV", planilha corrigida, correção pela IA, quadro (Precisa de você / Em
  andamento / Prontos), histórico com filtros, detalhe, PDF, planilha enviada, baixar modelo.
- Login feito pelo Maestro. Conta do Cotafrete que não existe é criada sozinha.
- Os DAVs gerados pela caixa "Gerar DAV com base na planilha" (API) aparecem no histórico do
  vendedor **com as mesmas ações** dos demais (decisão do Allan).
- Visual: o **do próprio Cotafrete** (decisão do Allan).

## Fora do escopo

- Painel do administrador do Cotafrete (`/adm/dav`).
- Outras telas do Cotafrete (cotação de frete, Mercado Eletrônico...) dentro da janela.
- Mudar regras de conferência/geração ou a API `/api/dav`.

## Anti-objetivos

- Vendedor ver ou mexer em DAV de outro vendedor.
- Alguém conseguir entrar no Cotafrete como outro vendedor forjando ou reaproveitando o bilhete.
- Abrir brecha para o Cotafrete ser embutido em sites fora de `maestro.ventura.inf.br`.

## Abordagens consideradas

| | Como | Troca |
|---|---|---|
| **D (escolhida)** | iframe direto em `cotafrete.ventura.inf.br`, login por bilhete assinado emitido pelo Maestro | Pouca mudança; o Cotafrete segue rodando como está. Depende de Maestro e Cotafrete estarem no mesmo domínio (`*.ventura.inf.br`) |
| A | `server.js` repassa `/dav` ao Cotafrete | Mais código no portal; o servidor do portal precisa alcançar a VM |
| B | Reescrever a tela no Maestro | ~1.000 linhas duplicadas para manter |

Por que D funciona: `maestro.ventura.inf.br` e `cotafrete.ventura.inf.br` são o **mesmo site**
para o navegador (domínio `ventura.inf.br`), então o cookie `SameSite=Lax` do Cotafrete vale
dentro do iframe.

## Como funciona

1. **Botão.** GERAR DAV deixa de ser link e abre um modal grande no Maestro com um `<iframe>` e
   botão Fechar.
2. **Bilhete.** A tela pede ao `server.js` um bilhete (`POST /api/cotafrete/bilhete`, com o
   `sessionId` como as outras rotas). O `server.js` monta `{vendedor, email, nome, exp, nonce}`
   (vendedor = campo `vendedor` curto da conta; vazio → recusa com "sua conta não tem vendedor
   vinculado"), validade **60 s**, assinado com HMAC-SHA256 com `COTAFRETE_SSO_SEGREDO`.
3. **Entrada.** O iframe abre
   `https://cotafrete.ventura.inf.br/maestro/entrar?bilhete=...&destino=/dav`. O Cotafrete:
   - confere assinatura, validade e se o `nonce` já foi usado (uso único, guardado no banco);
   - acha a conta pelo nome sem diferenciar maiúsculas/acentos; dois resultados → recusa
     ("conta ambígua, peça ao administrador");
   - não achou → **cria a conta** com o nome curto e uma senha aleatória que ninguém conhece
     (`senha_hash` + `definida_em`), porque conta sem senha não abre sessão
     (`web/app.py`, `_cookie_vale_para`). A pessoa só entra pelo Maestro até o admin definir senha;
   - grava na conta o vínculo com os donos da API: `maestro:<vendedor>` e `maestro:<email>`;
   - emite o cookie normal `cotafrete_usuario` e redireciona para `destino` (só caminhos que
     começam com `/dav`).
4. **Iframe liberado só para o Maestro.** Hoje toda resposta sai com `X-Frame-Options: DENY` e
   `frame-ancestors 'none'` (`web/app.py:231`, `:239`). Passa a ser
   `frame-ancestors https://maestro.ventura.inf.br` (lista em `.env`, `MAESTRO_ORIGENS`) e sem
   `X-Frame-Options`, nas rotas `/dav*` e `/maestro/entrar`. O resto continua `DENY`.
5. **DAVs da API com dono do vendedor.** No login pelo Maestro, os DAVs com dono
   `maestro:<vendedor>`/`maestro:<email>` **passam a ter como dono a conta** (transferência), e a
   API passa a gravar os novos direto na conta vinculada. Assim a tela do vendedor (ver, `_acesso`,
   pdf, planilha, `/agora`, gerar, conferir, corrigida, cadeia de correções) continua com um dono
   só e não precisa mudar. A API identifica os seus DAVs por `api_cotacao`, não pelo prefixo do
   dono. Vale também no acesso direto ao Cotafrete. (Decisão de implementação do Claude.)
6. **Falhas.** Cotafrete fora: o modal mostra "Cotafrete fora do alcance. Tente de novo em alguns
   minutos." Bilhete vencido/usado: o Cotafrete mostra "abra de novo pelo Maestro". Maestro aberto
   por IP (não `maestro.ventura.inf.br`): o navegador pode barrar o cookie; o modal tem sempre um
   link "abrir em nova aba" que pede um bilhete novo.

## Riscos aceitos

- Mexer num DAV da API pela janela enquanto o gerenciador espera por ele (`ponte_dav.py`):
  reenviar planilha corrigida cria outro envio, e a ponte continua esperando o antigo, que termina
  em erro e aparece como "Erro no DAV" na cotação. Não gera DAV em dobro. O estado `incerto`
  continua sem ser refeito sozinho.
- Contas criadas sozinhas com nome curto diferente de um login antigo (ex.: `barbara.b`) viram
  uma conta nova, e o histórico antigo fica na conta antiga.

## Segurança

- `COTAFRETE_SSO_SEGREDO` (32+ caracteres) no `.env` dos dois lados; sem ele, o botão mostra
  erro de configuração e `/maestro/entrar` responde 503.
- Bilhete: curto, uso único, assinado; nunca vai para log.
- `destino` só aceita caminho interno começando com `/dav`.

## Instalação

Cotafrete primeiro (rota nova + cabeçalho de iframe), depois o portal.

## Fica a cargo de quem construir

- Formato exato do bilhete (ex.: base64url de JSON + assinatura) e onde guardar os `nonce`s.
- Onde gravar o vínculo conta ↔ donos `maestro:*` (coluna ou tabela nova).
- Tamanho e responsividade do modal.
- Testes: bilhete (assinatura, validade, reuso, destino), criação de conta, conta ambígua,
  donos `maestro:*` vendo e agindo nos DAVs, outro vendedor sem acesso, cabeçalhos de iframe.
