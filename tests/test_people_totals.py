"""The totals of people count each person once, by first language (build_site.first_language_counts)."""
from ltdi.build_site import first_language_counts


def test_a_second_language_is_counted_where_it_is_the_first():
    # 'en' is spoken by 100 in aa (nearly everyone there) and 100 in bb, where 'xx' is the first language of most
    counts = {"en": {"aa": 100, "bb": 100}, "xx": {"bb": 950}}
    got = first_language_counts(counts, {"en": 110}, {"aa": 105, "bb": 1000})["en"]
    assert got["aa"] == 100 and got.get("bb", 0) <= 10


def test_no_country_gets_more_than_its_speakers_and_the_total_is_kept():
    counts = {"en": {"aa": 60, "bb": 50, "cc": 40}}
    got = first_language_counts(counts, {"en": 120}, {"aa": 60, "bb": 500, "cc": 500})["en"]
    assert all(n <= counts["en"][c] for c, n in got.items()) and abs(sum(got.values()) - 120) <= 2


def test_languages_without_a_first_language_total_are_left_out():
    assert first_language_counts({"xx": {"aa": 5}}, {}, {"aa": 10}) == {}
