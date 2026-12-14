"""Embed the founding handoff in the offline page after editing it."""
import json
from base64 import b64encode
from pathlib import Path

root = Path(__file__).resolve().parent
record = json.loads((root / 'contributions/founding.json').read_text())
intent = record['entries'][1]['notes']
if '> ' + intent + '\n' not in (root / 'INTENT.md').read_text():
    raise ValueError('Align the quoted intent in INTENT.md with Define in founding.json')
page = root / 'index.html'
source = page.read_text()
logo = b64encode((root / 'branchloom.svg').read_bytes()).decode()
start = source.index('/* Begin brand */')
end = source.index('/* End brand */', start)
brand = ':root{--branchloom:url("data:image/svg+xml;base64,' + logo + '")}'
source = source[:start] + '/* Begin brand */\n' + brand + '\n' + source[end:]
start = source.index('// Begin founding record')
end = source.index('// End founding record', start)
payload = json.dumps(record, indent=2, ensure_ascii=False).replace('<', r'\u003c')
page.write_text(source[:start] + '// Begin founding record\nconst founding = ' + payload + ';\n' + source[end:])
