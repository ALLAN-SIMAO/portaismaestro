"""Aba PEDIDOS ⇄ PEDIDOS.json pelo botão "Atualizar Excel" da planilha_vale.html.

Não copia o sync de pedidos: importa o `cruzar_nf.sync_planilha_portal` que já está
instalado no servidor (pasta do serviço de NF, --cotafrete). Assim só existe uma
cópia da regra, a mesma que o Agendador roda às 12:30, com a mesma foto e as
mesmas travas na pasta SYNC_NF_DADOS.

    python pedidos.py --cotafrete PASTA --planilha X.xlsx --pedidos PEDIDOS.json --dados PASTA [--gravar]

Saída: progresso em stderr; a última linha do stdout é o JSON do resultado.
Compatível com Python 3.8.
"""
from __future__ import annotations

import argparse
import json
import sys
from typing import Any, Dict, List, Optional


def resumo(r: Dict[str, Any], gravar: bool) -> str:
    if r.get("primeira_vez"):
        return "Pedidos — primeira rodada: só registra a foto inicial (nada foi copiado)."
    acoes = r.get("acoes") or []

    def conta(tipo: str, destino: str) -> int:
        return sum(1 for a in acoes if a.get("tipo") == tipo and a.get("destino") == destino)
    if gravar and r.get("adiado"):
        partes = ["NÃO atualizados: %s" % (r.get("aviso") or "a planilha está aberta no Excel")]
    elif gravar:
        partes = ["Excel: +%s pedido(s), %s campo(s)" % (conta("novo", "excel"), conta("campo", "excel")),
                  "portal: +%s pedido(s), %s campo(s)" % (conta("novo", "portal"), conta("campo", "portal"))]
    else:
        partes = ["faltam no Excel: %s pedido(s) e %s campo(s)" % (conta("novo", "excel"), conta("campo", "excel")),
                  "faltam no portal: %s pedido(s) e %s campo(s)" % (conta("novo", "portal"), conta("campo", "portal"))]
    for chave, nome in (("conflitos", "conflito(s) para revisar no painel Sync"), ("ambiguas", "ambígua(s)"),
                        ("pendentes", "pendente(s) (dado incompleto ou inválido)"),
                        ("removidos", "apagado(s) de um lado, não recriado(s)")):
        if r.get(chave):
            partes.append("%s %s" % (len(r[chave]), nome))
    return "Pedidos — " + "; ".join(partes)


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Aba PEDIDOS ⇄ PEDIDOS.json (código do serviço de NF)")
    ap.add_argument("--cotafrete", required=True, help="pasta que contém cruzar_nf/ (serviço de NF)")
    ap.add_argument("--planilha", required=True)
    ap.add_argument("--pedidos", required=True)
    ap.add_argument("--dados", required=True)
    ap.add_argument("--gravar", action="store_true")
    a = ap.parse_args(argv)
    sys.path.insert(0, a.cotafrete)
    try:
        from cruzar_nf import sync_planilha_portal as SP
    except Exception as e:
        print(json.dumps({"sucesso": False, "erro": "Não achei o sync de pedidos em %s (%s)" % (a.cotafrete, e)},
                         ensure_ascii=False))
        return 1
    try:
        r = SP.sincronizar(a.planilha, a.pedidos, a.dados, gravar=a.gravar)
    except Exception as e:
        if a.gravar:
            try:
                SP.registrar_erro(a.dados, e)   # aparece no painel Sync, como a rodada das 12:30
            except Exception:
                pass
        print(json.dumps({"sucesso": False, "erro": str(e)}, ensure_ascii=False))
        return 1
    print(json.dumps({"sucesso": True, "mensagem": resumo(r, a.gravar), "gravou": bool(r.get("gravou")),
                      "adiado": bool(r.get("adiado"))}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
