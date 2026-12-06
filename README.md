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

The workbench defaults to the existing VTI and GLD daily adjusted-price CSVs under `data/portfolio-construction/`, aligned on shared dates. It uses a committed snapshot, **not a live feed**. Its observation period appears in the interface. Users may import daily same-currency CSVs locally; no uploaded user data is sent to a server or persisted.

Rebuild the workbench snapshot: `python scripts/build_daily_prices.py`.
Rebuild the original monthly dataset: `python scripts/build_monthly_returns.py`.

## Checks

```
node scripts/test_quant.cjs
python scripts/check_site.py
node --check docs/tools/app.js
```

The analytical methods, annualization conventions, daily rebalancing assumptions and simulation limits are documented in the workbench Methodology dialog. The original monthly mean–variance project retains its own methods and datasets.
