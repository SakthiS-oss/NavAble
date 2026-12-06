import unittest
from unittest.mock import patch

from pymongo.errors import ServerSelectionTimeoutError

from backend.campus_places import local_search, prepare


class CampusPlaceTests(unittest.TestCase):
    def test_name_aliases_and_multiple_word_prefixes(self):
        place = prepare(
            {
                "id": "test",
                "name": "Theodore R. McKeldin Library",
                "aliases": ["McKeldin", "MCK"],
                "lat": 38.98,
                "lon": -76.94,
            }
        )
        self.assertIn("mck", place["prefixes"])
        self.assertIn("lib", place["prefixes"])
        self.assertIn("mckeldin", place["normalized_names"])
        with (
            patch(
                "backend.campus_places.collection",
                side_effect=ServerSelectionTimeoutError(),
            ),
            patch("backend.campus_places.snapshot", return_value=[place]),
        ):
            self.assertEqual(local_search("McK lib")[0]["name"], place["name"])
            self.assertEqual(local_search("unrelated"), [])

    def test_known_campus_match_never_contacts_photon(self):
        with (
            patch(
                "backend.search.local_search",
                return_value=[{"id": "test", "name": "Library"}],
            ),
            patch("backend.search.urlopen") as upstream,
        ):
            from backend.search import search_places

            self.assertEqual(search_places("library")[0]["id"], "test")
            upstream.assert_not_called()
