"""Keychain credentials: `KeychainCredential` declares one by RID, and the function gets it as a `RevealedCredential`."""

from __future__ import annotations

import re
from typing import Any

# Mirrors Keychain.Credential.Rid.
CREDENTIAL_RID = re.compile(r"^ri\.keychain\.main\.credential\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class KeychainCredential:
    """
    A Keychain credential the code connects with, by RID: its values, as `credential["api_key"]`.
    The code sees them, so running it takes write on the credential, as revealing it does.
    """

    def __init__(self, rid: str):
        if not isinstance(rid, str) or not CREDENTIAL_RID.match(rid):
            raise ValueError(f"{rid!r} isn't a credential RID (ri.keychain.main.credential.…)")

        self.rid = rid

    def __repr__(self) -> str:
        return f"KeychainCredential({self.rid!r})"


class RevealedCredential:
    """One credential's values, by field: `credential["api_key"]`. Its repr never shows them."""

    def __init__(self, *, rid: str, values: dict[str, Any]):
        self.rid = rid
        self._values = values

    def __getitem__(self, field: str) -> Any:
        return self._values[field]

    def get(self, field: str, default: Any = None) -> Any:
        return self._values.get(field, default)

    def __repr__(self) -> str:
        return f"RevealedCredential({self.rid!r})"
