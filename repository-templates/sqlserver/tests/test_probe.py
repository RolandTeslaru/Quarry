from quarry.data_connection import Probe

from connector import probe


def test_the_source_page_has_its_probes():
    probes = {value.name for value in vars(probe).values() if isinstance(value, Probe)}

    assert probes == {"test", "explore", "preview"}
