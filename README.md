# Tadeu Ferreira — Investment Strategy & Quantitative Finance

Personal website: https://tadeuferreirajr.github.io/

## Site map

- `/`: introduction and entry points to the toolkit and research.
- `/tools/`: connected asset, portfolio, historical-risk and simulation tools.
- `/tools/#assets`, `#portfolio`, `#risk`, `#simulation`: direct workbench views.
- `/projects/`: research and working projects.
- `/projects/monte-carlo-portfolio-risk/`: original efficient-frontier project; URL preserved.
- `/about/`: professional background.
- `/disclosure/`: educational scope and model limitations.

GitHub Pages serves the static `docs/` directory on `main`. All calculations run in the browser. No external API keys, paid service or server is required.

## Data

The compressed SQLite database is `data/market/market.sqlite.gz`. It stores daily closing prices, dividend-adjusted closing prices and volume for current S&P 500 constituents, plus VTI and GLD, with up to 20 years of available history. `docs/tools/data/catalog.json` records actual coverage and download failures. JSON files under `docs/tools/data/prices/` are read-only browser exports. No file upload is offered.

Data source: Yahoo Finance through yfinance. Constituent source: datasets/s-and-p-500-companies. This is a historical snapshot, not live quotes or historical index membership. Current-constituent selection creates survivorship bias. Shorter listing histories are retained as-is; missing prices are not filled.

The Refresh market database GitHub Actions workflow supports manual refresh. A pipeline-code push bootstraps an empty database or retries missing symbols. It commits the compressed database and exports using the repository-scoped GitHub Actions token. No scheduled automation or external secret is configured.

Local refresh: `pip install -r scripts/market-requirements.txt` then `python scripts/update_market_data.py`. Use `--missing-only` to retry unavailable symbols without redownloading successful histories. Use `--tickers AES TECH` for a targeted refresh. The uncompressed local working database is ignored under `.cache/`. Delete that cache before running if intentionally rebuilding from the last committed compressed snapshot.

Period filters apply across all four tools. The asset price chart supports Close and dividend-adjusted Close. Return analytics always use adjusted prices. Histogram bars and the fitted normal curve share a probability-density scale.

Rebuild the original monthly frontier dataset: `python scripts/build_monthly_returns.py`.

## Checks

```
node scripts/test_quant.cjs
python scripts/check_site.py
node --check docs/tools/app.js
```

The analytical methods, annualization conventions, daily rebalancing assumptions and simulation limits are documented in the workbench Methodology dialog. The original monthly mean–variance project retains its own methods and datasets.
