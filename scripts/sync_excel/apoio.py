"""Peças do botão "Atualizar Excel" que precisam ser iguais às do cotafrete (cruzar_nf).

Travas: mesmos arquivos e mesmo formato que o serviço de NF usa na pasta
SYNC_NF_DADOS (`sync_nf.trava` e `nf_planilha.trava`, criados com O_EXCL) e a
trava de 1 byte `<arquivo>.json.lock` combinada com o gerenciador. Mudou lá,
mude aqui: senão o botão e o serviço de NF gravam a planilha ao mesmo tempo.

Compatível com Python 3.8 (roda no Server 2012 R2).
"""
from __future__ import annotations

import datetime as dt
import io
import json
import os
import re
import time
import uuid
import xml.etree.ElementTree as ET
import zipfile
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Callable, Dict, Iterator, Optional, Tuple

from openpyxl.utils import get_column_letter, range_boundaries

ARQ_TRAVA_SYNC = "sync_nf.trava"          # cruzar_nf.sincronizar.ARQ_TRAVA
ARQ_TRAVA_PLANILHA = "nf_planilha.trava"  # cruzar_nf.nf_planilha.ARQ_TRAVA
TRAVA_VALIDADE_S = 2 * 60 * 60
TRAVA_JSON_PASSO_S = 0.2
TRAVA_JSON_PRAZO_S = 30.0

NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
ROW_RE = re.compile(r'<row\b[^>]*?\br="(\d+)"[^>]*?(?:/>|>.*?</row>)', re.S)
CELL_RE = re.compile(r'<c\b[^>]*?(?:/>|>.*?</c>)', re.S)
REF_RE = re.compile(r'\br="([A-Z]+)(\d+)"')
ESTILO_RE = re.compile(r'\bs="(\d+)"')


class GravacaoRecusada(RuntimeError):
    """Nada foi gravado na planilha; a mensagem diz por quê."""


class ConflitoGravacao(RuntimeError):
    """O JSON do portal mudou entre a leitura e a gravação."""


class SincronizacaoEmAndamento(RuntimeError):
    """Outra rodada (serviço de NF, Agendador ou outro clique) está com a trava."""


# -- travas -------------------------------------------------------------------------

def _quem_trava(arq: Path) -> str:
    try:
        info = json.loads(arq.read_text(encoding="utf-8"))
        return "%s, desde %s" % (info.get("origem", "?"), info.get("desde", "?"))
    except (OSError, ValueError):
        return "origem desconhecida"


