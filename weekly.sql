-- A calendar spine keeps weeks with no observations from becoming a false baseline.
CREATE TEMP TABLE calendar AS
WITH RECURSIVE bounds AS (
    SELECT min(day) AS lo, max(day) AS hi, min(wk) AS start FROM lines
), weeks(wk) AS (
    SELECT start FROM bounds UNION ALL
    SELECT date(wk, '+7 days') FROM weeks, bounds WHERE date(wk, '+7 days') <= hi
)
SELECT wk FROM weeks, bounds WHERE wk >= lo AND date(wk,'+6 days') <= hi;

CREATE TEMP TABLE scoped AS
SELECT * FROM lines
UNION ALL
SELECT wk, 'All', invoice, sku, kind, cents, anonymous, day, buyer FROM lines;

-- First *observed* purchase, including records from the opening partial week.
CREATE TEMP TABLE first_seen AS
SELECT region, buyer, min(wk) AS first_week
FROM scoped WHERE kind='sale' AND buyer IS NOT NULL GROUP BY region, buyer;
CREATE UNIQUE INDEX customer ON first_seen(region,buyer);

CREATE TEMP TABLE rollup AS
SELECT s.region, s.wk,
    count(DISTINCT day) AS days,
    sum(CASE WHEN kind='sale' THEN cents ELSE 0 END) AS gross,
    -sum(CASE WHEN kind='cancel' THEN cents ELSE 0 END) AS cancels,
    sum(CASE WHEN kind IN ('sale','cancel') THEN cents ELSE 0 END) AS net,
    sum(cents) AS raw,
    count(DISTINCT CASE WHEN kind='sale' THEN invoice END) AS orders,
    count(DISTINCT CASE WHEN kind='sale' THEN s.buyer END) AS buyers,
    count(DISTINCT CASE WHEN kind='sale' AND first_week < s.wk THEN s.buyer END) AS repeaters,
    sum(kind='sale' AND anonymous=1) AS unknown_lines,
    sum(kind='sale') AS sale_lines,
    max(CASE WHEN kind='cancel' THEN -cents ELSE 0 END) AS largest_cancel
FROM scoped s LEFT JOIN first_seen f USING(region,buyer)
GROUP BY s.region,s.wk;

CREATE TEMP VIEW weekly AS
SELECT c.wk, r.region, days, gross, cancels, net, raw, orders, buyers, repeaters,
       unknown_lines, sale_lines, largest_cancel,
       lag(net) OVER (PARTITION BY r.region ORDER BY c.wk) AS previous
FROM calendar c CROSS JOIN (SELECT DISTINCT region FROM scoped) r
LEFT JOIN rollup m ON m.wk=c.wk AND m.region=r.region;

-- Keep both newly sold and disappearing SKUs by shifting the comparison week.
CREATE TEMP TABLE products AS
SELECT region, wk, sku,
       sum(CASE WHEN kind='sale' THEN cents ELSE 0 END) AS sales,
       -sum(CASE WHEN kind='cancel' THEN cents ELSE 0 END) AS cancelled
FROM scoped WHERE kind IN ('sale','cancel') GROUP BY region,wk,sku;

CREATE TEMP VIEW drivers AS
WITH shifts AS (
    SELECT region,wk,sku,sales,cancelled,0 AS prior FROM products
    UNION ALL
    SELECT region,date(wk,'+7 days'),sku,0,0,sales-cancelled FROM products
), deltas AS (
    SELECT region,wk,sku,sum(sales) AS gross,sum(cancelled) AS cancels,
           sum(prior) AS previous, sum(sales-cancelled-prior) AS delta
    FROM shifts GROUP BY region,wk,sku
)
SELECT *, row_number() OVER (PARTITION BY region,wk ORDER BY abs(delta) DESC,sku) AS impact,
          row_number() OVER (PARTITION BY region,wk ORDER BY cancels DESC,sku) AS reversal
FROM deltas;
