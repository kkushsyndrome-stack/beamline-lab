"""Fetch the two linked workbooks into memory and verify the small recorded cell extract.
Run: python path/to/check_reference.py. Standard library only; writes no third-party files.
"""
import hashlib
import io
import json
from pathlib import Path
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
RID = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
ref = json.loads(Path(__file__).with_name('references.json').read_text())
for model in ('light', 'heavy'):
    record = ref[model]
    blob = urllib.request.urlopen(record['url'], timeout=60).read()
    digest = hashlib.sha256(blob).hexdigest()
    assert digest == record['sha256'], (model, 'upstream bytes changed', digest)
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        rels = {e.attrib['Id']: e.attrib['Target'] for e in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
        sheets = {e.attrib['name']: rels[e.attrib[RID]] for e in ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', NS)}
        def cells(sheet):
            target = sheets[sheet]
            path = target.lstrip('/') if target.startswith('/') else 'xl/' + target
            return {e.attrib['r']: float(e.find('m:v', NS).text) for e in ET.fromstring(z.read(path)).findall('.//m:c', NS) if e.find('m:v', NS) is not None and e.attrib.get('t') not in ('s', 'str', 'b', 'e')}
        radial = cells('radial_dose')
        for row, values in zip(ref['rows'], record['radial_dose']):
            actual = [radial[f'{c}{row}'] for c in 'ABC']
            assert actual == values, (model, row, actual, values)
        if model == 'light':
            total = cells('TO Dose')
            for address, value in record['TO Dose'].items():
                assert total[address] == value, (address, total[address], value)
    print(f'{model}: SHA256 {digest}; radial_dose A/B/C 24/28/32/38 verified' + ('; TO Dose L30/Y30 verified' if model == 'light' else ''))
print('PASS: exact saved numeric values and workbook hashes match; no workbook saved.')
