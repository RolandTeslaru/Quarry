from quarry.transforms import Pipeline

from . import syncs

pipeline = Pipeline()
pipeline.discover_transforms(syncs)
