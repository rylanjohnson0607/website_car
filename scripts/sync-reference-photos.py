"""Find attributed model reference photos for tiles lacking auction photos."""
import datetime
import html
import json
import pathlib
import re
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
def text(value):
    return html.unescape(re.sub('<[^>]*>', '', value or '')).strip()

def api(host, params):
    req = urllib.request.Request('https://' + host + '/w/api.php?' + urllib.parse.urlencode({'format':'json',**params}), headers={'User-Agent':'AuctionDesk/1.0 (vehicle reference photo index; github.com/rylanjohnson0607/website_car)'})
    with urllib.request.urlopen(req, timeout=20) as response:
        return json.load(response)

def article_name(make, model):
    aliases = {'Lexus RX 350':'Lexus RX','Lexus ES 300h':'Lexus ES','Ram 1500':'Ram pickup','Ram 2500':'Ram pickup','Chevrolet Silverado 2500':'Chevrolet Silverado','Chevrolet SILVERADO 3500':'Chevrolet Silverado','GMC Sierra 1500':'GMC Sierra','Ford F150':'Ford F-Series','Ford S/D C/C':'Ford Super Duty','BMW 5-Series':'BMW 5 Series','INFINITI QX80':'Infiniti QX80','Toyota Prius V':'Toyota Prius v'}
    return aliases.get(make+' '+model,make+' '+model)

def main():
    destination = ROOT / 'data/reference-photos.json'
    old = json.loads(destination.read_text()) if destination.exists() else {'vehicles':{}}
    auction = json.loads((ROOT / 'data/photos.json').read_text()).get('vehicles', {})
    rows = [line.split(':') for line in (ROOT / 'data/inventory.txt').read_text(encoding='utf-8-sig').splitlines()]
    vehicles, needed = {}, []
    for row in rows:
        if len(row)<5 or not re.fullmatch('[A-HJ-NPR-Z0-9]{17}',row[4],re.I) or auction.get(row[4],{}).get('images'):
            continue
        year, make, model, _, vin = row[:5]
        if vin in old.get('vehicles', {}) and not (model=='Cherokee' and 'Grand Cherokee' in old['vehicles'][vin]['title']) and not (make=='GMC' and 'GMC' not in old['vehicles'][vin]['title']) and not (make=='Ram' and model=='2500' and '2500' not in old['vehicles'][vin]['title']):
            vehicles[vin] = old['vehicles'][vin]
            continue
        needed.append((vin,article_name(make,model)))
    try:
        titles = list(dict.fromkeys(title for _,title in needed))
        if titles:
            data = api('en.wikipedia.org',{'action':'query','titles':'|'.join(titles),'prop':'pageimages','piprop':'name','redirects':1})
            query = data.get('query', {})
            renames = {r['from']:r['to'] for r in query.get('normalized',[])+query.get('redirects',[])}
            pages = {p['title']:p.get('pageimage') for p in query.get('pages',{}).values()}
            files = {}
            for title in titles:
                canonical = title
                for _ in range(5):
                    canonical = renames.get(canonical,canonical)
                if pages.get(canonical):
                    files[title] = 'File:' + pages[canonical]
            metadata = api('commons.wikimedia.org',{'action':'query','titles':'|'.join(dict.fromkeys(files.values())),'prop':'imageinfo','iiprop':'url|extmetadata','iiurlwidth':800}) if files else {}
            by_title = {p['title'].replace('_',' '):p for p in metadata.get('query',{}).get('pages',{}).values()}
            for vin,model in needed:
                page = by_title.get(files.get(model,'').replace('_',' '),{})
                info = (page.get('imageinfo') or [{}])[0]
                meta = info.get('extmetadata', {})
                get = lambda name: text(meta.get(name,{}).get('value',''))
                license_name = get('LicenseShortName')
                if not (license_name.startswith('CC') or 'public domain' in license_name.lower()):
                    continue
                url = info.get('thumburl') or info.get('url','')
                if not url.startswith('https://') or not re.search(r'\.(jpe?g|png|webp)(?:\?|$)',url,re.I):
                    continue
                vehicles[vin] = {'image':url,'source':info['descriptionurl'],'title':page['title'].removeprefix('File:'),'artist':get('Artist'),'license':license_name,'licenseUrl':get('LicenseUrl'),'referenceOnly':True}
    except Exception as error:
        print(f'Batched reference lookup unavailable: {error}; preserving existing previews')
    # Shared Wikipedia model-family articles sometimes lead with a related brand.
    # Keep references to the requested make/model, rather than showing a Chevrolet for a GMC.
    replacements = {}
    for row in rows:
        if len(row)<5 or row[4] not in vehicles:
            continue
        _, make, model, _, vin = row[:5]
        title = vehicles[vin]['title']
        if (make=='GMC' and 'GMC' not in title) or (make=='Ram' and model=='2500' and '2500' not in title):
            del vehicles[vin]
            key = make+' '+model
            try:
                if key not in replacements:
                    result = api('commons.wikimedia.org', {'action':'query','generator':'search','gsrsearch':key,'gsrnamespace':6,'gsrlimit':5,'prop':'imageinfo','iiprop':'url|extmetadata','iiurlwidth':800})
                    replacements[key] = sorted(result.get('query',{}).get('pages',{}).values(),key=lambda p:p.get('index',999))
                for page in replacements[key]:
                    title = page['title']
                    if not all(token.lower() in title.lower() for token in key.split()) or re.search('interior|engine|logo|diagram|dashboard|diecast',title,re.I):
                        continue
                    info=(page.get('imageinfo') or [{}])[0]
                    meta=info.get('extmetadata',{})
                    get=lambda name:text(meta.get(name,{}).get('value',''))
                    license_name=get('LicenseShortName')
                    if not (license_name.startswith('CC') or 'public domain' in license_name.lower()):
                        continue
                    vehicles[vin]={'image':info.get('thumburl') or info['url'],'source':info['descriptionurl'],'title':title.removeprefix('File:'),'artist':get('Artist'),'license':license_name,'licenseUrl':get('LicenseUrl'),'referenceOnly':True}
                    break
            except Exception as error:
                print(f'No verified reference for {key}: {error}')
    destination.write_text(json.dumps({'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'vehicles':vehicles},indent=2),encoding='utf-8')
    print(f'Indexed {len(vehicles)} clearly labeled model reference photos')

if __name__ == '__main__':
    main()
