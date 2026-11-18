import path from 'node:path';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

const root=path.resolve(import.meta.dirname,'..');
const [name,rawPort]=process.argv.slice(2),port=Number(rawPort);
if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(name)||![8806,8807].includes(port))throw Error('Supply an existing frozen package name and tonight backend port 8806 or 8807');
const frozen=path.join(root,'.runtime/world-v1-published',name);
if((await fs.lstat(frozen)).isSymbolicLink())throw Error('Frozen package directory must not be a link');
const publication=JSON.parse(await fs.readFile(path.join(frozen,'publication.json'),'utf8'));
if(publication.completed!==true||publication.entry!=='world-v1-server.mjs')throw Error('Package is incomplete');
const {createWorldV1Server}=await import(pathToFileURL(path.join(frozen,publication.entry)));
const app=await createWorldV1Server({host:'127.0.0.1',port});
console.log(JSON.stringify({package:name,build:publication.build,port,pid:process.pid,startedAt:new Date().toISOString()}));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{await app.close();process.exit(0);});
