"""What every Quarry API shares: Keychain credentials, declared by RID and received revealed."""

from .keychain import KeychainCredential, RevealedCredential

__all__ = [
    "KeychainCredential",
    "RevealedCredential",
]
