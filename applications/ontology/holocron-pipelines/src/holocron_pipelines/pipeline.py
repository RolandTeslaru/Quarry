from quarry.transforms import Pipeline

from . import versions

pipeline = Pipeline()
pipeline.discover_transforms(versions)
