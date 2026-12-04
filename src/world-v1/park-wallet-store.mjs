import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

// Rooms can disappear as soon as the last visitor leaves. Their wallets live
// at server scope and are only addressed by the room and the private token.
export function createParkWalletStore(filename) {
  if(!filename){
    const rooms=new Map();
    return {
      room(name){
        if(!rooms.has(name))rooms.set(name,{balances:new Map(),receipts:new Map(),transaction:fn=>fn()});
        return rooms.get(name);
      },
      close(){},
    };
  }
  mkdirSync(dirname(filename),{recursive:true});
  const db=new DatabaseSync(filename);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS wallets (
      room TEXT NOT NULL, token TEXT NOT NULL, balance INTEGER NOT NULL CHECK(balance>=0), receipt TEXT,
      PRIMARY KEY(room,token)
    ) WITHOUT ROWID;`);
  const read=db.prepare('SELECT balance FROM wallets WHERE room=? AND token=?');
  const write=db.prepare('INSERT INTO wallets(room,token,balance) VALUES(?,?,?) ON CONFLICT(room,token) DO UPDATE SET balance=excluded.balance');
  const receipt=db.prepare('SELECT receipt FROM wallets WHERE room=? AND token=?');
  const record=db.prepare('UPDATE wallets SET receipt=? WHERE room=? AND token=?');
  return {
    room(name){
      return {
        balances:{
          has:key=>typeof key==='string'&&!!read.get(name,key),
          get:key=>typeof key==='string'?read.get(name,key)?.balance:undefined,
          set:(key,amount)=>write.run(name,key,amount),
        },
        receipts:{
          get(key){const text=typeof key==='string'&&receipt.get(name,key)?.receipt;return text?JSON.parse(text):null;},
          set:(key,value)=>record.run(JSON.stringify(value),name,key),
        },
        transaction(fn){
          db.exec('BEGIN IMMEDIATE');
          try{const value=fn();db.exec('COMMIT');return value;}
          catch(error){db.exec('ROLLBACK');throw error;}
        },
      };
    },
    close:()=>db.close(),
  };
}
