"""Listing and copying against a Google Cloud Storage bucket holding the sample files: README.txt, and under exports/
the orders as three CSVs, customers as JSON Lines, products as a JSON array, order items as Parquet.

The bucket is an emulator's (fake-gcs-server), which has no Google login: the tests reach it with an anonymous client
in place of the service account's (get_bucket), whose own test needs no bucket. Skipped unless QUARRY_TEST_GCS_URL
names the bucket: http://<host:port>/<bucket>.
"""

import json
import os
from urllib.parse import urlparse

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from google.auth.credentials import AnonymousCredentials
from google.cloud import storage

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

import connector.gcs as gcs

URL = os.environ.get("QUARRY_TEST_GCS_URL")

needs_bucket = pytest.mark.skipif(URL is None, reason="QUARRY_TEST_GCS_URL isn't set")

ORDERS = ["orders-2026-09.csv", "orders-2026-10.csv", "orders-2026-11.csv"]


def get_source(key: dict | None = None) -> RevealedSource:
    values = {"serviceAccountKey": json.dumps(key)} if key else {}

    return RevealedSource(
        rid="ri.data-connection.main.source.test",
        config={"bucket": urlparse(URL or "http://emulator/quarry-test-files").path.strip("/")},
        credential=RevealedCredential(rid="ri.keychain.main.credential.test", values=values),
    )


@pytest.fixture
def emulator(monkeypatch):
    """The connector reaching the emulator anonymously, as it has no Google login."""
    url    = urlparse(URL)
    client = storage.Client(
        credentials=AnonymousCredentials(),
        project="test",
        client_options={"api_endpoint": f"{url.scheme}://{url.hostname}:{url.port}"},
    )

    monkeypatch.setattr(gcs, "get_bucket", lambda source: client.bucket(source.config["bucket"]))


class Output:
    """write_file's side of a transform's output: each file's bytes, read whole as the job would upload them."""

    def __init__(self):
        self.files: dict[str, bytes] = {}

    def write_file(self, name, stream, size):
        self.files[name] = stream.read()

        assert len(self.files[name]) == size


def copied(config: dict) -> list[str]:
    out = Output()

    gcs.copy(get_source(), config, out)

    return sorted(out.files)


def test_a_service_account_key_logs_in_as_its_account():
    pem = rsa.generate_private_key(public_exponent=65537, key_size=2048).private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )

    key = {
        "type":           "service_account",
        "project_id":     "quarry-test",
        "private_key_id": "0",
        "private_key":    pem.decode(),
        "client_email":   "reader@quarry-test.iam.gserviceaccount.com",
        "client_id":      "0",
        "token_uri":      "https://oauth2.googleapis.com/token",
    }

    bucket = gcs.get_bucket(get_source(key))

    assert bucket.name == "quarry-test-files"
    assert bucket.client.project == "quarry-test"
    assert bucket.client._credentials.service_account_email == "reader@quarry-test.iam.gserviceaccount.com"


@needs_bucket
def test_the_connection_lists_one_object(emulator):
    gcs.check_connection(get_source())


@needs_bucket
def test_the_root_lists_its_folders_and_its_files(emulator):
    folder = gcs.list_folder(get_source(), "")

    assert folder["folders"] == ["exports/"]
    assert [file["key"] for file in folder["files"]] == ["README.txt"]
    assert folder["truncated"] is False


@needs_bucket
def test_a_folder_lists_one_level_of_it(emulator):
    folders = gcs.list_folder(get_source(), "exports/")["folders"]

    assert folders == ["exports/customers/", "exports/order_items/", "exports/orders/", "exports/products/"]


@needs_bucket
def test_a_file_comes_with_its_size_and_date(emulator):
    file = gcs.list_folder(get_source(), "exports/orders/")["files"][0]

    assert file["key"] == "exports/orders/orders-2026-09.csv"
    assert file["bytes"] > 0
    assert file["lastModified"].endswith("Z")


@needs_bucket
def test_a_folder_copies_every_object_under_it_as_it_is(emulator):
    out = Output()

    gcs.copy(get_source(), {"prefix": "exports/orders/"}, out)

    assert sorted(out.files) == ORDERS
    assert out.files["orders-2026-11.csv"].startswith(b'"id","customer_id","status"')


@needs_bucket
def test_a_pattern_crosses_folders(emulator):
    assert copied({"prefix": "exports/", "pattern": "*.csv"}) == ORDERS


@needs_bucket
def test_an_exact_name_copies_that_object_only(emulator):
    assert copied({"prefix": "exports/orders/", "pattern": "orders-2026-10.csv"}) == ["orders-2026-10.csv"]


@needs_bucket
def test_a_file_no_dataset_holds_fails_the_run_naming_it(emulator):
    with pytest.raises(ValueError, match="README.txt"):
        copied({"prefix": ""})


@needs_bucket
def test_nothing_matching_fails_the_run(emulator):
    with pytest.raises(ValueError, match="Nothing to copy"):
        copied({"prefix": "exports/", "pattern": "*.xml"})
