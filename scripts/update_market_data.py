"""Build the S&P 500 daily-price database and browser exports using yfinance.

Current constituents, not a historical membership universe. No forward filling.
The compressed SQLite database is the durable source; JSON files are read-only
exports for GitHub Pages, which cannot run Python or query a server database.
"""
import argparse
import csv
from datetime import date, datetime, timedelta, timezone
import gzip
import io
import json
import math
from pathlib import Path
import shutil
import sqlite3
import time
import urllib.request

import yfinance as yf

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/tools/data'
DB_GZ = ROOT / 'data/market/market.sqlite.gz'
DB = ROOT / '.cache/market.sqlite'
CONSTITUENTS = 'https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv'


def universe():
    with urllib.request.urlopen(CONSTITUENTS, timeout=45) as response:
        rows = list(csv.DictReader(io.StringIO(response.read().decode('utf-8-sig'))))
    if len(rows) < 450 or len({r['Symbol'] for r in rows}) != len(rows):
        raise ValueError('Constituent list is incomplete or contains duplicate symbols.')
    return [dict(symbol=r['Symbol'].replace('.', '-'), display_symbol=r['Symbol'],
                 name=r['Security'], sector=r['GICS Sector'], sp500=True) for r in rows]


def connect():
    DB.parent.mkdir(parents=True, exist_ok=True)
    if not DB.exists() and DB_GZ.exists():
        with gzip.open(DB_GZ, 'rb') as source, DB.open('wb') as target:
            shutil.copyfileobj(source, target)
    db = sqlite3.connect(DB)
    db.executescript('''
    PRAGMA journal_mode=DELETE;
    CREATE TABLE IF NOT EXISTS assets (
      symbol TEXT PRIMARY KEY, name TEXT NOT NULL, sector TEXT, sp500 INTEGER NOT NULL,
      updated_at TEXT, error TEXT);
    CREATE TABLE IF NOT EXISTS prices (
      symbol TEXT NOT NULL, date TEXT NOT NULL, close REAL NOT NULL CHECK(close>0),
      adjusted_close REAL NOT NULL CHECK(adjusted_close>0), volume INTEGER,
      PRIMARY KEY(symbol,date)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY,value TEXT NOT NULL);
    ''')
    return db


def export_database(db, assets, start, end, timestamp):
    dest = OUT / 'prices'; dest.mkdir(parents=True, exist_ok=True)
    entries = []
    for asset in assets:
        symbol = asset['symbol']
        rows = db.execute('SELECT date,close,adjusted_close,volume FROM prices WHERE symbol=? AND date>=? AND date<=? ORDER BY date',
                          (symbol, start, end)).fetchall()
        info = db.execute('SELECT updated_at,error FROM assets WHERE symbol=?', (symbol,)).fetchone()
        item = {**asset, 'observations': len(rows), 'available': len(rows) >= 2,
                'first_date': rows[0][0] if rows else None, 'last_date': rows[-1][0] if rows else None,
                'updated_at': info[0] if info else None, 'error': info[1] if info else 'No data'}
        entries.append(item)
        if len(rows) >= 2:
            payload = {**item, 'currency': 'USD', 'source': 'Yahoo Finance via yfinance',
                       'dates': [r[0] for r in rows], 'close': [round(r[1], 6) for r in rows],
                       'adjusted_close': [round(r[2], 6) for r in rows], 'volume': [r[3] for r in rows]}
            (dest / f'{symbol}.json').write_text(json.dumps(payload, separators=(',', ':'), allow_nan=False)+'\n')
    available = sum(e['available'] and e['sp500'] for e in entries)
    catalog = {'source': 'Yahoo Finance via yfinance', 'yfinance_version': yf.__version__,
               'constituents_source': CONSTITUENTS, 'generated_at': timestamp,
               'requested_start': start, 'requested_end': end, 'years': 20,
               'universe': 'Current S&P 500 constituents; historical membership not reconstructed',
               'sp500_total': sum(a['sp500'] for a in assets), 'sp500_available': available,
               'database': 'SQLite · data/market/market.sqlite.gz', 'assets': entries}
    (OUT / 'catalog.json').write_text(json.dumps(catalog, separators=(',', ':'), allow_nan=False)+'\n')
    db.execute('INSERT OR REPLACE INTO metadata VALUES (?,?)', ('catalog', json.dumps({k:v for k,v in catalog.items() if k!='assets'})))
    db.commit()
    db.execute('VACUUM'); db.close()
    DB_GZ.parent.mkdir(parents=True, exist_ok=True)
    with DB.open('rb') as source, DB_GZ.open('wb') as target:
        with gzip.GzipFile(fileobj=target, mode='wb', mtime=0, compresslevel=6) as compressed:
            shutil.copyfileobj(source, compressed)
    print(f'EXPORTED {available}/{catalog["sp500_total"]} S&P 500 securities; compressed SQLite {DB_GZ.stat().st_size/1e6:.1f} MB', flush=True)
    return catalog


