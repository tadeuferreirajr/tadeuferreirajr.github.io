"""Build the workbench snapshot from the repository's existing adjusted closes."""
import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
prices = {}
for ticker in ('VTI', 'GLD'):
    with (ROOT / 'data/portfolio-construction' / f'{ticker}.csv').open(newline='') as source:
        prices[ticker] = {row['date']: row['adjusted_close'] for row in csv.DictReader(source)}
dates = sorted(set(prices['VTI']) & set(prices['GLD']))
output = ROOT / 'docs/tools/data/daily-prices.csv'
output.parent.mkdir(parents=True, exist_ok=True)
with output.open('w', newline='') as target:
    writer = csv.writer(target, lineterminator="\n")
    writer.writerow(['Date', 'VTI', 'GLD'])
    writer.writerows([day, prices['VTI'][day], prices['GLD'][day]] for day in dates)
print(f'{len(dates)} observations: {dates[0]} to {dates[-1]}')
