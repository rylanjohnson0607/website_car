import os
import re
match = re.match(r'^\[inventory-import\] ([a-zA-Z0-9-]+)', os.environ.get('COMMIT_SUBJECT',''))
if match:
    with open(os.environ['GITHUB_ENV'], 'a', encoding='utf-8') as output:
        output.write('AUCTION_FULL_REFRESH=true\nINVENTORY_REFRESH_REQUEST='+match[1]+'\n')
    print('Inventory import: forcing a full photo rebuild')
