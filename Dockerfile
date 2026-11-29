FROM node:24-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web .
RUN npm run build


FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    PASTA_WEB=/srv/web/dist PASTA_FOTOS=/dados/fotos
WORKDIR /srv

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY corretor corretor
COPY app app
COPY --from=web /web/dist web/dist

# a pasta ja nasce com dono certo, o volume herda na primeira vez
RUN useradd -r -u 10001 corretor && mkdir -p /dados/fotos && chown -R corretor /dados
USER corretor

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
