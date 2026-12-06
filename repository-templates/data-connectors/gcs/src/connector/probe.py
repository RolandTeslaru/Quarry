"""What Data Connection asks a source while a user waits: Test and Explore on its page. Every Google Cloud Storage source is
asked through this code, given the source it's for."""

from typing import Any

from quarry.data_connection import RevealedSource, probe

from connector.gcs import check_connection, list_folder


@probe
def test(source: RevealedSource) -> None:
    check_connection(source)


@probe
def browse(source: RevealedSource, prefix: str) -> dict[str, Any]:
    return list_folder(source, prefix)
