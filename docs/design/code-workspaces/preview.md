# Previewing a transform

Use Preview to try saved changes before committing. The [extension](../../../applications/code-workspace/vscode-extension/src/features/DatasetTransformPreview)
runs Python inside the IDE session. The [preview module](../../../libraries/quarry-python/src/quarry/transforms/preview.py)
loads the working copy's pipeline and executes the selected transform. Results go to the preview panel.
No dataset transaction is opened for the outputs.

## Inputs and outputs

1. [QuarryClient](../../../libraries/quarry-python/src/quarry/transforms/client.py) resolves absolute
   Library paths at `/api/resources/by-path`. A dataset RID can be used directly.
2. `GET /api/catalog/datasets/:rid/sample?rows=…` returns a Parquet sample. The client stores each
   input in a temporary directory and takes its version from `X-Quarry-Sequence`.
3. Declared credentials are revealed under the session user's permissions. Preview rejects a transform
   with a declared `Source`. Sampling is not a sandbox for arbitrary user code.
4. The preview runner collects table results and returns a bounded set of rows and column information.
   It checks that the transform wrote its declared outputs. A `write_file` output requires a build.

## Preview versus build

A sample can omit rare values. A preview can also include saved changes that have never been pushed.
[Build](../../../applications/code-workspace/vscode-extension/src/features/build.ts) uses the committed
revision, waits for [checks](checks.md) and asks Forge to build output resources. Compare the commit,
input sequences and sample size before diagnosing a discrepancy.
