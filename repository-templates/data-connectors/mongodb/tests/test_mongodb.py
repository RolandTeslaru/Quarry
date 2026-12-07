"""Exploring and copying against a real MongoDB holding seed-mongo.sh's demo_shop: customers, products, 1,000 orders
with their items embedded, and three events with ObjectId ids, dates and decimals (the refund among them).

Skipped unless QUARRY_TEST_MONGODB_URL is a connection string of a user that can read demo_shop.
"""

import json
import os
from urllib.parse import quote, urlparse

import pytest
from pymongo.errors import OperationFailure

from quarry.data_connection import RevealedSource
from quarry.foundations import RevealedCredential

import connector.mongodb as mongodb

URL = os.environ.get("QUARRY_TEST_MONGODB_URL")

pytestmark = pytest.mark.skipif(URL is None, reason="QUARRY_TEST_MONGODB_URL isn't set")


def get_source(url: str | None = None) -> RevealedSource:
    return RevealedSource(
        rid="ri.data-connection.main.source.test",
        config={"database": "demo_shop"},
        credential=RevealedCredential(rid="ri.keychain.main.credential.test", values={"connectionString": url or URL}),
    )


class Output:
    """write_file's side of a transform's output: each file's documents, read whole as the job would upload them."""

    def __init__(self):
        self.files: dict[str, list[dict]] = {}

    def write_file(self, name, stream, size):
        data = stream.read()

        assert len(data) == size

        self.files[name] = [json.loads(line) for line in data.splitlines()]


def copy(config: dict) -> dict[str, list[dict]]:
    out = Output()

    mongodb.copy(get_source(), {"kind": "table", **config}, out)

    return out.files


def test_the_connection_proves_the_login():
    mongodb.check_connection(get_source())


def test_a_wrong_password_is_refused():
    url   = urlparse(URL)
    wrong = url._replace(netloc=f"{url.username}:{quote('wrong')}@{url.hostname}:{url.port}").geturl()

    with pytest.raises(OperationFailure):
        mongodb.check_connection(get_source(wrong))


def test_explore_lists_the_collections_under_their_database():
    tables = mongodb.list_tables(get_source())

    assert tables == [
        {"schema": "demo_shop", "name": "customers"},
        {"schema": "demo_shop", "name": "events"},
        {"schema": "demo_shop", "name": "orders"},
        {"schema": "demo_shop", "name": "products"},
    ]


def test_preview_shows_every_top_level_field_as_text():
    sample = mongodb.read_sample(get_source(), "demo_shop", "events", 3)
    signup = sample.to_pylist()[0]

    assert sample.column_names == ["_id", "type", "customer_id", "at", "meta", "amount", "tags"]
    assert len(signup["_id"]) == 24                                   # the ObjectId's hex, not quoted
    assert signup["at"] == "2026-11-01T09:00:00+00:00"
    assert json.loads(signup["meta"]) == {"source": "ad", "campaign": "black-friday"}
    assert signup["amount"] is None                                   # a field this document hasn't


def test_a_collection_copies_its_documents_as_they_are():
    files = copy({"table": "orders"})

    assert list(files) == ["orders-0.jsonl"]
    assert len(files["orders-0.jsonl"]) == 1000
    assert all(isinstance(order["items"], list) for order in files["orders-0.jsonl"])


def test_documents_are_split_into_files_of_a_set_size(monkeypatch):
    monkeypatch.setattr(mongodb, "DOCUMENTS_PER_FILE", 400)

    files = copy({"table": "orders"})

    assert {name: len(documents) for name, documents in files.items()} == {
        "orders-0.jsonl": 400,
        "orders-1.jsonl": 400,
        "orders-2.jsonl": 200,
    }


def test_a_filter_copies_only_the_documents_it_matches():
    shipped = copy({"table": "orders", "filter": '{ "status": "shipped" }'})["orders-0.jsonl"]

    assert 0 < len(shipped) < 1000
    assert {order["status"] for order in shipped} == {"shipped"}


def test_a_filter_takes_query_operators():
    events = copy({"table": "events", "filter": '{ "type": { "$ne": "refund" } }'})["events-0.jsonl"]

    assert [event["type"] for event in events] == ["signup", "purchase"]


def test_bson_values_are_written_as_json_can_hold_them():
    purchase = copy({"table": "events", "filter": '{ "type": "purchase" }'})["events-0.jsonl"][0]

    assert len(purchase["_id"]) == 24
    assert purchase["at"] == "2026-11-02T10:30:00+00:00"
    assert purchase["amount"] == "129.90"
    assert purchase["tags"] == ["first", "mobile"]


def test_nothing_matching_fails_the_run():
    with pytest.raises(ValueError, match="Nothing to copy"):
        copy({"table": "orders", "filter": '{ "status": "lost" }'})
