# The image Python transforms run in (Images.PythonTransforms): Python, uv, git and Quarry's Python package. It runs
# nothing of its own: whoever uses it execs into it — the project's code into /work/code, its environment set up, the
# transform run — dropping from root to `transform` for anything of the project's.
#
#   npm run build:python-transforms
#
# Versions are pinned to releases at least two weeks old.

FROM ghcr.io/astral-sh/uv:0.9.11 AS uv

FROM python:3.12.14-slim-bookworm

# git clones the workspace; ca-certificates lets git and uv verify HTTPS servers (PyPI).
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=uv /uv /uvx /usr/local/bin/

# quarry.transforms and the engines, at its lock's versions.
COPY libraries/quarry-python /opt/quarry/transforms-python
RUN cd /opt/quarry/transforms-python \
    && uv export --frozen --no-dev --extra pandas --no-emit-project --output-file /tmp/requirements.txt \
    && uv pip install --system --no-cache -r /tmp/requirements.txt \
    && uv pip install --system --no-cache --no-deps /opt/quarry/transforms-python \
    && rm /tmp/requirements.txt

# DuckDB's postgres extension, for Holocron's generation jobs (quarry.holocron.generation's EXTENSIONS): installed here,
# for the DuckDB version just installed, so a job downloads nothing.
RUN python -c "import duckdb; duckdb.connect(config={'extension_directory': '/opt/quarry/duckdb-extensions'}).install_extension('postgres')" \
    && chmod -R a+rX /opt/quarry/duckdb-extensions

# What transforms run as (Images.PythonTransforms.USER_ID). /cache is theirs: a new cache volume takes this
# folder's ownership, so uv can fill it. /work holds the checkout, root's.
RUN groupadd --gid 1001 transform \
    && useradd --uid 1001 --gid 1001 --create-home --home-dir /home/transform transform \
    && mkdir /work /cache \
    && chown transform:transform /cache
