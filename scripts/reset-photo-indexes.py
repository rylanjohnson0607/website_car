"""Clear generated indexes in this checkout, preserving the verified reference catalog."""
from pathlib import Path
root = Path(__file__).resolve().parents[1]
for name in ('photos.json', 'reference-photos.json'):
    target = root / 'data' / name
    target.unlink(missing_ok=True)
print('Cleared generated photo indexes; rebuilding from current inventory')
