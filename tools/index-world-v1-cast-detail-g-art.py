"""Select explicit G candidates; export, inspection and acceptance are separate."""
from pathlib import Path
import json
import hashlib

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'assets/production/world-v1/cast-detail-g'
# No directory scan, and exactly one active Sally source.
CURRENT = [('art-nightmare-coco-14', {'sally'}), ('art-kitaro-natsume-09', set()),
           ('art-chinese-11', set()), ('art-jjk-02', set()), ('art-academy-10', set()),
           ('art-coco-coraline-09', set()), ('art-sally-wardrobe-03', set())]

def read(p):
    return json.loads(p.read_text(encoding='utf8'))

def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def write(p, value):
    p.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf8')

assignment = read(BASE / 'assignment.json')['characters']
requested = {r['id'] for r in assignment}
assert len(assignment) == len(requested) == 54
batches, produced, files = [], {}, {}

def select_file(relative, kind, expected=None):
    p = ROOT / relative
    assert p.is_file(), relative
    digest = sha(p)
    assert expected is None or digest == expected, relative + ' changed after export'
    files[relative] = {'path': relative, 'kind': kind, 'sha256': digest, 'bytes': p.stat().st_size}

for folder, excluded in CURRENT:
    directory = BASE / folder
    p = directory / 'layout.json'
    layout = read(p)
    select_file(layout['source'], 'editable-source', layout['sourceSha256'])
    select_file(layout['runtime'], 'runtime-library', layout['runtimeSha256'])
    if excluded:
        layout = {**layout, 'characters': [r for r in layout['characters'] if r['id'] not in excluded],
                  'excludedByActiveSelection': sorted(excluded),
                  'selectionScope': 'Metadata-only selection. Full editable source/library preserved.'}
        p = directory / 'active-layout.json'
        write(p, layout)
    select_file(p.relative_to(ROOT).as_posix(), 'active-layout')
    for image in layout.get('pbrImages', []):
        select_file(image, 'pbr-texture')
    embedded_pbr = directory / 'runtime-pbr-manifest.json'
    if embedded_pbr.exists():
        pbr = read(embedded_pbr)
        assert pbr['runtimeSha256'] == layout['runtimeSha256']
        select_file(embedded_pbr.relative_to(ROOT).as_posix(), 'embedded-pbr-manifest')
        for image in pbr['images']:
            select_file(image['path'], 'exact-embedded-pbr-texture', image['sha256'])
    select_file((directory / 'model-delta.json').relative_to(ROOT).as_posix(), 'actual-model-change-record')
    verification_path = directory / 'art-geometry-verification.json'
    if verification_path.exists():
        select_file(verification_path.relative_to(ROOT).as_posix(), 'geometry-and-animation-verification')
    render_index = directory / 'render-index.json'
    views = read(render_index).get('records', []) if render_index.exists() else []
    reviewpath = directory / 'author-review.json'
    review = read(reviewpath) if reviewpath.exists() else {}
    reviewed_source = review.get('sourceSha256') == layout['sourceSha256']
    if reviewed_source:
        select_file(reviewpath.relative_to(ROOT).as_posix(), 'author-visual-observations')
    rows = []
    for actor in layout['characters']:
        id = actor['id']
        assert id in requested and id not in produced, 'Duplicate/unassigned character: ' + id
        rs = [v for v in views if v['id'] == id and v.get('sourceSha256') == layout['sourceSha256']
              and v.get('actualBlenderRender') is True and (ROOT / v['path']).is_file()
              and sha(ROOT / v['path']) == v['sha256']]
        author = review.get('characters', {}).get(id, {}) if reviewed_source else {}
        seen = set(author.get('inspectedViews', [])) & {v['view'] for v in rs}
        source_reviewed = {'front', 'back', 'profile', 'face'}.issubset(seen)
        fatal = author.get('fatalIssues', [])
        record = {'id': id, 'name': actor['name'], 'nativeClips': actor['clips'], 'views': rs,
                  'sourceReviewed': source_reviewed, 'inspectedViews': sorted(seen),
                  'visualStatus': 'fatal-issue' if fatal else ('author-inspected-unaccepted' if source_reviewed else 'review-pending'),
                  'fatalIssues': fatal, 'originalLikenessAccepted': False,
                  'sourceRevision': layout['id'],
                  'status': 'G-source-inspected-unaccepted' if source_reviewed else 'G-geometry-exported-review-pending',
                  'specificRevision': actor['modelChanges'],
                  'remaining': author.get('remaining', actor['remaining']), 'userApproved': False}
        if id == 'sally':
            record['priorRevisionDefect'] = {
                'sourceRevision': 'parade-cast-g-sally-wardrobe-02', 'status': 'visually-rejected',
                'defect': 'Blue leg skin protrudes through undersized boot shafts and lower stocking in actual front/back/greet renders.',
                'currentCorrection': '03 fits shells and weights to the actual leg. Exported, not visually inspected; resolution remains unconfirmed.'}
        rows.append(record)
        produced[id] = record
        for view in rs:
            select_file(view['path'], 'actual-source-render', view['sha256'])
    complete = all(r['sourceReviewed'] and not r['fatalIssues'] for r in rows)
    batches.append({'id': layout['id'], 'layout': p.relative_to(ROOT).as_posix(),
                    'source': layout['source'], 'sourceSha256': layout['sourceSha256'],
                    'runtime': layout['runtime'], 'runtimeSha256': layout['runtimeSha256'],
                    'characterAssetIds': [layout['id']], 'characterIds': [r['id'] for r in rows],
                    'characters': rows, 'loadable': True, 'available': complete,
                    'geometryVerification': verification_path.relative_to(ROOT).as_posix() if verification_path.exists() else None,
                    'sourceVisualReview': review.get('scope', 'pending') if reviewed_source else 'pending',
                    'reviewStatus': 'Structural candidates; original-work refinement unaccepted.', 'userApproved': False})