@contextmanager
def trava(pasta: "str | Path", origem: str, arquivo: str = ARQ_TRAVA_SYNC) -> Iterator[None]:
    """Igual a cruzar_nf.sincronizar.trava: arquivo criado com O_EXCL, vence em 2 h."""
    arq = Path(pasta) / arquivo
    for _ in range(2):
        try:
            fd = os.open(str(arq), os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            break
        except FileExistsError:
            try:
                velha = dt.datetime.now().timestamp() - arq.stat().st_mtime > TRAVA_VALIDADE_S
            except FileNotFoundError:
                continue
            if not velha:
                raise SincronizacaoEmAndamento(
                    "Já existe uma sincronização rodando (%s). Tente de novo quando ela terminar." % _quem_trava(arq))
            try:
                arq.unlink()
            except FileNotFoundError:
                pass
    else:
        raise SincronizacaoEmAndamento("Já existe uma sincronização rodando. Tente de novo quando ela terminar.")
    ficha = uuid.uuid4().hex
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump({"origem": origem, "pid": os.getpid(), "ficha": ficha,
                   "desde": dt.datetime.now().strftime("%d/%m/%Y %H:%M")}, f, ensure_ascii=False)
    try:
        yield
    finally:
        try:
            dona = json.loads(arq.read_text(encoding="utf-8")).get("ficha") == ficha
        except (OSError, ValueError):
            dona = False
        if dona:
            try:
                arq.unlink()
            except FileNotFoundError:
                pass


def _travar_byte(fd: int) -> bool:
    try:
        if os.name == "nt":
            import msvcrt
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.lockf(fd, fcntl.LOCK_EX | fcntl.LOCK_NB, 1, 0)
        return True
    except OSError:
        return False


def _soltar_byte(fd: int) -> None:
    try:
        if os.name == "nt":
            import msvcrt
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            fcntl.lockf(fd, fcntl.LOCK_UN, 1, 0)
    except OSError:
        pass


@contextmanager
def trava_json(caminho: str, dormir: Callable[[float], None] = time.sleep) -> Iterator[None]:
    """`<arquivo>.lock`, 1 byte travado: a mesma do planilha_manager do gerenciador."""
    fd = os.open(caminho + ".lock", os.O_RDWR | os.O_CREAT)
    try:
        esperou = 0.0
        while not _travar_byte(fd):
            if esperou >= TRAVA_JSON_PRAZO_S:
                raise ConflitoGravacao("o gerenciador segurou a trava do %s por mais de %.0f s"
                                       % (os.path.basename(caminho), TRAVA_JSON_PRAZO_S))
            dormir(TRAVA_JSON_PASSO_S)
            esperou += TRAVA_JSON_PASSO_S
        try:
            yield
        finally:
            _soltar_byte(fd)
    finally:
        os.close(fd)


def assinatura(caminho: str) -> Tuple[int, int]:
    st = os.stat(caminho)
    return st.st_mtime_ns, st.st_size


# -- planilha aberta? -----------------------------------------------------------------

def quem_abriu(caminho: str) -> Optional[str]:
    """Nome no ~$ do Excel, só se o ~$ for mais novo que a planilha."""
    pasta, nome = os.path.split(caminho)
    for candidato in ("~$" + nome, "~$" + nome[2:]):
        arq = os.path.join(pasta, candidato)
        try:
            if os.path.getmtime(arq) < os.path.getmtime(caminho):
                continue
            with open(arq, "rb") as f:
                dados = f.read(200)
        except OSError:
            continue
        if dados:
            nome_usuario = dados[1:1 + dados[0]].decode("cp1252", "replace").strip()
            if nome_usuario:
                return nome_usuario
    return None


def esta_aberta(caminho: str) -> Optional[str]:
    """Aberta no Excel = não dá para abrir para gravar."""
    try:
        with open(caminho, "r+b"):
            return None
    except PermissionError:
        quem = quem_abriu(caminho)
        return ("A planilha está aberta no Excel" + (" por %s" % quem if quem else "") +
                ". Peça para salvar e fechar e tente de novo.")


# -- xlsx -------------------------------------------------------------------------------

def parte_da_aba(dados: bytes, nome: str) -> str:
    """Caminho, dentro do xlsx, do XML da aba `nome` (ex.: xl/worksheets/sheet2.xml)."""
    with zipfile.ZipFile(io.BytesIO(dados)) as z:
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rid = next((s.get("{%s}id" % NS_REL) for s in wb.iter("{%s}sheet" % NS_MAIN)
                    if (s.get("name") or "").strip().upper() == nome), None)
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        alvo = next((r.get("Target") for r in rels if r.get("Id") == rid), None)
    if not alvo:
        raise GravacaoRecusada("A planilha não tem a aba %s." % nome)
    return alvo.lstrip("/") if alvo.startswith("/") else "xl/" + alvo


def reempacotar(original: bytes, mudancas: Dict[str, bytes]) -> bytes:
    """Mesmo zip, mesma ordem e compressão; só as partes autorizadas mudam."""
    saida = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(original)) as zin, zipfile.ZipFile(saida, "w") as zout:
        for info in zin.infolist():
            zout.writestr(info, mudancas.get(info.filename, zin.read(info.filename)))
    return saida.getvalue()


def _estender(ref: str, ultima: int) -> str:
    partes = []
    for faixa in ref.split():
        a, b, c, d = range_boundaries(faixa)
        if d is not None and d >= 2 and b <= 2 and d < ultima:
            faixa = "%s%s:%s%s" % (get_column_letter(a), b, get_column_letter(c), ultima)
        partes.append(faixa)
    return " ".join(partes)


def intervalos(xml: str, ultima: int) -> str:
    """Filtro/formatação/validação que cobrem a aba inteira passam a cobrir as linhas novas."""
    def tag(m: "re.Match[str]") -> str:
        return re.sub(r'\b(ref|sqref)="([^"]+)"',
                      lambda x: '%s="%s"' % (x.group(1), _estender(x.group(2), ultima)), m.group(0))
    return re.sub(r'<(?:autoFilter|conditionalFormatting|dataValidation)\b[^>]*>', tag, xml)


def remover_links(xml: str, refs: Any) -> str:
    """O texto da célula mudou: o link antigo dela sai."""
    def remover(m: "re.Match[str]") -> str:
        ref = re.search(r'\bref="([^"]+)"', m.group(0))
        return "" if ref and ref.group(1) in refs else m.group(0)
    return re.sub(r'<hyperlink\b[^>]*/>', remover, xml)
