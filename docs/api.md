# API

Tudo fica em `/api` e fala JSON, menos a foto (`multipart/form-data`), as planilhas, o SVG dos cartões
e as imagens. Erro sempre volta como `{"detail": "mensagem"}`.

Login por cookie (`sessao`, 30 dias). Fora o portal do aluno, `/api/config` e `/api/saude`, todas as
rotas pedem o cookie e respondem 401 sem ele.

Quem pode o quê é decidido pela turma:

| Papel | Ver | Alterar | Apagar turma / compartilhar |
|---|---|---|---|
| dono (criou a turma) | sim | sim | sim |
| professor convidado | sim | sim | não |
| coordenador da escola | sim | não | não |

Sem acesso dá 403, recurso que não existe dá 404.

As questões têm uma ordem original (versão A). Nas versões B, C... a ordem muda no cartão, então
`questao` e `letra` são sempre da prova original e `posicao`/`letra_impressa` são do cartão impresso.
Cada cartão tem um número único (a partir de 10000; de 1 a 9999 é o lote de demonstração), que vai no
código do alto da folha.

## Conta

| Método | Rota | O que faz |
|---|---|---|
| POST | `/api/conta` | cria conta e já entra |
| POST | `/api/entrar` | login |
| POST | `/api/sair` | logout |
| GET | `/api/eu` | quem está logado e as escolas dele |

## Escolas

| Método | Rota | O que faz |
|---|---|---|
| POST | `/api/escolas` | cria escola (quem cria vira coordenador) |
| POST | `/api/escolas/entrar` | entra numa escola pelo código de convite |
| GET | `/api/escolas/{id}/painel` | médias e aprovação por turma (só coordenação) |

## Turmas e alunos

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/turmas` | turmas que o usuário pode ver |
| POST | `/api/turmas` | cria turma |
| GET | `/api/turmas/{id}` | turma com alunos e provas |
| PATCH | `/api/turmas/{id}` | muda nome ou escola |
| DELETE | `/api/turmas/{id}` | apaga a turma inteira |
| POST | `/api/turmas/{id}/professores` | compartilha com outro professor pelo e-mail |
| DELETE | `/api/turmas/{id}/professores/{usuario_id}` | tira o professor |
| POST | `/api/turmas/{id}/alunos` | um aluno, ou a lista inteira vinda de planilha (com prévia) |
| PATCH | `/api/alunos/{id}` | muda nome, número ou matrícula |
| DELETE | `/api/alunos/{id}` | apaga o aluno |

## Provas e cartões

| Método | Rota | O que faz |
|---|---|---|
| POST | `/api/turmas/{id}/provas` | cria prova com gabarito, pesos, conteúdos e versões |
| GET | `/api/provas/{id}` | prova com gabarito |
| PATCH | `/api/provas/{id}` | muda dados ou gabarito; as notas são recalculadas |
| POST | `/api/provas/{id}/publicar` | publica ou esconde no portal do aluno |
| DELETE | `/api/provas/{id}` | apaga a prova |
| GET | `/api/provas/{id}/cartoes` | cartões da prova (um por aluno) |
| POST | `/api/provas/{id}/cartoes/brancos` | cria cartões sem aluno |
| GET | `/api/cartoes/{numero}.svg` | um cartão em SVG |
| GET | `/api/provas/{id}/cartoes/imprimir` | página pronta pra imprimir os cartões |

## Leitura e correções

| Método | Rota | O que faz |
|---|---|---|
| POST | `/api/ler` | recebe a foto, acha o cartão pelo número, corrige e guarda |
| GET | `/api/provas/{id}/correcoes` | correções da prova |
| GET | `/api/correcoes/{id}` | uma correção, questão por questão |
| PATCH | `/api/correcoes/{id}` | corrige à mão, marca como conferida, escolhe o aluno de cartão em branco |
| DELETE | `/api/correcoes/{id}` | apaga a correção |
| GET | `/api/correcoes/{id}/cartao.jpg` | cartão desenhado com certas, erradas e avisos |
| GET | `/api/correcoes/{id}/foto.jpg` | foto original |

`POST /api/ler` responde a correção com `avisos` (marcação dupla, em branco, marcação fraca ou
incompleta, foto tremida) e, se o cartão já tinha sido lido, `substituiu: true` com a nota anterior em
`anterior`. Quando não dá para ler, volta 422 com o motivo (marcas não achadas, código ilegível,
cartão de prova apagada...).

## Relatórios

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/provas/{id}/relatorio` | painel da prova: médias, distribuição, acerto por questão, conteúdos |
| GET | `/api/turmas/{id}/relatorio` | notas de todos os alunos em todas as provas |
| GET | `/api/alunos/{id}/boletim` | boletim do aluno |
| GET | `/api/provas/{id}/notas.xlsx` | planilha da prova |
| GET | `/api/turmas/{id}/notas.xlsx` | planilha da turma |

## Sem login

| Método | Rota | O que faz |
|---|---|---|
| GET | `/api/portal/{codigo}` | notas do aluno pelo código do QR (só provas publicadas) |
| GET | `/api/portal/{codigo}/correcoes/{id}/cartao.jpg` | cartão corrigido do aluno |
| GET | `/api/config` | limites do app (questões, alternativas, se o cadastro pede código) |
| GET | `/api/saude` | pra saber se o servidor está de pé |

## Diagnóstico

| Método | Rota | O que faz |
|---|---|---|
| POST | `/api/diagnostico` | roda a foto pelo núcleo e devolve as imagens de cada etapa, sem guardar nada |
