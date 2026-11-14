"""Freeze explicitly viewed H model candidates, never alter F/G masters.

This records technical integration eligibility separately from original-work
fidelity or user acceptance. It does not register assets in the game.
"""
from pathlib import Path
import hashlib, json

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'assets/production/world-v1/cast-detail-h'


def read(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def write(path, data):
    Path(path).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


REVIEWS = {
    'forest-noface-02': {
        'id': 'noface',
        'previousActuallyViewedRevision': 'forest-noface-01',
        'reworkAfterActualSourceViews': [
            'Reconstructed a continuous round crown instead of the pointed cap visible in revision 01.',
            'Moved the real mask/cowl junction 55 mm back to reduce its visor-like side projection.',
            'Widened real palms/fingers and extended finger/thumb geometry with corresponding native bone locations.',
        ],
        'actuallyObserved': [
            'Front, back and side show a continuous dark three-dimensional wraith mass, without the former pleated dress silhouette.',
            'Face view shows actual dark eye/mouth cavities, clear purple markings and a matte non-emissive white mask.',
            'Native offer view shows the ticket held by the extended right fingers; both arms have continuous emergence from the body.',
        ],
        'remaining': [
            'The mask-to-cowl side thickness remains stronger than the restrained flat graphic transition in the official film still.',
            'The opaque runtime mantle does not reproduce all of the film character\'s variable spectral transparency.',
            'This is a source-reviewed fan interpretation; full original-character fidelity and in-game contact/camera validation are not accepted by the user.',
        ],
    },
    'forest-nyanko-04': {
        'id': 'nyanko',
        'previousActuallyViewedRevision': 'forest-nyanko-02',
        'reworkAfterActualSourceViews': [
            'Lowered and swept the actual short curled tail and its three native tail bones away from the former high-flank position.',
            'Widened the visible sleepy eye aperture while retaining real pupil and eyelid geometry.',
            'Rounded the back orange patch boundary rather than leaving the straight cutoff visible in revision 02.',
            'Replaced the crushing downward feed motion with a shallow nibble and small neck lift, retaining the original 2-second semantic clip and live mouth socket.',
        ],
        'actuallyObserved': [
            'Front/face show the actual calico coat, white muzzle, restrained sleepy pupils, pink conchae and red collar with a gold bell.',
            'Side/back show four connected paw roots and the low short curled tail; the body has continuous volume rather than separate intersecting leg primitives.',
            'The native interact image shows the treat at the mouth and the lower chin clear of the collar, correcting the compressed-neck pose seen in revision 02.',
        ],
        'remaining': [
            'The walking quadruped is taller and longer in side profile than the official seated maneki-neko drawing; a faithful sitting/rest silhouette remains to be refined.',
            'Small white cheek attachments are still apparent in the side/three-quarter source view and need a further continuous-surface cleanup.',
            'The sleepy eyes and outline still read as a stylized three-dimensional fan model; original-character fidelity has not been accepted.',
            'Live player-hand/treat contact and actual scene lighting must be checked after parent integration.',
        ],
    },
}


def main():
    entries = []
    for batch, review in REVIEWS.items():
        folder = BASE / batch
        layout = read(folder / 'layout.json')
        geometry = read(folder / 'geometry-verification.json')
        assert geometry['passed']
        assert sha(ROOT / layout['source']) == layout['sourceSha256'] == geometry['sourceSha256']
        assert sha(ROOT / layout['runtime']) == layout['runtimeSha256'] == geometry['runtimeSha256']
        views = read(folder / 'render-index.json')['records']
        assert len(views) == 5
        assert all(v['sourceSha256'] == layout['sourceSha256'] and sha(ROOT / v['path']) == v['sha256'] for v in views)
        record = geometry['records'][0]
        status = {
            **review,
            'status': 'agent-source-reviewed-integration-candidate',
            'sourceReviewedByAgent': True,
            'actualViewsReviewed': views,
            'source': layout['source'],
            'sourceSha256': layout['sourceSha256'],
            'runtime': layout['runtime'],
            'runtimeSha256': layout['runtimeSha256'],
            'integrationEligible': True,
            'originalFidelityAccepted': False,
            'userApproved': False,
            'runtimeIntegrated': False,
            'scope': 'Actual source images and CPU GLB contract reviewed. Parent may integrate this model for live inspection; this does not certify final original-character fidelity.',
        }
        write(folder / 'source-review.json', status)
        layout.update({
            'reviewStatus': status['status'], 'sourceReviewedByAgent': True,
            'integrationEligible': True, 'originalFidelityAccepted': False,
            'userApproved': False, 'runtimeIntegrated': False,
        })
        layout['sourceReview'] = (folder / 'source-review.json').relative_to(ROOT).as_posix()
        for row in layout['characters']:
            row['remaining'] = review['remaining']
            row['sourceReviewedByAgent'] = True
            row['userApproved'] = False
            row['runtimeIntegrated'] = False
        write(folder / 'layout.json', layout)
        # Older G builders emit an intermediate raw GLB hash before the H-only
        # derivative. Make the delivered report refer to the actual final file.
        report = read(folder / 'report.json')
        report['runtimeSha256'] = layout['runtimeSha256']
        report['runtimeBytes'] = geometry['runtimeBytes']
        if layout.get('runtimeOptimization'):
            report['runtimeOptimization'] = layout['runtimeOptimization']
        report['runtimeHeroTriangles'] = record['triangles']
        report['sourceReview'] = layout['sourceReview']
        write(folder / 'report.json', report)
        entries.append({
            'id': batch, 'layout': (folder / 'layout.json').relative_to(ROOT).as_posix(),
            'assetId': layout['id'], 'characterIds': [review['id']],
            'source': layout['source'], 'sourceSha256': layout['sourceSha256'],
            'runtime': layout['runtime'], 'runtimeSha256': layout['runtimeSha256'],
            'runtimeBytes': geometry['runtimeBytes'], 'boundsGame': record['boundsGame'],
            'nativeClips': record['clips'], 'meshes': record['meshes'],
            'triangles': record['triangles'], 'sourceReview': layout['sourceReview'],
            'sourceVisualReview': 'passed-by-agent-user-unapproved',
            'sourceReviewedByAgent': True, 'integrationEligible': True,
            'originalFidelityAccepted': False, 'userApproved': False,
            'runtimeIntegrated': False,
        })
    worklist = read(BASE / 'forest-h-worklist.json')
    eligible = {i: e for e in entries for i in e['characterIds']}
    for row in worklist['work']:
        if row['id'] in eligible:
            row['HStatus'] = 'agent-source-reviewed-integration-candidate'
            row['selectedHBatch'] = eligible[row['id']]['id']
            row['integrationEligible'] = True
        elif row['id'] == 'hagrid':
            row['HStatus'] = 'H03-film-reference-sculpt-awaiting-source-view'
            row['selectedHBatch'] = 'forest-hagrid-03'
            row['integrationEligible'] = False
    worklist['selectedSourceCandidates'] = [e['id'] for e in entries] + ['forest-hagrid-03']
    worklist['userApproved'] = False
    write(BASE / 'forest-h-worklist.json', worklist)
    index = {
        'schemaVersion': 1, 'owner': 'forest', 'requestedCount': 46,
        'batches': entries, 'integrationCandidateCount': len(eligible),
        'userApprovedCount': 0, 'originalFidelityAcceptedCount': 0,
        'pendingCharacterIds': [r['id'] for r in worklist['work'] if r['id'] not in eligible],
        'scope': 'Only explicitly source-reviewed H revisions listed here may be selected. Preserve original service home/path/dialogue/quest metadata. Do not auto-add other H or G drafts.',
        'runtimeIntegrated': False, 'userApproved': False,
    }
    write(BASE / 'forest-index.json', index)
    write(BASE / 'forest-h-ready.json', index)
    print(json.dumps({'integrationCandidates': sorted(eligible), 'pending': len(index['pendingCharacterIds']), 'userApproved': False}))


if __name__ == '__main__':
    main()
