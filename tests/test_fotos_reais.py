"""fotos tiradas com celular de verdade nos testes de 27/11. cada uma ja deu problema uma vez"""
from pathlib import Path

import cv2
import numpy as np
import pytest

from app import config, servico
from corretor import processar

PASTA = Path(__file__).parent / "fotos_reais"

# arquivo -> (cartao, respostas na ordem impressa: uma letra por questao, ou lista quando tem dupla)
CASOS = {
    "1004-borrada.jpg": (1004, "AEACBEBDBEBDAEAEADBE"),                 # foto meio desfocada
    "2005-canto-manchado.jpg": (2005, "HABCDEFGHABCDEFABCDEFGGFEDCBBA"),  # canto de baixo borrado
    "2005-canto-manchado-longe.jpg": (2005, "HABCDEFGHABCDEFABCDEFGGFEDCBBA"),
    # teclado do lado da folha. na 8 o aluno pintou B e fez um X na D
    "3003-teclado.jpg": (3003, ["A", "B", "D", "B", "D", "A", "D", "BD", "B", "D"]),
}


def _ler(nome):
    img = cv2.imread(str(PASTA / nome))
    return processar(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))


def _lista(esperado):
    return esperado if isinstance(esperado, list) else list(esperado)


@pytest.mark.parametrize("nome", sorted(CASOS))
def test_le_foto_real(nome):
    ident, esperado = CASOS[nome]
    r = _ler(nome)
    assert r.ident == ident
    assert list(r.respostas) == _lista(esperado)


def test_borrada_sem_aviso_falso():
    r = _ler("1004-borrada.jpg")
    minimo = servico.limiar_duvida(r.densidades)
    d = np.asarray(r.densidades)
    assert not ((d >= minimo) & (d <= config.DUVIDA_MAX)).any()
