import polars as pl
from quarry.transforms import Input, Output, TransformInput, TransformOutput, transform


@transform.using(
    source=Input($$INPUT_PATH$$),
    out=Output($$OUTPUT_PATH$$),
)
def example(source: TransformInput, out: TransformOutput):
    """Copies the input unchanged. Replace the body with your logic, then Preview."""
    df = source.polars()

    out.write_table(df)
