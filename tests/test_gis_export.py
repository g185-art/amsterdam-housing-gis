"""Behavioral tests for the public CLI, no QGIS or third-party packages required."""
import copy
import csv
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'scripts/export_student_housing.py'
SOURCE = ROOT / 'data/processed/student_housing_buildings.json'


class GISExportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name)

    def source(self):
        self.assertTrue(SOURCE.exists(), 'canonical building dataset must exist')
        return json.loads(SOURCE.read_text())

    def run_export(self, data=None, *options):
        source = SOURCE
        if data is not None:
            source = self.directory / 'source.json'
            source.write_text(json.dumps(data), encoding='utf-8')
        return subprocess.run([sys.executable, str(SCRIPT), '--source', str(source),
                               '--output-dir', str(self.directory / 'exports'), *options],
                              cwd=self.directory, capture_output=True, text=True)

    def output(self, name):
        return self.directory / 'exports' / name

    def test_generate_real_sites_with_geojson_longitude_first(self):
        result = self.run_export()
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(self.output('student_housing.geojson').read_text())
        self.assertEqual(data['type'], 'FeatureCollection')
        self.assertNotIn('crs', data)  # RFC 7946: no legacy CRS member
        self.assertEqual(len(data['features']), len(self.source()['buildings']))
        by_id = {f['id']: f for f in data['features']}
        self.assertEqual(by_id['domain-south-east']['geometry'],
                         {'type': 'Point', 'coordinates': [4.9578199, 52.2977721]})
        self.assertEqual(by_id['campus-diemen']['geometry']['coordinates'], [4.95737819, 52.32943687])
        for f in data['features']:
            self.assertEqual(f['id'], f['properties']['id'])
            self.assertNotIn('current_availability', f['properties'])
            source = next(b for b in self.source()['buildings'] if b['id'] == f['id'])
            self.assertEqual(f['properties']['rent_min'], source['rent_min'])
            self.assertEqual(f['properties']['rent_max'], source['rent_max'])
            self.assertEqual(f['properties']['room_types'], source['room_types'])
            self.assertEqual(f['properties']['is_sample'], False)

    def test_null_geometry_is_preserved_not_dropped_or_zero_filled(self):
        data = self.source()
        data['buildings'][0].update(latitude=None, longitude=None)
        result = self.run_export(data)
        self.assertEqual(result.returncode, 0, result.stderr)
        features = json.loads(self.output('student_housing.geojson').read_text())['features']
        self.assertEqual(len(features), len(data['buildings']))
        self.assertIsNone(next(f for f in features if f['id'] == data['buildings'][0]['id'])['geometry'])
        report = json.loads(self.output('validation_report.json').read_text())
        self.assertEqual(report['unlocated_count'], sum(r['latitude'] is None for r in data['buildings']))

    def test_invalid_coordinates_rejected(self):
        for lat, lon in [(4.957, 52.297), (91, 4.9), (52.3, None), (True, 4.9), ('52.3', 4.9), (float('nan'), 4.9), (float('inf'), 4.9)]:
            with self.subTest(lat=lat, lon=lon):
                data = self.source()
                data['buildings'][0].update(latitude=lat, longitude=lon)
                self.assertNotEqual(self.run_export(data).returncode, 0)
                self.assertFalse(self.output('student_housing.geojson').exists())

    def test_duplicate_identity_and_invalid_prices_rejected(self):
        data = self.source()
        data['buildings'].append(copy.deepcopy(data['buildings'][0]))
        self.assertNotEqual(self.run_export(data).returncode, 0)
        for low, high in [(-1, 2), (1200, 1000), (True, 2), ('500', 900)]:
            data = self.source()
            data['buildings'][0].update(rent_min=low, rent_max=high)
            self.assertNotEqual(self.run_export(data).returncode, 0)

    def test_csv_matches_feature_attributes_and_numeric_types(self):
        self.assertEqual(self.run_export().returncode, 0)
        with self.output('student_housing.csv').open(newline='', encoding='utf-8') as handle:
            rows = list(csv.DictReader(handle))
        self.assertEqual(len(rows), len(self.source()['buildings']))
        self.assertEqual(len({r['provider'] for r in rows}), 6)
        for row in rows:
            source = next(b for b in self.source()['buildings'] if b['id'] == row['id'])
            self.assertEqual(float(row['rent_min']) if row['rent_min'] else None, source['rent_min'])
            self.assertEqual(json.loads(row['room_types']) if row['room_types'] else None, source['room_types'])
        self.assertTrue(all(4 < float(r['longitude']) < 6 for r in rows if r['longitude']))
        with self.output('student_housing.csvt').open(newline='') as handle:
            types = next(csv.reader(handle))
        names = list(rows[0])
        self.assertEqual(len(types), len(names))
        for name in ['latitude', 'longitude', 'rent_min', 'rent_max']:
            self.assertEqual(types[names.index(name)], 'Real')

    def test_deterministic_regeneration_check_and_drift(self):
        self.assertEqual(self.run_export().returncode, 0)
        first = {p.name: p.read_bytes() for p in self.output('').iterdir()}
        self.assertEqual(self.run_export().returncode, 0)
        self.assertEqual(first, {p.name: p.read_bytes() for p in self.output('').iterdir()})
        self.assertEqual(self.run_export(None, '--check').returncode, 0)
        self.output('student_housing.geojson').write_text('{}')
        self.assertNotEqual(self.run_export(None, '--check').returncode, 0)
        self.assertEqual(self.output('student_housing.geojson').read_text(), '{}')

    def test_invalid_input_does_not_overwrite_last_good_exports(self):
        self.assertEqual(self.run_export().returncode, 0)
        before = self.output('student_housing.geojson').read_bytes()
        data = self.source()
        data['buildings'][0]['latitude'] = 100
        self.assertNotEqual(self.run_export(data).returncode, 0)
        self.assertEqual(before, self.output('student_housing.geojson').read_bytes())

    def test_coordinates_match_retained_source_evidence(self):
        for record in self.source()['buildings']:
            if record['latitude'] is None:
                continue
            evidence = json.loads((ROOT / record['coordinate_evidence_file']).read_text())
            if record['location_precision'] == 'provider_map_pin':
                from urllib.parse import parse_qs, urlparse
                self.assertEqual(evidence['precision'], 'provider_map_pin')
                self.assertEqual(evidence['id'], record['coordinate_record_id'])
                self.assertEqual(evidence['property_id'], record['id'])
                self.assertEqual(evidence['source_url'], record['coordinate_source'])
                self.assertEqual(evidence['checked_at'], record['verified_at'])
                self.assertEqual([evidence['latitude'], evidence['longitude']], [record['latitude'], record['longitude']])
                map_point = parse_qs(urlparse(evidence['map_url']).query)['query'][0]
                self.assertEqual(list(map(float, map_point.split(','))), [record['latitude'], record['longitude']])
                self.assertIsNone(record['coordinate_matched_address'])  # never label provider pins as BAG address matches
                continue
            matches = [r for r in evidence['response']['docs'] if r['id'] == record['coordinate_record_id']]
            self.assertEqual(len(matches), 1)
            match = matches[0]
            lon, lat = map(float, match['centroide_ll'][6:-1].split())
            self.assertEqual([record['longitude'], record['latitude']], [lon, lat])
            self.assertEqual(match['weergavenaam'], record['coordinate_matched_address'])
            self.assertIn(str(match['huisnummer']), record['coordinate_matched_address'])
            self.assertEqual(record['city'], match['woonplaatsnaam'])

    def test_default_source_and_check_work_from_other_directory(self):
        result = subprocess.run([sys.executable, str(SCRIPT), '--output-dir',
                                 str(self.directory / 'exports')], cwd=self.directory,
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(self.output('student_housing.geojson').exists())

    def test_schema_and_dynamic_fields_are_not_silently_accepted(self):
        for modify in [lambda d: d.update(crs='EPSG:3857'),
                       lambda d: d.update(schema_version=2),
                       lambda d: d['buildings'][0].update(current_availability=True),
                       lambda d: d['buildings'][0].update(student_only='yes'),
                       lambda d: d['buildings'][0].update(building_id='wrong'),
                       lambda d: d['buildings'][0].update(status='available'),
                       lambda d: d['buildings'][0].update(source_checked_at=None),
                       lambda d: d['buildings'][0].update(monitor_supported=True),
                       lambda d: d['buildings'][0].update(provider_url='javascript:alert(1)')]:
            data = self.source()
            modify(data)
            self.assertNotEqual(self.run_export(data).returncode, 0)


if __name__ == '__main__':
    unittest.main()
