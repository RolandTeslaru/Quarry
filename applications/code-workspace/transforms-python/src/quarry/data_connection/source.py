"""Sources: `Source` declares one by RID, and the function gets it as a `RevealedSource`, its config and credential."""

from __future__ import annotations

import re
from typing import Any

from quarry.foundations import RevealedCredential

# Mirrors DataConnection.Source.Rid.
SOURCE_RID = re.compile(r"^ri\.data-connection\.main\.source\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class Source:
    """
    A Data Connection source the code connects to, by RID. Running it takes write on the source, not on its
    credential: Data Connection reveals that to the job.
    """

    def __init__(self, rid: str):
        if not isinstance(rid, str) or not SOURCE_RID.match(rid):
            raise ValueError(f"{rid!r} isn't a source RID (ri.data-connection.main.source.…)")

        self.rid = rid

    def __repr__(self) -> str:
        return f"Source({self.rid!r})"


class RevealedSource:
    """A source as its code gets it: its config (`source.config["host"]`) and its credential, None if it takes none."""

    def __init__(self, *, rid: str, config: dict[str, Any], credential: RevealedCredential | None):
        self.rid = rid
        self.config = config
        self.credential = credential

    def __repr__(self) -> str:
        return f"RevealedSource({self.rid!r})"
