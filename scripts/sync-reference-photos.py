"""Use verified automotive model-year references, including backups for auction-listed cars."""
import datetime
import json
import pathlib
import re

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
    destination=ROOT/'data/reference-photos.json'
    destination.write_text(json.dumps({'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'vehicles':vehicles},indent=2),encoding='utf-8')
    print(f'Indexed {len(vehicles)} exact model-year reference photos, including backups for auction-listed cars')

if __name__ == '__main__':
    main()
