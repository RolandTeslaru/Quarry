from quarry.transforms import Pipeline

from holocron_pipelines.pipeline import pipeline


def test_the_pipeline_loads():
    assert isinstance(pipeline, Pipeline)
