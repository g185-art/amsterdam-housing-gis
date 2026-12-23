#!/usr/bin/env python3
"""Build portable QGIS/web data, without QGIS, network access or Python packages.

Source: versioned building JSON. Output: RFC 7946 GeoJSON, CSV, CSVT, validation
report. Validation precedes writes; --check detects drift without changing files.
"""
import argparse
import csv
from datetime import date
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = ROOT / 'data/processed/student_housing_buildings.json'
DEFAULT_OUTPUT = ROOT / 'gis/exports'
PACKAGED = ROOT / 'outputs/Amsterdam-Housing-Watch/gis/exports/student_housing.geojson'
FIELDS = (
    'id', 'name', 'provider', 'address', 'latitude', 'longitude', 'room_type',
    'rent_min', 'rent_max', 'provider_url', 'city', 'country', 'location_precision',
    'address_source', 'coordinate_source', 'coordinate_record_id',
    'coordinate_evidence_file', 'verified_at', 'rent_source', 'rent_verified_at',
    'rent_note', 'is_sample',
    'building_id', 'postcode', 'housing_type', 'student_only', 'audience', 'eligibility',
    'status', 'opening_date', 'closing_date', 'official_url', 'source_url',
    'source_checked_at', 'monitor_supported', 'eligibility_source', 'status_source',
    'location_note', 'monitor_building_name', 'coordinate_matched_address',
    'allocation_mode', 'speed_sensitive', 'release_pattern', 'furnished_options',
    'private_bathroom', 'private_kitchen', 'application_url', 'allocation_source_url',
    'housing_source_url', 'rent_basis', 'service_cost_min', 'service_cost_max',
    'service_cost_note', 'room_types', 'eligibility_summary',
)
NUMBERS = {'latitude', 'longitude', 'rent_min', 'rent_max', 'service_cost_min', 'service_cost_max'}
REQUIRED_TEXT = {'id', 'name', 'provider', 'provider_url', 'city', 'country', 'location_precision'}


def reject_constant(value):
    raise ValueError('Non-finite JSON number: ' + value)


def load_source(source):
    return json.loads(source.read_text(encoding='utf-8'), parse_constant=reject_constant)


