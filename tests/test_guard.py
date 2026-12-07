"""The change guard flags a refresh that moves scores, tiers or speakers too far (ltdi/guard.py)."""

from ltdi import guard

TIERS = ["Very high", "High", "Medium", "Commercial", "Keyboard only", "Open only", "Data only", "None recorded"]


def rows(**over):
    base = {f"l{i}": {"code": f"l{i}", "name": f"L{i}", "speakers": "2000000", "ltdi": "0.50", "tier": "Commercial"} for i in range(100)}
    for code, change in over.items():
        base[code] = {**base[code], **change}
    return base


def test_no_change_passes():
    assert guard.compare(rows(), rows(), TIERS)[0] == []


def test_small_moves_pass():
    assert guard.compare(rows(), rows(l1={"ltdi": "0.55"}, l2={"tier": "Keyboard only"}), TIERS)[0] == []


def test_big_moves_are_held():
    problems, _ = guard.compare(rows(), rows(l1={"ltdi": "0.30"}, l2={"tier": "Data only"}, l3={"speakers": "500000"},
                                             l4={"tier": "Medium"}, l5={"tier": "Medium"}), TIERS)
    text = " ".join(problems)
    assert "index score" in text and "tier moved" in text and "speakers" in text and "changed tier" in text


def test_small_languages_speaker_changes_pass():
    assert guard.compare(rows(l1={"speakers": "300000"}), rows(l1={"speakers": "900000"}), TIERS)[0] == []
