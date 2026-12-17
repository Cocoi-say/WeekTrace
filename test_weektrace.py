"""Offline tests with a tiny fixture and the committed aggregate snapshot."""
from datetime import datetime
import json
import sqlite3
import unittest
from build import summarize
from ingest import ROOT, normalize


def row(date, invoice="100", qty=1, price=5, sku="12345", buyer=1):
    return normalize((invoice, sku, None, qty, datetime.fromisoformat(date),
                      price, buyer, "United Kingdom"))


class TestLedger(unittest.TestCase):
    def test_classification(self):
        self.assertEqual(row("2023-01-01", "C1", -1)[4], "cancel")
        self.assertEqual(row("2023-01-01", "C1", 1)[4], "adjustment")
        self.assertEqual(row("2023-01-01", price=0)[4], "adjustment")
        self.assertEqual(row("2023-01-01", sku="POST")[4], "nonstandard")
        self.assertEqual(row("2023-01-01", price=1.005)[5], 101)

    def setUp(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("CREATE TABLE lines(wk,region,invoice,sku,kind,cents,anonymous,day,buyer)")
        db.executemany("INSERT INTO lines VALUES (?,?,?,?,?,?,?,?,?)", [
            row("2023-01-01"),  # partial week still informs purchase history
            row("2023-01-02", "101"), row("2023-01-02", "101", sku="22222"),
            row("2023-01-03", "102", buyer=None),
            row("2023-01-09", "C103", -1), row("2023-01-10", "104", sku="44444", buyer=2),
            row("2023-01-29", "105"), row("2023-01-31", "106")])
        self.rows = summarize(db)["All"]

    def test_empty_and_partial_weeks(self):
        self.assertEqual(len(self.rows), 4)
        self.assertIsNone(self.rows[2]["net"])
        self.assertIsNone(self.rows[3]["previous"])

    def test_customer_and_invoice_grain(self):
        d = self.rows[0]
        self.assertEqual([d[k] for k in ("orders","buyers","repeaters","unknown_lines")],
                         [2,1,1,1])
        self.assertEqual(d["net"], 1500)

    def test_disappearing_item(self):
        d = self.rows[1]
        self.assertEqual(d["net"], 0)
        self.assertEqual({a["sku"]:a["delta"] for a in d["items"]},
                         {"12345":-1500,"22222":-500,"44444":500})


class TestPublishedData(unittest.TestCase):
    def setUp(self):
        js = (ROOT / "docs/data.js").read_text(encoding="utf-8")
        self.data = json.loads(js.split("=",1)[1].strip().rstrip(";"))

    def test_reconciliation(self):
        self.assertEqual(len(self.data["All"]), 52)
        for all_, uk, other in zip(*(self.data[k] for k in ("All","UK","Other")), strict=True):
            for k in ("net","gross","cancels","raw","sale_lines"):
                self.assertEqual(all_[k] or 0, (uk[k] or 0)+(other[k] or 0))

    def test_case(self):
        d = next(x for x in self.data["All"] if x["wk"]=="2011-01-17")
        self.assertEqual(d["net"]-d["previous"], -5452053)
        self.assertEqual(d["items"][0]["sku"], "85123A")
        reversal = next(x for x in d["items"] if x["sku"]=="23166")
        self.assertEqual(reversal["gross"], 7718360)
        self.assertEqual(reversal["delta"], 0)
