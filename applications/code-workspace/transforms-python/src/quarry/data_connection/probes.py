"""Probes: `@probe`, a function Data Connection runs while a user waits, given the source revealed as its first
argument. Its return value is the answer; a raised error fails it, with its message.

Probes are a connector type's, not a source's: every source of the type is asked through the same code, so a probe
declares no source of its own."""

from __future__ import annotations

from typing import Any, Callable


class Probe:
    """A function `@probe` marks: called with the revealed source, then the probe's arguments (a table, a limit)."""

    def __init__(self, function: Callable[..., Any]):
        self.function = function
        self.name     = function.__name__

    def __repr__(self) -> str:
        return f"Probe({self.name})"


def probe(function: Callable[..., Any]) -> Probe:
    """`@probe` on a function in the connector's `probe.py`."""
    return Probe(function)
