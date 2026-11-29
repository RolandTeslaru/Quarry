from quarry.transforms import Pipeline

from . import datasets

pipeline = Pipeline()
pipeline.discover_transforms(datasets)
