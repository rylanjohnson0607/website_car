const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {parseInventory}=require('./app.js');
test('real auction export maps VIN, lot, specs and price groups',()=>{
 const cars=parseInventory(fs.readFileSync(__dirname+'/data/inventory.txt','utf8'));
 assert.ok(cars.length>20);
 assert.equal(cars[0].vin,'JTEZU14R430016065');
 assert.equal(cars[0].lot,'A1');
 assert.deepEqual(cars[0].private.slice(0,3),[1150,-1,2250]);
 assert.deepEqual(cars[0].trade.slice(0,3),[600,-1,600]);
 assert.equal(cars[1].f[46],'Automatic, 6-Spd w/Overdrive & Sportmatic (From VIN)');
 assert.equal(cars.at(-1).lot,'');
 assert.equal(cars.length,85);
 assert.ok(cars.find(c=>c.vin==='1GB3KYCGXJF290622').private.every(v=>v===-1));
});
test('bad feed cannot silently become cars',()=>{
 assert.throws(()=>parseInventory('<html>Paste unavailable</html>'));
 const line=fs.readFileSync(__dirname+'/data/inventory.txt','utf8').split('\n')[0];
 assert.throws(()=>parseInventory(line.replace(':1150:',':nope:')));
 assert.equal(parseInventory('\ufeff'+line+'\n\n').length,1);
});