assert set(produced) == requested, 'All 54 requested IDs must be explicitly selected'
coverage = [{'id': r['id'], 'family': r['family'], 'sourceRevision': produced[r['id']]['sourceRevision'],
             'status': produced[r['id']]['status'], 'visualStatus': produced[r['id']]['visualStatus'],
             'userApproved': False} for r in assignment]
report = {'schemaVersion': 2, 'owner': 'art', 'requestedCount': 54, 'requestedIds': [r['id'] for r in assignment],
          'scope': 'Independent G candidates. Export, actual visual inspection and original-work acceptance are separate. Uninspected corrections are not visual successes.',
          'userApproved': False, 'producedUnique': len(produced),
          'sourceReviewed': sum(r['sourceReviewed'] for r in produced.values()),
          'visualReviewPending': [id for id, r in produced.items() if not r['sourceReviewed']],
          'fatalIssueIds': [id for id, r in produced.items() if r['fatalIssues']],
          'finalOriginalLikenessAccepted': 0,
          'characterSourcePreferences': {id: r['sourceRevision'] for id, r in produced.items()},
          'batches': batches, 'coverage': coverage, 'modellingNotStarted': [],
          'remaining': [{'id': id, 'reason': 'Original-work clothing, anatomical likeness, animation contact and user acceptance remain incomplete.',
                         'visualStatus': produced[id]['visualStatus']} for id in sorted(requested)]}
write(BASE / 'art-index.json', report)
write(BASE / 'art-selected-current-deliverables.json', {
    'schemaVersion': 1, 'owner': 'art', 'selectedCharacters': 54,
    'uniqueCharacterSelection': report['characterSourcePreferences'],
    'selectionPolicy': 'Explicit sources only, no old-draft glob. Mother library retains inactive Sally; active metadata excludes her.',
    'files': sorted(files.values(), key=lambda r: (r['kind'], r['path'])),
    'sourceReviewed': report['sourceReviewed'], 'visualReviewPending': report['visualReviewPending'],
    'fatalIssueIds': report['fatalIssueIds'], 'originalLikenessAccepted': 0, 'userApproved': False})
print(json.dumps({'produced': len(produced), 'sourceReviewed': report['sourceReviewed'],
                  'pending': len(report['visualReviewPending']), 'fatal': len(report['fatalIssueIds']),
                  'selectedFiles': len(files), 'remaining': len(report['remaining'])}))
