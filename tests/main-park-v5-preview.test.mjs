import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createMapPreviewServer } from '../tools/serve-main-park-v5.mjs';

test('both review bookmarks open the standalone map and cannot load the old world or its actors', async t => {
  const server = createMapPreviewServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const home = await (await fetch(origin + '/')).text();
  const bookmark = await (await fetch(origin + '/public/world-v1.html?room=CLASS507&review=1')).text();
  assert.equal(bookmark, home);
  assert.match(home, /src="\/src\/main-park-v5\/map\.js"/);
  for (const legacy of ['/src/world-v1/scene.js', '/api/world-v1', '/assets/world-v1/main-park-paths/paths.glb']) {
    assert.equal((await fetch(origin + legacy)).status, 404, legacy);
  }
  const module = await fetch(origin + '/src/main-park-v5/map.js');
  assert.equal(module.status, 200);
  assert.match(module.headers.get('content-type'), /javascript/);
});
