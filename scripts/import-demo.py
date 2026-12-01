"""Package authenticated recorded results for a buildless GitHub Pages demo.

Run with Python 3.11+: python scripts/import-demo.py --source EXPORT --figure FIGURE
No model, GPU, Python package installation or live inference is needed.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
MODES = ('fixed_32', 'adaptive', 'native_default_10', 'fixed_4')
LABELS = {'fixed_32': 'Fixed 32', 'adaptive': 'Adaptive',
          'native_default_10': 'Native 10', 'fixed_4': 'Fixed 4'}


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + '\n', encoding='utf-8')


def package(source, figure):
    source = source.resolve()
    inventory = read(source / 'SHA256.json')
    for name, expected in inventory.items():
        path = (source / name).resolve()
        if not path.is_relative_to(source) or digest(path) != expected:
            raise ValueError(f'Export file identity mismatch: {name}')
    benchmark = read(source / 'evidence/native_benchmark.json')
    metrics = read(source / 'evidence/comparison.json')
    if benchmark['identity']['status'] != 'complete':
        raise ValueError('Incomplete generation run')
    output = ROOT / 'data/demo.json'
    if output.exists():
        raise ValueError('This snapshot is already packaged; use a fresh checkout for replacement')
    rows = {(r['prompt_id'], r['seed'], r['mode']): r for r in benchmark['summary']}
    measurements = {(r['prompt_id'], r['seed'], r['mode']): r for r in metrics}
    cases = []
    for case in benchmark['identity']['cases']:
        policies = []
        for mode in MODES:
            key = case['prompt_id'], case['seed'], mode
            row, measurement = rows[key], measurements[key]
            if row['quality_pass'] is not None or measurement['human_quality'] is not None:
                raise ValueError('This demo snapshot must preserve unreviewed full-policy outcomes')
            if (len(row['nfe_per_patch']) != row['num_patches']
                    or sum(row['nfe_per_patch']) != row['emitted_nfe']):
                raise ValueError('Patch budget accounting mismatch')
            if mode in ('native_default_10', 'fixed_4'):
                budget = 10 if mode == 'native_default_10' else 4
                if (row['nfe_per_patch'] != [budget] * row['num_patches']
                        or row['physical_velocity_evaluations'] != row['emitted_nfe']):
                    raise ValueError('Native physical evaluations mismatch')
            name = row['audio_sha256'] + '.wav'
            dest = ROOT / 'assets/audio' / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not dest.exists():
                shutil.copyfile(source / 'audio' / name, dest)
            decisions = []
            for item in row.get('decisions', []):
                decisions.append({'patchIndex': item['patch_index'], 'nfe': item['nfe'],
                                  'scores': {str(n): item['pass_probabilities'][str(n)] for n in (4, 8, 16, 32)},
                                  'outsideRange': item['outside_training_feature_range'],
                                  'reason': item['reason']})
            if mode == 'adaptive' and ([d['nfe'] for d in decisions] != row['nfe_per_patch']
                    or [d['patchIndex'] for d in decisions] != list(range(row['num_patches']))):
                raise ValueError('Adaptive decisions do not match execution')
            policies.append({'id': mode, 'label': LABELS[mode], 'audio': 'assets/audio/' + name,
                             'waveformSha256': row['audio_sha256'], 'fileSha256': digest(dest),
                             'patches': row['num_patches'], 'duration': row['audio_s'],
                             'evaluations': row['emitted_nfe'], 'schedule': row['nfe_per_patch'],
                             'switches': row['within_utterance_budget_switches'],
                             'wer': measurement['asr_wer'], 'naturalness': measurement['naturalness'],
                             'humanQuality': None, 'decisions': decisions})
        cases.append({'id': f"{case['prompt_id']}-{case['seed']}", 'promptId': case['prompt_id'],
                      'seed': case['seed'], 'text': case['text'],
                      'group': 'Frozen unseen prompt' if case['prompt_id'].startswith('state-holdout-') else 'Development prompt',
                      'policies': policies})
    if len(cases) != 10 or len(rows) != 40:
        raise ValueError('Expected the ten-case, forty-recording snapshot')
    dest = ROOT / 'assets/figures/reviewed-patch-failure.png'
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(figure, dest)
    reports = ROOT / 'assets/reports'
    reports.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source / 'NATIVE_COMPARISON.pdf', reports / 'demo-comparison.pdf')
    shutil.copyfile(source / 'native_comparison.csv', reports / 'all-comparisons.csv')
    model = {'inputs': 10, 'members': 3, 'architecture': [10, 64, 32, 9],
             'supportedBudgets': [4, 8, 16, 32], 'threshold': .95, 'calibrated': False,
             'modelSha256': '9c40f2e57c2e3cf7beecfab1fdc2deae6fa74bf56ca82d8c033c085aae50a9db',
             'checkpoint': benchmark['identity']['checkpoint_id'], 'precision': benchmark['identity']['precision']}
    write(output, {'schema': 'watai-recorded-demo-v1', 'snapshot': '2026-11-30',
                   'patchSeconds': .16, 'defaultCase': 'p004-42', 'model': model, 'cases': cases})
    write(ROOT / 'data/provenance.json', {
        'scope': 'Recorded research comparisons, not live TTS or approved full-policy quality labels',
        'sourceRepository': 'Adaptive-Compute-For-TTS/main',
        'sourceCommit': 'd35bcc30c1f12485f3524a7a0b28d2ea06a15b10',
        'sourceExportManifestSha256': digest(source / 'SHA256.json'),
        'sourceBenchmarkSha256': digest(source / 'evidence/native_benchmark.json'),
        'sourceMeasurementsSha256': digest(source / 'evidence/comparison.json'),
        'model': model, 'fullPolicyHumanLabels': 0,
        'diagnosticFigure': {'path': 'assets/figures/reviewed-patch-failure.png', 'sha256': digest(dest),
                            'promptId': 'p001', 'seed': 43, 'patchIndex': 0, 'candidateNfe': 8,
                            'humanVerdict': 'Fail', 'reviewNote': 'Weird sound',
                            'protocol': 'rababb-human-listening-initial-test-v1',
                            'scope': 'Original isolated one-patch intervention; other patches use32. Not a verdict on the new adaptive recordings.'},
        'assets': {f.relative_to(ROOT).as_posix(): digest(f) for f in sorted((ROOT / 'assets').rglob('*')) if f.is_file()}})
    print(json.dumps({'cases': len(cases), 'policyRecordings': len(rows),
                      'uniqueAudioFiles': len(list((ROOT / 'assets/audio').glob('*.wav'))),
                      'diagnosticFigures': 1, 'newHumanLabels': 0}, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--figure', type=Path, required=True)
    args = parser.parse_args()
    package(args.source, args.figure)
