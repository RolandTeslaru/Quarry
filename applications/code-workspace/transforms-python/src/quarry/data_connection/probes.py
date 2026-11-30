"""Probes: `@probe.using(source=Source(...))`, a function Data Connection runs while a user waits, given the source
revealed, as a sync is. Its return value is the answer; a raised error fails it, with its message."""

from __future__ import annotations

from typing import Any, Callable

from .source import Source


class Probe:
    """A function with the sources it asks — what `@probe.using(...)` makes of it. Its other parameters are the
    probe's arguments (a table to preview, a limit)."""

    def __init__(self, function: Callable[..., Any], sources: dict[str, Source]):
        self.function = function
        self.sources  = sources
        self.name     = function.__name__

    def __repr__(self) -> str:
        return f"Probe({self.name})"


class _ProbeDecorators:
    """`probe` — `@probe.using(source=Source(SOURCE_RID))`."""

    def using(self, **sources: Source) -> Callable[[Callable[..., Any]], Probe]:
        for name, parameter in sources.items():
            if not isinstance(parameter, Source):
                raise TypeError(f"'{name}' must be a Source(...), not {type(parameter).__name__}")

        def apply(function: Callable[..., Any]) -> Probe:
            return Probe(function, sources)

        return apply


probe = _ProbeDecorators()
