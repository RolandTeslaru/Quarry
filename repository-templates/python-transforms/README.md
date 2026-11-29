# $$WORKSPACE_NAME$$

Transforms in `src/$$PACKAGE_NAME$$/datasets/`, one or more `@transform` per file.
`pipeline.py` finds them all.

- **Preview** runs a transform as it is in the editor, on a sample of its inputs. It writes nothing.
- **Dependencies:** `uv add <package>` in the terminal, then commit `pyproject.toml` and `uv.lock`.
- **Tests:** `uv run pytest`.
- **Checks:** every commit you push runs `quarry-ci.yml` — its steps, then publishing your transforms so they can be built.
