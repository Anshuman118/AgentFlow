FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd -m reviewer && mkdir /data && chown reviewer /data
COPY app.py ledger.py providers.py server.py demo.py ./
COPY static static
USER reviewer
ENV CONTAINER_MODE=1 AGENTFLOW_HOME=/data
EXPOSE 8787
CMD ["python","app.py","--no-browser"]
