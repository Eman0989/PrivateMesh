FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

COPY pyproject.toml ./
COPY apps/api ./apps/api

RUN python -m pip install --no-cache-dir .

EXPOSE 8000

CMD ["python", "-m", "uvicorn", "privatemesh_api.main:app", "--app-dir", "apps/api", "--host", "0.0.0.0", "--port", "8000"]
