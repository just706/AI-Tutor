FROM python:3.11-slim
ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY pyproject.toml ./
COPY tutor_agent ./tutor_agent
RUN pip install . \
    && groupadd --system appuser \
    && useradd --system --gid appuser --create-home appuser
USER appuser
EXPOSE 8091
CMD ["uvicorn", "tutor_agent.app:build_app", "--factory", "--host", "0.0.0.0", "--port", "8091"]
