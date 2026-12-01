from quarry.transforms import Pipeline

from connector.pipeline import pipeline


def test_the_pipeline_loads():
    assert isinstance(pipeline, Pipeline)
