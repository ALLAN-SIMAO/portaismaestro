# Botão "Sincronizar Excel" (planilha_vale.html)

Cruza a **PLANILHA DE CONTROLE VALE - ESTAGIARIOS (copia 1).xlsx** com o portal,
nas duas abas, e completa o que falta em cada lado. Admin ou quem tem acesso à
planilha (`planilha_access`), a mesma regra que abre a tela.

## Como roda

1. A tela emite `solicitar_atualizar_excel` `{ gravar, requestId }`.
2. `lib/atualizar-excel.js` confere a permissão, deixa uma rodada por vez, registra
   na auditoria e roda dois scripts com o Python do servidor:
   - `scripts/sync_excel/sync_cotacoes.py`: aba COTAÇÃO ⇄ `COTAÇÕES.json`. Código
     deste repositório. Só completa: cotação que falta de um lado entra no outro e
     campo vazio recebe o do outro lado. Divergência nunca é sobrescrita.
     Só `COTAÇÃO` e `ITEM` são colunas obrigatórias na planilha. Campo do JSON
     que a planilha não tem (ex.: `VENDEDOR`) não é escrito no Excel nem
     comparado, e continua como está no JSON. O resumo lista essas colunas.
   - `scripts/sync_excel/pedidos.py`: aba PEDIDOS ⇄ `PEDIDOS.json`. **Não tem
     cópia da regra**: importa o `cruzar_nf/sync_planilha_portal.py` instalado na
     pasta do serviço de NF (o mesmo que roda às 12:30, com a mesma foto).
3. O andamento vai para quem pode usar o botão em `progresso_atualizar_excel` e o resultado em
   `retorno_atualizar_excel`. Se algo foi gravado, as telas recebem `planilha_atualizada`.

Sem `gravar` os scripts só comparam (é o "Conferir o que falta"). A tela só libera
"Sincronizar agora" depois de uma prévia.

## Travas e backups

Os scripts usam as mesmas travas do serviço de NF, na pasta `SYNC_NF_DADOS`
(`sync_nf.trava` e `nf_planilha.trava`), e a trava do gerenciador nos JSON
(`COTAÇÕES.json.lock`). `scripts/sync_excel/apoio.py` repete essas peças do
cotafrete: se o formato das travas mudar lá, mude aqui também.

Planilha aberta no Excel: a parte do Excel fica para depois, o portal é gravado.
Backups das cotações em `SYNC_NF_DADOS\backups_cotacoes` (os 20 últimos).

## Configuração (variáveis do pm2 "Site-Maestro")

| variável | padrão |
|---|---|
| `MAESTRO_PYTHON` | primeiro `python.exe` do PATH (caminho absoluto) |
| `PLANILHA_VALE` | `\\SERVIDOR2\Publico\PLANILHA DE CONTROLE VALE - ESTAGIARIOS (copia 1).xlsx` |
| `MAESTRO_BANCO_DIR` | `\\SERVIDOR2\Publico\ALLAN\database\Banco-de-dados` |
| `SYNC_NF_DADOS` | `\\SERVIDOR2\Publico\ALLAN\database\sync_nf` |
| `COTAFRETE_SYNC_DIR` | `\\SERVIDOR2\Publico\ALLAN\NUVEM\server2012\sync_nf` (a pasta que tem `cruzar_nf\`) |

O Python precisa de `openpyxl` (o do serviço de NF já tem) e os scripts são
compatíveis com Python 3.8.

## Testes

- Node: `node --test tests/atualizar-excel.test.js`
- Python: `python -m pytest scripts/sync_excel/tests -q`
