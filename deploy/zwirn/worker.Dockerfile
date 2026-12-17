# Fetches reading and writing tasks from the app next door and has the model
# on the Mac Studio (reached over Tailscale) answer them. Also triggers the tidy-up.
# Build from the repository root: docker build -f deploy/zwirn/worker.Dockerfile -t zwirn-worker .
FROM python:3.13-alpine
COPY worker/e23-treffen-worker.py /opt/worker.py
COPY deploy/zwirn/worker-loop.py /opt/loop.py
USER nobody
CMD ["python3", "-u", "/opt/loop.py"]
