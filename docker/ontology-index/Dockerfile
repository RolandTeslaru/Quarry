FROM ghcr.io/evokoa/pggraph:1.2.1 AS pggraph

FROM paradedb/paradedb:0.28.0-pg17

COPY --from=pggraph /usr/lib/postgresql/17/lib/graph.so /usr/lib/postgresql/17/lib/
COPY --from=pggraph /usr/share/postgresql/17/extension/graph* /usr/share/postgresql/17/extension/
