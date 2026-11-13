"""Build six original Blender arcade counters with the shared original art kit."""
from pathlib import Path
core = Path(__file__).with_name('build-seven-zones.py')
exec(compile(core.read_text(encoding='utf-8').split('requested=sys.argv')[0], str(core), 'exec'), globals())
OUT = BASE / 'assets/production'
RUNTIME = BASE / 'assets/park'
build('arcade-booths')
