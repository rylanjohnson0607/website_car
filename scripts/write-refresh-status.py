import datetime
import json
import os
from pathlib import Path
root = Path(__file__).resolve().parents[1]
marker = {'request': os.environ.get('REFRESH_REQUEST', ''), 'completedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'runId': os.environ.get('GITHUB_RUN_ID', '')}
(root/'data/refresh-status.json').write_text(json.dumps(marker), encoding='utf-8')
