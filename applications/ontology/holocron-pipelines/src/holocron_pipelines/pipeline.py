from quarry.transforms import Pipeline

from . import object_types

pipeline = Pipeline()
pipeline.discover_transforms(object_types)
