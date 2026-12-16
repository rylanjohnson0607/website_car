"""Index only photos actually exposed by the public auction pages; never guess image URLs."""
import concurrent.futures
import datetime
import json
import os
import http.cookiejar
import pathlib
import re
import urllib.parse
import urllib.request
from html.parser import HTMLParser

ROOT = pathlib.Path(__file__).resolve().parents[1]
ORIGIN = 'https://www.hwy515autoauction.com'
LIST_URL = ORIGIN + '/components/report/current/presale/view/all'
SESSION = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

def get_page(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'AuctionDesk photo index (+public presale)'})
    with SESSION.open(req, timeout=25) as response:
        return response.read(5_000_000).decode('utf-8', errors='replace')

def photo_url(value):
    if re.search(r'no[_-]?(?:photo|image)|placeholder|default', value, re.I):
        return None
    url = urllib.parse.urljoin(ORIGIN, value)
    parsed = urllib.parse.urlparse(url)
    if parsed.hostname and re.fullmatch(r'file\d+\.autolookout\.net', parsed.hostname) and re.search(r'\.(?:jpe?g|png|webp)$', parsed.path, re.I):
        return urllib.parse.urlunparse(parsed._replace(scheme='https'))

def unique_photos(urls):
    found = {}
    for url in urls:
        if url:
            found.setdefault(urllib.parse.urlparse(url).path.rsplit('/', 1)[-1], url)
    return list(found.values())

class AuctionParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows, self.row, self.images, self.text = [], None, [], []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'tr':
            self.row = {'text': '', 'images': [], 'source': ''}
        if tag == 'a' and self.row is not None and re.fullmatch(r'/components/vehicle/detail/\d+', a.get('href', '')):
            self.row['source'] = ORIGIN + a['href']
            self.row['viewId'] = a.get('id', '')
        candidates = [a.get('data-zoom', ''), a.get('data-src', ''), a.get('src', '')] if tag == 'img' else [a.get('href', '')] if tag == 'a' else [a.get('content', '')] if tag == 'meta' and a.get('property') == 'og:image' else []
        for candidate in candidates:
            url = photo_url(candidate)
            if url:
                self.images.append(url)
                if self.row is not None:
                    self.row['images'].append(url)
    def handle_data(self, text):
        self.text.append(text)
        if self.row is not None:
            self.row['text'] += ' ' + text
    def handle_endtag(self, tag):
        if tag == 'tr' and self.row is not None:
            match = re.search(r'\b[A-HJ-NPR-Z0-9]{17}\b', self.row['text'], re.I)
            if match:
                self.row['vin'] = match[0].upper()
                self.rows.append(self.row)
            self.row = None

def main():
    destination = ROOT / 'data/photos.json'
    old = json.loads(destination.read_text()) if destination.exists() else {'vehicles': {}}
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    try:
        page = get_page(LIST_URL)
        paths = re.findall(r'/components/report/presale/ajax/all/\d{4}/\d{1,2}/\d{1,2}', page)
        if not paths:
            if 'There are no reports available at this time.' in page:
                destination.write_text(json.dumps({'checkedAt':now,'source':LIST_URL,'noActiveReport':True,'vehicles':{}},indent=2),encoding='utf-8')
                print('Auction reports no active presale. Cleared auction links; exact-year reference previews remain available.')
                return
            raise ValueError('Public presale report link not found')
        parser = AuctionParser()
        parser.feed(get_page(ORIGIN + paths[0]))
        if not parser.rows:
            raise ValueError('No public VIN rows returned')
        inventory = (ROOT / 'data/inventory.txt').read_text(encoding='utf-8-sig')
        vins = {f[4].upper() for line in inventory.splitlines() if len(f := line.split(':')) > 4}
        rows = [row for row in parser.rows if row['vin'] in vins]
        report_path = paths[0].replace('/ajax/', '/view/')
        def collect(row):
            images = list(row['images'])
            restricted = False
            if row['source']:
                try:
                    # The public View link carries report context. Keep it and the report
                    # session; a standalone detail URL can redirect to a cover-only preview.
                    backlink = report_path + ('#' + row['viewId'] if row.get('viewId') else '')
                    row['source'] += '?' + urllib.parse.urlencode({'btr': backlink})
                    detail = AuctionParser()
                    detail.feed(get_page(row['source']))
                    images.extend(detail.images)
                    restricted = 'Want to see more information on this vehicle?' in ''.join(detail.text)
                except Exception:
                    images.extend(old['vehicles'].get(row['vin'], {}).get('images', []))
            return row['vin'], {'images': unique_photos(images), 'source': row['source'] or LIST_URL, 'previewOnly': restricted}
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
            vehicles = dict(executor.map(collect, rows))
        result = {'checkedAt': now, 'source': LIST_URL, 'vehicles': vehicles}
        destination.write_text(json.dumps(result, indent=2), encoding='utf-8')
        print(f'Indexed {sum(len(v["images"]) for v in vehicles.values())} public photos for {len(vehicles)} matching VINs')
    except Exception as error:
        if os.environ.get('AUCTION_FULL_REFRESH') == 'true':
            raise RuntimeError('Full photo rebuild failed; preserving the previously published site') from error
        # Preserve a previously working index when the auction is temporarily unavailable.
        print(f'Photo refresh unavailable: {error}; keeping previous photo index')
        if not destination.exists():
            destination.write_text(json.dumps({'checkedAt': None, 'error': 'Photo index unavailable', 'source': LIST_URL, 'vehicles': {}}))

if __name__ == '__main__':
    main()
