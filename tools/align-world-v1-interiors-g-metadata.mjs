import fs from 'node:fs';
const folder='assets/production/world-v1/interiors-g',l=JSON.parse(fs.readFileSync(folder+'/layout.json'));
const room=l.rooms.find(r=>r.id==='academy-clock-reading');
room.npcWorkSockets=[{position:{x:-249.2,y:room.room.y,z:-768.6},yaw:.7,work:'greet'},{position:{x:-246.6,y:room.room.y,z:-766.8},yaw:-.8,work:'prepare'}];room.npcSocket=structuredClone(room.npcWorkSockets[0]);
for(const file of['layout.json','staging/layout.json'])fs.writeFileSync(folder+'/'+file,JSON.stringify(l,null,2)+'\n');
