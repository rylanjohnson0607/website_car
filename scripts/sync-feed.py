"""Download the configured Pastebin on GitHub, where browser CORS does not apply."""
import datetime
import json
import pathlib
import re
import urllib.parse
import urllib.request

root = pathlib.Path(__file__).resolve().parents[1]
url = json.loads((root / 'config.json').read_text(encoding='utf-8')).get('pastebinUrl', '').strip()
if not url:
    print('No Pastebin configured; keeping included inventory.')
    raise SystemExit(0)
parsed = urllib.parse.urlparse(url)
match = re.fullmatch(r'/(?:raw/)?([a-zA-Z0-9]+)/?', parsed.path)
if parsed.scheme != 'https' or parsed.netloc != 'pastebin.com' or not match or parsed.query or parsed.fragment:
    raise ValueError('Use https://pastebin.com/PASTE_ID or https://pastebin.com/raw/PASTE_ID')
request = urllib.request.Request('https://pastebin.com/raw/' + match[1], headers={'User-Agent': 'AuctionDesk/1.0'})
with urllib.request.urlopen(request, timeout=30) as response:
    data = response.read(5_000_001)
if len(data) > 5_000_000:
    raise ValueError('Feed exceeds 5 MB')
text = data.decode('utf-8-sig')
lines = [line for line in text.splitlines() if line.strip()]
if not lines:
    raise ValueError('Empty feed; keeping previous inventory')
for n, line in enumerate(lines, 1):
    fields = line.split(':')
    if '---NOT ON RUN LIST---' in line:
        continue
    if len(fields) >= 23 and fields[21] == 'SKIPPED DUE TO ERROR':
        fields = fields[:21] + ['-1'] * 24 + ['N/A'] * 6
    if len(fields) < 51 or not re.fullmatch(r'\d{4}', fields[0]) or not re.fullmatch(r'[A-HJ-NPR-Z0-9]{17}', fields[4], re.I) or not all(re.fullmatch(r'-?\d+', v) for v in fields[21:45]):
        raise ValueError(f'Invalid vehicle record {n}; keeping previous inventory')
(root / 'data/inventory.txt').write_text(text, encoding='utf-8')
(root / 'data/updated.json').write_text(json.dumps({'updatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'vehicles': len(lines)}), encoding='utf-8')
print(f'Synced {len(lines)} cars')
