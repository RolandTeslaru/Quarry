"""Listing and copying against a real Azure Blob Storage container (Azurite will do) holding the sample files:
README.txt, and under exports/ the orders as three CSVs, customers as JSON Lines, products as a JSON array, order items
as Parquet.

Skipped unless QUARRY_TEST_AZURE_URL names that container, with its account's key:
http://<account>:<url-encoded key>@<host:port>/<container>.
"""

import os
from urllib.parse import unquote, urlparse

import pytest
from azure.core.exceptions import HttpResponseError

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

from connector.azure_blob import check_connection, copy, list_folder

URL = os.environ.get("QUARRY_TEST_AZURE_URL")

pytestmark = pytest.mark.skipif(URL is None, reason="QUARRY_TEST_AZURE_URL isn't set")

ORDERS = ["orders-2026-09.csv", "orders-2026-10.csv", "orders-2026-11.csv"]

# A well-formed key of no account: base64, as account keys are.
WRONG_KEY = "d3Jvbmcta2V5"


def get_source(key: str | None = None) -> RevealedSource:
    url     = urlparse(URL)
    account = unquote(url.username or "")

    config = {
        "account":   account,
        "container": url.path.strip("/"),
        "endpoint":  f"{url.scheme}://{url.hostname}:{url.port}/{account}",
    }

    return RevealedSource(
        rid="ri.data-connection.main.source.test",
        config=config,
        credential=RevealedCredential(
            rid="ri.keychain.main.credential.test",
            values={"accountKey": key or unquote(url.password or "")},
        ),
    )


class Output:
    """write_file's side of a transform's output: each file's bytes, read whole as the job would upload them."""

    def __init__(self):
        self.files: dict[str, bytes] = {}

    def write_file(self, name, stream, size):
        self.files[name] = stream.read()

        assert len(self.files[name]) == size


def copied(config: dict) -> list[str]:
    out = Output()

    copy(get_source(), config, out)

    return sorted(out.files)


def test_the_connection_proves_the_key_the_account_and_the_container():
    check_connection(get_source())


def test_a_wrong_key_is_refused():
    with pytest.raises(HttpResponseError):
        check_connection(get_source(key=WRONG_KEY))


def test_the_root_lists_its_folders_and_its_files():
    folder = list_folder(get_source(), "")

    assert folder["folders"] == ["exports/"]
    assert [file["key"] for file in folder["files"]] == ["README.txt"]
    assert folder["truncated"] is False


def test_a_folder_lists_one_level_of_it():
    folders = list_folder(get_source(), "exports/")["folders"]

    assert folders == ["exports/customers/", "exports/order_items/", "exports/orders/", "exports/products/"]


def test_a_file_comes_with_its_size_and_date():
    file = list_folder(get_source(), "exports/orders/")["files"][0]

    assert file["key"] == "exports/orders/orders-2026-09.csv"
    assert file["bytes"] > 0
    assert file["lastModified"].endswith("Z")


def test_a_folder_copies_every_blob_under_it_as_it_is():
    out = Output()

    copy(get_source(), {"prefix": "exports/orders/"}, out)

    assert sorted(out.files) == ORDERS
    assert out.files["orders-2026-11.csv"].startswith(b'"id","customer_id","status"')


def test_a_pattern_crosses_folders():
    assert copied({"prefix": "exports/", "pattern": "*.csv"}) == ORDERS


def test_an_exact_name_copies_that_blob_only():
    assert copied({"prefix": "exports/orders/", "pattern": "orders-2026-10.csv"}) == ["orders-2026-10.csv"]


def test_a_file_no_dataset_holds_fails_the_run_naming_it():
    with pytest.raises(ValueError, match="README.txt"):
        copied({"prefix": ""})


def test_nothing_matching_fails_the_run():
    with pytest.raises(ValueError, match="Nothing to copy"):
        copied({"prefix": "exports/", "pattern": "*.xml"})
