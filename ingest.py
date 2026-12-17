"""Build a local SQLite cache from the pinned UCI archive."""
import hashlib
import io
import sqlite3
import urllib.request
import zipfile
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
DB = DATA / "retail.sqlite"
URL = "https://archive.ics.uci.edu/static/public/352/online+retail.zip"
SHA = "f5385cbb54bbebf7196389109c6b0621faab0c304e3702548165e71c84aede8b"


def source():
    archive = DATA / "retail.zip"
    if not archive.exists():
        with urllib.request.urlopen(URL, timeout=120) as response:
            raw = response.read()
    else:
        raw = archive.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("Unexpected archive digest. Check the UCI release before updating.")
    if not archive.exists():
        archive.write_bytes(raw)
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        book = load_workbook(io.BytesIO(z.read("Online Retail.xlsx")), read_only=True)
    try:
        rows = book.active.values
        fields = "InvoiceNo StockCode Description Quantity InvoiceDate UnitPrice CustomerID Country"
        if tuple(fields.split()) != next(rows):
            raise ValueError("Source columns changed")
        yield from rows
    finally:
        book.close()


def normalize(row):
    invoice, sku, _, qty, stamp, price, customer, country = row
    invoice, sku = str(invoice), str(sku)
    monday = stamp.date() - timedelta(days=stamp.weekday())
    cancel = invoice.upper().startswith("C")
    if not (len(sku) >= 5 and sku[:5].isdigit()):
        kind = "nonstandard"
    elif price <= 0 or not qty or cancel != (qty < 0):
        kind = "adjustment"
    else:
        kind = "cancel" if cancel else "sale"
    cents = int((Decimal(str(price)) * qty * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return (monday.isoformat(), "UK" if country == "United Kingdom" else "Other",
            invoice, sku, kind, cents, int(customer is None), stamp.date().isoformat(), customer)


def ingest():
    DATA.mkdir(exist_ok=True)
    db = sqlite3.connect(DATA / "building.sqlite")
    try:
        db.executescript("""
            DROP TABLE IF EXISTS lines;
            CREATE TABLE lines(wk TEXT, region TEXT, invoice TEXT, sku TEXT,
                               kind TEXT, cents INTEGER, anonymous INTEGER, day TEXT, buyer TEXT);
        """)
        db.executemany("INSERT INTO lines VALUES (?,?,?,?,?,?,?,?,?)",
                       (normalize(r) for r in source()))
        n = db.execute("SELECT COUNT(*) FROM lines").fetchone()[0]
        if n != 541909:
            raise ValueError(f"Expected 541909 records, got {n}")
        db.commit()
    finally:
        db.close()
    (DATA / "building.sqlite").replace(DB)


if __name__ == "__main__":
    ingest()