def validate(dataset):
    if not isinstance(dataset, dict) or set(dataset) != {'schema_version', 'name', 'crs', 'geometry_type', 'buildings'}:
        raise ValueError('Invalid dataset envelope')
    if type(dataset['schema_version']) is not int or dataset['schema_version'] != 1:
        raise ValueError('Unsupported schema_version')
    if dataset['crs'] != 'EPSG:4326' or dataset['geometry_type'] != 'Point':
        raise ValueError('Dataset must use WGS 84 / EPSG:4326 Point')
    if not isinstance(dataset['name'], str) or not dataset['name'].strip():
        raise ValueError('Dataset name required')
    if not isinstance(dataset['buildings'], list):
        raise ValueError('buildings must be an array')
    identities = set()
    for record in dataset['buildings']:
        if not isinstance(record, dict) or set(record) != set(FIELDS):
            raise ValueError('Building fields missing or unexpected; dynamic fields belong in observations')
        for field in FIELDS:
            value = record[field]
            if field in NUMBERS:
                if value is not None and (type(value) not in (int, float) or not math.isfinite(value)):
                    raise ValueError(f'{field} must be a finite number or null')
            elif field == 'room_types':
                if value is not None:
                    if not isinstance(value, list):
                        raise ValueError('room_types must be an array or null')
                    seen_types = set()
                    for room in value:
                        if not isinstance(room, dict) or not room.get('id') or room['id'] in seen_types or room.get('building_id') != record['id']:
                            raise ValueError('Invalid or duplicate room type identity')
                        seen_types.add(room['id'])
                        if not room.get('source_url', '').startswith('https://') or not room.get('source_checked_at'):
                            raise ValueError('Room types require source evidence')
                        for number in ['size_m2', 'size_min_m2', 'size_max_m2', 'rent_min', 'rent_max', 'capacity']:
                            v = room.get(number)
                            if v is not None and (type(v) not in (int, float) or not math.isfinite(v) or v < 0):
                                raise ValueError('Invalid room type ' + number)
            elif field in {'private_bathroom', 'private_kitchen'}:
                if value is not None and type(value) is not bool:
                    raise ValueError(field + ' must be boolean or null')
            elif field in {'is_sample', 'student_only', 'monitor_supported'}:
                if type(value) is not bool and not (field == 'student_only' and value is None):
                    raise ValueError(field + ' must be boolean (student_only may be null)')
            elif value is not None and (not isinstance(value, str) or not value.strip()):
                raise ValueError(f'{field} must be nonempty text or null')
            if field in REQUIRED_TEXT and value is None:
                raise ValueError(f'{field} is required')
        identity = record['id']
        if not re.fullmatch(r'[a-z][a-z0-9-]*', identity) or identity in identities:
            raise ValueError('Invalid or duplicate building id: ' + identity)
        identities.add(identity)
        if record['building_id'] != identity:
            raise ValueError('building_id must equal stable id')
        if record['status'] not in {None, 'active', 'coming_soon', 'closing', 'inactive'}:
            raise ValueError('Invalid lifecycle status')
        if not record['source_url'] or not record['source_checked_at']:
            raise ValueError('Building source and checked date required')
        if record['student_only'] is not None and not record['eligibility_source']:
            raise ValueError('Eligibility classification requires source')
        if record['status'] is not None and not record['status_source']:
            raise ValueError('Status requires source')
        if record['monitor_supported'] and identity not in {'domain-diemen', 'domain-south-east', 'xior-karspeldreef', 'xior-naritaweg', 'se-minervahaven'}:
            raise ValueError('New monitoring is not configured')
        if record['monitor_supported'] != bool(record['monitor_building_name']):
            raise ValueError('Monitor binding must be explicit')
        if not re.fullmatch(r'[a-z][a-z0-9-]*', record['provider']):
            raise ValueError('Invalid provider id')
        if record['country'] != 'NL':
            raise ValueError('Phase 1 dataset covers Netherlands only')
        if record['location_precision'] not in {'property_contact_address', 'building', 'official_address_reference', 'provider_map_pin', 'unknown'}:
            raise ValueError('Unknown location_precision')
        for field in ['provider_url', 'address_source', 'rent_source', 'official_url', 'source_url', 'eligibility_source', 'status_source']:
            value = record[field]
            if value is not None:
                parsed = urlparse(value)
                if parsed.scheme != 'https' or not parsed.netloc or parsed.username or parsed.password:
                    raise ValueError(field + ' must be an HTTPS URL without credentials')
        for field in ['verified_at', 'rent_verified_at', 'source_checked_at', 'opening_date', 'closing_date']:
            if record[field] is not None:
                if date.fromisoformat(record[field]).isoformat() != record[field]:
                    raise ValueError('Invalid ISO date: ' + field)
        lat, lon = record['latitude'], record['longitude']
        if (lat is None) != (lon is None):
            raise ValueError('Coordinates require both latitude and longitude or both null')
        if lat is not None:
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                raise ValueError('Coordinates outside WGS84 limits')
            # Regional plausibility guard, not a distance/accessibility analysis.
            if not (52.0 <= lat <= 52.7 and 4.4 <= lon <= 5.4):
                raise ValueError('Point outside Amsterdam study region; check swapped axes')
            if not record['is_sample'] and not all(record[k] for k in
                    ['coordinate_source', 'coordinate_record_id', 'coordinate_evidence_file', 'verified_at']):
                raise ValueError('Real coordinates require recorded provenance')
            if record['location_precision'] == 'provider_map_pin':
                parsed = urlparse(record['coordinate_source'] or '')
                if parsed.scheme != 'https' or not parsed.netloc or parsed.username or parsed.password:
                    raise ValueError('Provider map pin requires an HTTPS source URL')
                if record['coordinate_matched_address'] is not None:
                    raise ValueError('Provider map pin is not an address match')
        low, high = record['rent_min'], record['rent_max']
        if any(v is not None and v < 0 for v in (low, high)):
            raise ValueError('Rent must not be negative')
        if low is not None and high is not None and low > high:
            raise ValueError('rent_min exceeds rent_max')
        if (low is not None or high is not None) and not record['is_sample']:
            if not record['rent_source'] or not record['rent_verified_at']:
                raise ValueError('Real rent references require a source and date')
    return dataset


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + '\n').encode('utf-8')


