---
name: quarry-python-transforms
description: Write and test Python dataset transforms, check pipeline discovery, and verify Forge recipe publication and build outputs.
---

# Python transforms

Use `quarry-code-workspaces` for the shared IDE, editing and Git workflow. The `python-transforms`
template creates a Python project. At creation, `exampleInputRid` adds an example transform and test.
The example copies the input to a dataset named `<input name> (clean)` beside the workspace when built.

Inspect the input schemas with `quarry_dataset_get`. Read `pipeline.py`, an adjacent transform and
its tests. The template discovers transforms in `src/<package>/datasets/`. If the pipeline explicitly
registers functions instead, register the new function there.

A table transform declares its inputs and outputs by absolute path or RID. Paths resolve during publication.

```python
from quarry.transforms import Input, Output, TransformInput, TransformOutput, transform


@transform.using(
    orders=Input("/Sales/Data/Orders"),
    out=Output("/Sales/Analysis/Pending"),
)
def pending(orders: TransformInput, out: TransformOutput):
    rows = orders.polars().filter(status="pending")
    out.write_table(rows)
```

Use one output mode per output. Call `write_table` once for a table. Use `files()` for raw inputs.
Use `uv run pytest` for the template's tests. Keep `pyproject.toml` and `uv.lock` together when
changing dependencies.

## Publish and verify

The template's `quarry-ci.yml` publishes transforms after tests pass. After an authorized push,
check the commit's `published` flag in `quarry_workspace_list_checks`. For a build on main, verify
the same commit in `quarry_workspace_list_transforms`. When a build is requested, target the output
RIDs with `quarry_forge_start_build`, then inspect the resulting dataset sequence and sample rows.
