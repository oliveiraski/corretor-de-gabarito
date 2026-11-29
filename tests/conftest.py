import os
import tempfile

# banco e fotos de teste numa pasta temporaria, tem que ser antes de importar o app
_dir = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(_dir, "teste.db").replace("\\", "/")
os.environ["PASTA_FOTOS"] = os.path.join(_dir, "fotos")
os.environ["PASTA_WEB"] = os.path.join(_dir, "sem-web")
