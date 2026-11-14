import fs from 'node:fs';
const id=process.argv[2]??'main-street-curios';
const w=JSON.parse(fs.readFileSync('assets/world-v1/world.json')),room=w.indoorGamesG.rooms.find(r=>r.id===id);
if(!room)throw Error('Unknown room '+id);
const raw=fs.readFileSync('output/J-curios-native-traversal-03.txt','utf8').split(/\r?\n/).find(l=>l.startsWith('{'));
const observed=JSON.parse(raw).started.g.sequence;
const code=fs.readFileSync('dev/j-shop-game-native.cjs','utf8').replace('__AUTHORED_ROOM__',JSON.stringify(room)).replace('__OBSERVED_SEQUENCE__',JSON.stringify(observed));
fs.writeFileSync('dev/j-game-run.cjs',code);
console.log(JSON.stringify({id,source:'authored room plus previous public demonstration observation'}));
