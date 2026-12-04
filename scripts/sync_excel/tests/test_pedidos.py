"""pedidos.py chama o sync de pedidos do serviço de NF; aqui um cruzar_nf falso faz o papel dele."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pedidos  # noqa: E402

FALSO = '''
ERROS = []
RESULTADO = {}
def sincronizar(planilha, pedidos, dados, gravar=False):
    if RESULTADO.get("erro"):
        raise OSError(RESULTADO["erro"])
    return dict(RESULTADO, gravar=gravar)
def registrar_erro(pasta, e):
    ERROS.append(str(e))
'''


def cotafrete_falso(tmp_path, resultado, monkeypatch):
    pacote = tmp_path / 'cotafrete' / 'cruzar_nf'
    pacote.mkdir(parents=True)
    (pacote / '__init__.py').write_text('', encoding='utf-8')
    (pacote / 'sync_planilha_portal.py').write_text(FALSO, encoding='utf-8')
    sys.modules.pop('cruzar_nf', None)
    sys.modules.pop('cruzar_nf.sync_planilha_portal', None)
    import importlib
    monkeypatch.syspath_prepend(str(tmp_path / 'cotafrete'))
    SP = importlib.import_module('cruzar_nf.sync_planilha_portal')
    SP.RESULTADO.update(resultado)
    return str(tmp_path / 'cotafrete'), SP


def rodar(capsys, pasta, *extra):
    codigo = pedidos.main(['--cotafrete', pasta, '--planilha', 'p.xlsx', '--pedidos', 'P.json', '--dados', 'd', *extra])
    return codigo, json.loads(capsys.readouterr().out.strip().splitlines()[-1])


def test_previa_conta_os_dois_lados(tmp_path, capsys, monkeypatch):
    pasta, _ = cotafrete_falso(tmp_path, {'acoes': [
        {'tipo': 'novo', 'destino': 'excel'}, {'tipo': 'campo', 'destino': 'excel'},
        {'tipo': 'campo', 'destino': 'portal'}], 'conflitos': [{}]}, monkeypatch)
    codigo, r = rodar(capsys, pasta)
    assert codigo == 0 and r['sucesso']
    assert 'faltam no Excel: 1 pedido(s) e 1 campo(s)' in r['mensagem']
    assert 'faltam no portal: 0 pedido(s) e 1 campo(s)' in r['mensagem'] and '1 conflito' in r['mensagem']


def test_previa_conta_pendentes_e_removidos(tmp_path, capsys, monkeypatch):
    pasta, _ = cotafrete_falso(tmp_path, {'acoes': [], 'pendentes': [{}, {}], 'removidos': [{}]}, monkeypatch)
    _codigo, r = rodar(capsys, pasta)
    assert '2 pendente(s)' in r['mensagem'] and '1 apagado(s)' in r['mensagem']


def test_planilha_aberta_e_erro_ao_gravar(tmp_path, capsys, monkeypatch):
    pasta, SP = cotafrete_falso(tmp_path, {'adiado': True, 'aviso': 'aberta por ANA'}, monkeypatch)
    codigo, r = rodar(capsys, pasta, '--gravar')
    assert r['sucesso'] and r['adiado'] and 'aberta por ANA' in r['mensagem']
    SP.RESULTADO['erro'] = 'rede caiu'
    codigo, r = rodar(capsys, pasta, '--gravar')
    assert codigo == 1 and r['erro'] == 'rede caiu' and SP.ERROS == ['rede caiu']


def test_sem_cotafrete(tmp_path, capsys, monkeypatch):
    monkeypatch.setattr(sys, 'path', [p for p in sys.path if 'pytest-of' not in p])
    sys.modules.pop('cruzar_nf', None)
    sys.modules.pop('cruzar_nf.sync_planilha_portal', None)
    codigo, r = rodar(capsys, str(tmp_path / 'nada'))
    assert codigo == 1 and 'Não achei' in r['erro']
