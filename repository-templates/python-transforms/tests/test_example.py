import polars as pl

from $$PACKAGE_NAME$$.datasets.example import example


class FakeInput:
    def __init__(self, df):
        self.df = df

    def polars(self, lazy=False):
        return self.df.lazy() if lazy else self.df


class FakeOutput:
    def write_table(self, data):
        self.data = data


def test_example_copies_its_input():
    rows = pl.DataFrame({"id": [1, 2, 3]})
    out = FakeOutput()

    example.function(FakeInput(rows), out)

    assert out.data.equals(rows)
