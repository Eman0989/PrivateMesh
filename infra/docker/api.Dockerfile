FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

RUN groupadd --gid 10001 privatemesh \
    && useradd \
        --uid 10001 \
        --gid 10001 \
        --system \
        --no-create-home \
        --home-dir /nonexistent \
        --shell /usr/sbin/nologin \
        privatemesh \
    && mkdir -p /var/lib/privatemesh \
    && chown privatemesh:privatemesh /var/lib/privatemesh

COPY pyproject.toml ./
COPY apps/api ./apps/api

RUN python -m pip install --no-cache-dir .

USER privatemesh

EXPOSE 8000

CMD ["python", "-m", "uvicorn", "privatemesh_api.main:app", "--app-dir", "apps/api", "--host", "0.0.0.0", "--port", "8000"]
