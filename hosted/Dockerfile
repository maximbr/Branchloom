# Build from the repository root. The optional Render preview leaves www on Pages.
FROM node:24-bookworm-slim AS checks
WORKDIR /srv
COPY .branchloom/ .branchloom/
COPY app/ app/
COPY index.html branchloom.svg ./
COPY hosted/build.mjs hosted/worker.mjs hosted/
RUN node hosted/build.mjs

FROM python:3.12-slim-bookworm
WORKDIR /srv
COPY --from=checks /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 libatomic1 \
    && rm -rf /var/lib/apt/lists/* && useradd --create-home --uid 10001 pilot
COPY hosted/requirements.txt /srv/
RUN pip install --no-cache-dir -r requirements.txt
COPY --from=checks /srv/hosted/dist/*.mjs hosted/dist/
COPY --from=checks /srv/hosted/dist/site/ hosted/dist/site/
COPY --from=checks /srv/.branchloom/ .branchloom/
COPY hosted/verify.mjs hosted/copilot_guide.py hosted/focus.py hosted/pilot.py hosted/preview.py hosted/returns.py hosted/
COPY publish.py ./
USER pilot
ENV HOME=/home/pilot PORT=8080
RUN node --version && python -m copilot download-runtime \
    && python -c "from copilot import CopilotClient, RuntimeConnection; from hosted.pilot import app"
EXPOSE 8080
CMD ["sh", "-c", "exec gunicorn --workers 1 --threads 4 --timeout 120 --bind 0.0.0.0:${PORT} hosted.pilot:app"]
