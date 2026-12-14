"""Embed the founding handoff in the offline page after editing it."""
import json
from pathlib import Path

root = Path(__file__).resolve().parent
record = json.loads((root / 'contributions/founding.json').read_text())
intent = record['entries'][1]['notes']
if '> ' + intent + '\n' not in (root / 'INTENT.md').read_text():
    raise ValueError('Align the quoted intent in INTENT.md with Define in founding.json')
page = root / 'index.html'
source = page.read_text()
start = source.index('// Begin founding record')
end = source.index('// End founding record', start)
payload = json.dumps(record, indent=2, ensure_ascii=False).replace('<', r'\u003c')
page.write_text(source[:start] + '// Begin founding record\nconst founding = ' + payload + ';\n' + source[end:])
