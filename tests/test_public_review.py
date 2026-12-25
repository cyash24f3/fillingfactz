import unittest

from fastapi.testclient import TestClient

from filing_checker.ingestion import prepare_corpus
from filing_checker.public import app


class PublicReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        prepare_corpus()

    def test_every_recorded_quote_has_a_source(self):
        with TestClient(app) as client:
            cases = client.get("/api/cases").json()
            self.assertEqual(len(cases), 20)
            for case in cases:
                self.assertEqual(len(case["runs"]), 3)
                for run in case["runs"].values():
                    for item in run["evidence"]:
                        doc = client.get("/api/passages/" + item["passage_id"]).json()
                        self.assertEqual(doc["pdf_page"], item["pdf_page"])
                        self.assertIn(item["quote"], doc["text"])

    def test_search_is_read_only_and_bounded(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertIn("FilingTrace", client.get("/").text)
            hits = client.get("/api/search", params={"q": "annual revenue"}).json()
            self.assertTrue(0 < len(hits["matches"]) <= 6)
            self.assertEqual(client.get("/api/search?q=__").status_code, 422)
            self.assertEqual(client.get("/api/passages/missing").status_code, 404)
            self.assertEqual(client.post("/verify").status_code, 404)
