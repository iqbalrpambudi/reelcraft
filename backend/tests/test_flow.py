import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "flow", Path(__file__).parents[2] / "scripts" / "flow.py"
)
flow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(flow)


def test_bump():
    assert flow.bump("0.1.0", "feat") == "0.2.0"
    assert flow.bump("0.2.5", "feat") == "0.3.0"
    assert flow.bump("0.2.5", "fix") == "0.2.6"
    assert flow.bump("0.2.5", "docs") == "0.2.6"
    assert flow.bump("0.2.5", "feat", major=True) == "1.0.0"


def test_message_format():
    assert flow.MESSAGE.match("feat(web): player")
    assert flow.MESSAGE.match("fix!: x")
    assert not flow.MESSAGE.match("added a thing")