def build_outputs(dataset):
    validate(dataset)
    rows = sorted(dataset['buildings'], key=lambda r: r['id'])
    features = []
    for row in rows:
        geometry = None if row['latitude'] is None else {
            'type': 'Point', 'coordinates': [row['longitude'], row['latitude']]}
        features.append({'type': 'Feature', 'id': row['id'], 'geometry': geometry,
                         'properties': {field: row[field] for field in FIELDS}})
    geojson = {'type': 'FeatureCollection', 'features': features}
    csv_text = io.StringIO(newline='')
    writer = csv.DictWriter(csv_text, fieldnames=FIELDS, lineterminator='\n')
    writer.writeheader()
    for row in rows:
        writer.writerow({k: int(v) if type(v) is bool else json.dumps(v, ensure_ascii=False) if isinstance(v, list) else v for k, v in row.items()})
    csvt_text = io.StringIO(newline='')
    csv.writer(csvt_text, quoting=csv.QUOTE_ALL, lineterminator='\n').writerow([
        'Real' if field in NUMBERS else 'Integer' if field in {'is_sample', 'student_only', 'monitor_supported', 'private_bathroom', 'private_kitchen'}
        else 'Date' if field in {'verified_at', 'rent_verified_at', 'source_checked_at', 'opening_date', 'closing_date'} else 'String' for field in FIELDS])
    outputs = {'student_housing.geojson': json_bytes(geojson),
               'student_housing.csv': csv_text.getvalue().encode('utf-8'),
               'student_housing.csvt': csvt_text.getvalue().encode('utf-8')}
    report = {'schema_version': 1, 'dataset': dataset['name'], 'crs': 'EPSG:4326',
              'geojson_coordinate_order': ['longitude', 'latitude'],
              'feature_count': len(rows), 'located_count': sum(f['geometry'] is not None for f in features),
              'unlocated_count': sum(f['geometry'] is None for f in features),
              'sample_count': sum(r['is_sample'] for r in rows),
              'missing_rent_count': sum(r['rent_min'] is None and r['rent_max'] is None for r in rows),
              'source_sha256': hashlib.sha256(json_bytes(dataset)).hexdigest(),
              'output_sha256': {name: hashlib.sha256(content).hexdigest() for name, content in outputs.items()},
              'notes': ['Static property/contact points; not unit inventory or current availability.',
                        'No network queries or current-price claims during generation.',
                        'Null coordinates keep a non-spatial feature; null prices are not zero.']}
    outputs['validation_report.json'] = json_bytes(report)
    return outputs


def export(source, output_dir, check=False):
    outputs = build_outputs(load_source(source))
    if check:
        drift = [name for name, content in outputs.items()
                 if not (output_dir / name).is_file() or (output_dir / name).read_bytes() != content]
        if drift:
            raise ValueError('Missing or stale exports: ' + ', '.join(drift))
        return outputs
    output_dir.mkdir(parents=True, exist_ok=True)
    # Validate/serialize all before writing, stage all files, then replace each.
    # Atomic per file; not a multi-file database transaction.
    with tempfile.TemporaryDirectory(prefix='.housing-export-', dir=output_dir) as temporary:
        staged = Path(temporary)
        for name, content in outputs.items():
            (staged / name).write_bytes(content)
        for name in outputs:
            os.replace(staged / name, output_dir / name)
    return outputs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=DEFAULT_SOURCE)
    parser.add_argument('--output-dir', type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument('--check', action='store_true', help='Validate reproducibility without writing')
    args = parser.parse_args()
    try:
        outputs = export(args.source, args.output_dir, args.check)
        # Only canonical/default export synchronizes the Chrome package.
        if args.source.resolve() == DEFAULT_SOURCE.resolve() and args.output_dir.resolve() == DEFAULT_OUTPUT.resolve():
            content = outputs['student_housing.geojson']
            if args.check:
                if not PACKAGED.is_file() or PACKAGED.read_bytes() != content:
                    raise ValueError('Packaged GeoJSON is missing or stale')
            else:
                PACKAGED.parent.mkdir(parents=True, exist_ok=True)
                with tempfile.NamedTemporaryFile(dir=PACKAGED.parent, delete=False) as handle:
                    handle.write(content)
                    temporary = handle.name
                os.replace(temporary, PACKAGED)
    except (ValueError, OSError, TypeError) as error:
        print('GIS export failed: ' + str(error), file=sys.stderr)
        return 1
    report = json.loads(outputs['validation_report.json'])
    print(f"{'Checked' if args.check else 'Generated'} {report['feature_count']} features "
          f"({report['located_count']} Points, {report['unlocated_count']} unlocated); "
          'WGS84 [longitude, latitude]')
    return 0


if __name__ == '__main__':
    sys.exit(main())
