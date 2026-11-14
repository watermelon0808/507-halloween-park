import fs from 'node:fs';
const id=process.argv[2]??'main-street-curios';
const w=JSON.parse(fs.readFileSync('assets/world-v1/world.json'));
const room=w.indoorGamesG.rooms.find(r=>r.id===id);
if(!room)throw Error('Unknown room '+id);
const text=fs.readFileSync('dev/j-shop-native.cjs','utf8').replace('__AUTHORED_ROOM__',JSON.stringify(room)).replace('__CHECK_STAIRS__',String(!process.argv.includes('--ground')));
fs.writeFileSync('dev/j-shop-run.cjs',text);
console.log(JSON.stringify({id,route:room.routeNative.length,stairs:room.stairsRoutes.map(r=>r.length)}));