def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--tickers', nargs='*'); parser.add_argument('--as-of', default=date.today().isoformat()); parser.add_argument('--batch-size', type=int, default=35); parser.add_argument('--missing-only', action='store_true')
    args=parser.parse_args(); end=date.fromisoformat(args.as_of)
    try: start=end.replace(year=end.year-20)
    except ValueError: start=end.replace(year=end.year-20,day=28)
    timestamp=datetime.now(timezone.utc).isoformat(); assets=universe()
    assets += [dict(symbol='VTI',display_symbol='VTI',name='Vanguard Total Stock Market ETF',sector='ETF',sp500=False), dict(symbol='GLD',display_symbol='GLD',name='SPDR Gold Shares',sector='ETF',sp500=False),
               dict(symbol='SPY',display_symbol='SPY',name='S&P 500 (total return)',sector='Benchmark',sp500=False)]
    db=connect();db.execute('UPDATE assets SET sp500=0')
    for a in assets:
        db.execute('INSERT INTO assets(symbol,name,sector,sp500) VALUES (?,?,?,?) ON CONFLICT(symbol) DO UPDATE SET name=excluded.name,sector=excluded.sector,sp500=excluded.sp500',(a['symbol'],a['name'],a['sector'],a['sp500']))
    db.commit(); wanted=[a for a in assets if (not args.tickers or a['symbol'] in args.tickers) and (not args.missing_only or db.execute('SELECT COUNT(*) FROM prices WHERE symbol=?',(a['symbol'],)).fetchone()[0]<2)]
    print(f'Downloading {len(wanted)} symbols from {start} through {end} with yfinance {yf.__version__}',flush=True)
    for offset in range(0,len(wanted),args.batch_size):
        batch=wanted[offset:offset+args.batch_size];symbols=[a['symbol'] for a in batch]
        frame=yf.download(symbols,start=start.isoformat(),end=(end+timedelta(days=1)).isoformat(),interval='1d',auto_adjust=False,back_adjust=False,actions=False,threads=False if args.missing_only else 4,group_by='ticker',progress=False,timeout=25)
        success=0
        for a in batch:
            symbol=a['symbol']
            try:
                f=frame[symbol] if getattr(frame.columns,'nlevels',1)>1 else frame
                if not {'Close','Adj Close'}.issubset(f.columns):raise ValueError('Adjusted prices unavailable')
                valid=f[['Close','Adj Close']].dropna();records=[]
                for day,row in valid.iterrows():
                    close,adjusted=float(row['Close']),float(row['Adj Close'])
                    if not all(math.isfinite(x) and x>0 for x in (close,adjusted)):continue
                    volume=f.loc[day,'Volume'] if 'Volume' in f else None
                    volume=int(volume) if volume is not None and math.isfinite(float(volume)) else None
                    records.append((symbol,day.strftime('%Y-%m-%d'),close,adjusted,volume))
                if len(records)<2:raise ValueError('Fewer than two valid daily observations')
                # Replace the complete symbol window so retroactive corporate-action
                # adjustments do not leave inconsistent old observations in the database.
                with db:
                    db.execute('DELETE FROM prices WHERE symbol=?',(symbol,))
                    db.executemany('INSERT INTO prices VALUES (?,?,?,?,?)',records)
                    db.execute('UPDATE assets SET updated_at=?,error=NULL WHERE symbol=?',(timestamp,symbol))
                success+=1
            except Exception as exc:
                db.execute('UPDATE assets SET error=? WHERE symbol=?',(str(exc)[:300],symbol));db.commit()
        print(f'Batch {offset//args.batch_size+1}: {success}/{len(batch)} symbols saved',flush=True)
        if offset+args.batch_size<len(wanted):time.sleep(1)
    catalog=export_database(db,assets,start.isoformat(),end.isoformat(),timestamp)
    if not args.tickers and catalog['sp500_available'] < catalog['sp500_total']*.95:
        raise SystemExit('Coverage below 95%; inspect catalog errors before publishing.')

if __name__=='__main__': main()
