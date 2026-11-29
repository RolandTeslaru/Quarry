"""Data Connection's Python API: a `Source` a connector's code declares, and receives revealed."""

from .source import RevealedSource, Source

__all__ = [
    "RevealedSource",
    "Source",
]
