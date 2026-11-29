"""dados da turma de demonstracao: cartoes impressos pra apresentacao. so dados, sem logica"""
URL_PORTAL = "https://a3-corretor.mario.80-190-78-112.sslip.io/a/"
TURMA = "9º ano B"
# (numero na chamada, nome, codigo do portal)
ALUNOS = [
    (1, "Ana Beatriz Souza", "R4TN8WQ2"),
    (2, "Bruno Carvalho Lima", "H9XK3PLM"),
    (3, "Camila Ferreira Santos", "C6VB7YDZ"),
    (4, "Daniel Oliveira Rocha", "W2JG5FNA"),
    (5, "Eduarda Martins Costa", "M8QS4HTE"),
    (6, "Felipe Almeida Nunes", "P3ZD9KCU"),
    (7, "Gabriela Pereira Dias", "T7LW6RXB"),
    (8, "Henrique Barbosa Melo", "F5NY2MGJ"),
    (9, "Isabela Ramos Teixeira", "B8KR5VWN"),
    (10, "João Pedro Azevedo", "G4HZ7QTC"),
    (11, "Larissa Monteiro Pinto", "N6YD3JXE"),
    (12, "Mateus Correia Lopes", "S9FP2LMA"),
    (13, "Natália Freitas Cunha", "D7WQ4BKH"),
    (14, "Otávio Mendes Vieira", "J3TX8NRC"),
    (15, "Paula Siqueira Brito", "V5MG9EZY"),
]
# cartoes: (numero do cartao, numero do aluno na chamada, versao). None no aluno gera cartao em branco
PROVAS = [
    {"titulo": "Matemática — Prova 1", "n": 20, "k": 5, "versoes": 2, "cartoes": [
        (1001, 1, "A"), (1002, 2, "A"), (1003, 3, "A"), (1004, 4, "A"),
        (1005, 5, "B"), (1006, 6, "B"), (1007, 7, "B"), (1008, 8, "B"),
        (1009, 9, "A"), (1010, 10, "A"), (1011, 11, "B"), (1012, 12, "B")]},
    {"titulo": "Simulado — 40 questões", "n": 40, "k": 4, "versoes": 1, "cartoes": [(2001, 1, "A"), (2002, 2, "A")]},
    {"titulo": "Teste rápido", "n": 10, "k": 5, "versoes": 1, "cartoes": [(2003, 3, "A")]},
    {"titulo": "Simulado — 72 questões", "n": 72, "k": 5, "versoes": 1, "cartoes": [(2004, 4, "A")]},
    {"titulo": "Prova com 8 alternativas", "n": 30, "k": 8, "versoes": 1, "cartoes": [(2005, 5, "A")]},
    {"titulo": "Quiz da apresentação", "n": 10, "k": 5, "versoes": 1, "cartoes": [
        (3001, 1, "A"), (3002, 2, "A"), (3003, 3, "A"), (3004, 4, "A"), (3005, 5, "A"), (3006, 6, "A"),
        (3007, 7, "A"), (3008, 8, "A"), (3009, 9, "A"), (3010, 10, "A"), (3011, 11, "A"), (3012, 12, "A"),
        (3013, 13, "A"), (3014, 14, "A"), (3015, 15, "A")]},
]
