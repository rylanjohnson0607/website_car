"""Use verified automotive model-year references, including backups for auction-listed cars."""
import datetime
import json
import pathlib
import re
import os
import urllib.request
import concurrent.futures

ROOT = pathlib.Path(__file__).resolve().parents[1]

def valid_record(record, year, make, model):
    return bool(record and record.get('verifiedYearModel') is True and record.get('matchedYear') == int(year) and record.get('matchedMake') == make and record.get('matchedModel') == model and record.get('image','').startswith('https://') and 'wikimedia.org' not in record.get('image',''))

def main():
    catalog = json.loads((ROOT/'data/reference-catalog.json').read_text(encoding='utf-8'))
    vehicles = {}
    for line in (ROOT/'data/inventory.txt').read_text(encoding='utf-8-sig').splitlines():
        fields = line.split(':')
        if len(fields)<5 or not re.fullmatch('[A-HJ-NPR-Z0-9]{17}',fields[4],re.I):
            continue
        year,make,model,_,vin=fields[:5]
        record=catalog.get('|'.join([year,make,model]))
        if valid_record(record,year,make,model):
            vehicles[vin]=record
    if os.environ.get('AUCTION_FULL_REFRESH') == 'true':
        def validate(record):
            candidates=[record]+[{**record,**a} for a in record.get('alternates',[])]
            for candidate in candidates:
                try:
                    req=urllib.request.Request(candidate['image'],method='HEAD',headers={'User-Agent':'AuctionDesk/1.0 photo refresh'})
                    with urllib.request.urlopen(req,timeout=8) as response:
                        if response.status==200 and response.headers.get('Content-Type','').startswith('image/'):
                            return {**record,'image':candidate['image'],'source':candidate.get('source',record['source']),'title':candidate.get('title',record['title'])}
                except Exception:
                    continue
            # Some hosts reject HEAD even when browsers can display their photos.
            return record
        keys=list(vehicles)
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
            vehicles=dict(zip(keys,executor.map(validate,vehicles.values())))
    destination=ROOT/'data/reference-photos.json'
    destination.write_text(json.dumps({'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'vehicles':vehicles},indent=2),encoding='utf-8')
    print(f'Indexed {len(vehicles)} exact model-year reference photos, including backups for auction-listed cars')

if __name__ == '__main__':
    main()
