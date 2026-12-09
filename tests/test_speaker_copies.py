"""A speaker count shared by two related languages in the same country is looked at when it first appears
(tools/speaker_copies.py): once checked, record it with `python tools/speaker_copies.py --write`."""


def test_no_new_shared_speaker_counts():
    from tools import speaker_copies  # noqa: PLC0415
    old = speaker_copies.seen()
    new = [p for p in speaker_copies.pairs() if (p[1], p[2]) not in old]
    assert not new, f"speaker counts shared by related languages, to check: {new[:10]}"
