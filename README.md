# A3 - Corretor de Gabarito

Projeto A3 de **Estruturas Matemáticas e Computação Gráfica** (UNIFACS 2026.2).

O professor cadastra a turma e a prova, imprime os cartões-resposta e corrige apontando a câmera do
celular para cada cartão. O programa acha as quatro marcas dos cantos, desfaz a perspectiva, lê o
número do cartão e as bolinhas pintadas, compara com o gabarito e guarda a nota. Questão com duas
alternativas marcadas vale zero e aparece como aviso para o professor, junto com as em branco e as
marcações fracas ou incompletas (um X, meia bolinha pintada).

A parte de visão (`corretor/`) é feita à mão em NumPy: tons de cinza, filtro gaussiano, limiar
adaptativo com imagem integral, componentes conexas por flood fill, homografia em coordenadas
homogêneas, interpolação bilinear e leitura por densidade de tinta. O OpenCV entra só para abrir e
gravar imagem, desenhar a conferência em cima do cartão, gerar as fotos simuladas e, nos testes,
conferir as contas.

## Estrutura

| Pasta | Conteúdo |
|---|---|
| `corretor/` | Núcleo de visão: filtros, limiar, componentes, geometria, leitura do cartão |
| `app/` | API em FastAPI: contas, turmas, provas, cartões, correções, relatórios |
| `web/` | Tela do professor e portal do aluno (React + TypeScript), com a câmera ao vivo |
| `tests/` | Testes do núcleo (comparando com o OpenCV) e da API |
| `ferramentas/` | Scripts de apoio: gerar cartões, fotos simuladas, calibração, figuras dos relatórios |
| `docs/` | Enunciado, rotas da API (`api.md`) e cartões para imprimir |
| `entregas/` | PDFs das entregas parciais e as fontes |

## Rodando com Docker

Precisa só do Docker com o Compose.

```
cp .env.exemplo .env        # e troque as senhas
docker compose up -d --build
```

Abre em http://127.0.0.1:18420. São dois containers: o app (API + página) e o PostgreSQL. Os dados
ficam nos volumes `banco` e `fotos`. A porta muda com `PORTA` no `.env`. Para só deixar criar conta
quem souber um código, preencha `CODIGO_CADASTRO` no `.env`. `GUARDAR_RECUSADAS=1` guarda as 20
últimas fotos que não deram para ler (em `recusadas/`, dentro da pasta das fotos), só para testes.

Para já entrar com uma turma pronta, alunos, provas e algumas correções de exemplo:

```
docker compose exec app python -m app.carga_demo --simuladas
```

A conta criada é a do `DEMO_EMAIL` e `DEMO_SENHA` do `.env`. Os cartões dessa turma são os de
`docs/cartoes-demo.pdf`, é só imprimir em A4 sem ajustar à página.

## Rodando sem Docker

Python 3.14 e Node 24. Sem `DATABASE_URL` o banco é um SQLite em `dados/`.

```
python -m venv .venv
.venv/Scripts/pip install -r requirements-dev.txt     # no Linux: .venv/bin/pip
cd web
npm ci
npm run build
cd ..
.venv/Scripts/python -m uvicorn app.main:app --port 18420
```

Mexendo na tela, `npm run dev` dentro de `web/` sobe o Vite em http://127.0.0.1:5173 e repassa o
`/api` para a porta 18420.

## Corrigindo uma pilha de provas

1. Em **Turmas**, toque em **Corrigir cartões** (ou no item **Corrigir** do menu). Não precisa escolher
   a turma nem a prova: o número impresso em cada cartão diz de qual prova ele é, então dá para
   misturar provas e turmas na mesma pilha.
2. Com **Corrigir em sequência** marcado, a câmera não para a cada cartão: lê, mostra o nome e a nota
   num aviso rápido e espera o próximo cartão entrar no quadro.
3. No fim, **Terminei**. Se todos os cartões eram da mesma prova, abre direto a aba Correções dela;
   se eram de várias, aparece um resumo com cada prova e quantos cartões foram para ela.
4. Na aba **Correções** da prova, **Conferir em sequência** abre uma correção por vez, com o cartão
   anotado ao lado. Se alguma questão foi lida errado, é só tocar nela e corrigir; **Está certa**
   passa para a próxima. O contador mostra quantas já foram conferidas.

Cartão lido de novo substitui a correção anterior, com um aviso mostrando a hora e a nota de antes.
No portal do aluno (QR do cartão) aparecem todas as provas publicadas da turma, com a nota ou com
"Ainda não corrigida".

## Usando no celular

A câmera do navegador só funciona em `https` ou em `localhost`. Para testar com o celular na mesma
rede, o caminho mais simples é publicar o app atrás de um proxy com HTTPS, pôr o endereço em
`URL_PUBLICA` (é o que vai no QR dos cartões) e `COOKIE_SEGURO=1`. Sem isso dá para usar a aba
"Arquivo" da tela de correção e mandar a foto tirada pelo app de câmera.

Na hora da foto: cartão inteiro na tela, as quatro marcas dos cantos aparecendo, sem sombra forte em
cima. A câmera dispara sozinha quando acha o cartão parado e nítido.

O app pode ser instalado na tela inicial do celular e abre mesmo sem internet. Foto tirada sem
conexão fica guardada no aparelho e é enviada sozinha quando a rede volta; o contador no alto da
tela mostra quantas estão esperando. Os painéis, o relatório da turma e o boletim têm o botão
"Imprimir ou salvar em PDF", que usa a impressão do próprio navegador.

## Testes

```
.venv/Scripts/python -m pytest tests -q
```

Os testes do núcleo também passam fotos reais tiradas com celular (`tests/fotos_reais/`): foto
desfocada, canto do cartão manchado, cartão longe e teclado do lado da folha. Cada uma já fez a
leitura falhar uma vez.

Os testes de tela usam o Playwright com o Chrome instalado na máquina:

```
cd web
npm run build
npx playwright test
```

## Ferramentas

- `python -m ferramentas.foto_simulada <cartao> <n> <k> <marcas> <saida.jpg>`: foto simulada de um
  cartão preenchido, para testar sem imprimir.
- `python -m ferramentas.avaliar_fotos <pasta> [--gabarito marcado.csv]`: passa fotos reais pelo
  núcleo e sugere os limiares de leitura e de nitidez.
- `python ferramentas/cartoes.py`: gera de novo o `docs/cartoes-demo.pdf`.
- `python -m ferramentas.figuras`: figuras e tempos usados no relatório da Entrega 2.

## Entregas

- Entrega 1, modelagem matemática: `entregas/Entrega1-Modelagem.pdf`
- Entrega 2, engenharia: `entregas/Entrega 2.pdf`
- Entrega 3, protótipo: este repositório
- Relatório final (junta as entregas e traz os testes com fotos reais e os resultados): `relatorio-final/`
