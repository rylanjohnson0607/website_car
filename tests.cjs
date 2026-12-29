const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {parseInventory,vehicleIssues,lotOrder,fairTradeRange,valuationStatus,matchesInventory,matchScannedVin,findJumpTarget,matchingReference,tilePhotoChoices}=require('./app.js');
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
test('alerts preserve recorded issues without flagging normal transmission descriptions',()=>{
 const cars=parseInventory(fs.readFileSync(__dirname+'/data/inventory.txt','utf8'));
 assert.match(vehicleIssues(cars.find(c=>c.lot==='A68')).join(' '),/TOTAL LOSS - SALVAGE/);
 assert.match(vehicleIssues(cars.find(c=>c.lot==='A51')).join(' '),/SHIFTS HARD/);
 assert.match(vehicleIssues(cars.find(c=>c.lot==='A21')).join(' '),/STRUCTURAL DAMAGE/);
 assert.equal(vehicleIssues(cars.find(c=>c.lot==='A22')).length,0);
});
test('next vehicle order uses numeric lots and leaves unassigned cars last',()=>{
 const cars=[{lot:'A10',index:0},{lot:'',index:1},{lot:'B1',index:2},{lot:'A2',index:3}];
 assert.deepEqual(cars.sort(lotOrder).map(c=>c.lot),['A2','A10','B1','']);
});
test('fair trade-in falls back to low only when midpoint is missing',()=>{
 assert.deepEqual(fairTradeRange({trade:[600,-1,825]}),{bottom:600,high:825,usingLow:true});
 assert.deepEqual(fairTradeRange({trade:[600,700,825]}),{bottom:700,high:825,usingLow:false});
 assert.deepEqual(fairTradeRange({trade:[-1,-1,-1]}),{bottom:-1,high:-1,usingLow:false});
 assert.deepEqual(fairTradeRange({trade:[0,0,100]}),{bottom:0,high:100,usingLow:false});
});
test('explicitly skipped, absent values, and missing fair trade-in ranges have distinct labels',()=>{
 assert.equal(valuationStatus({private:Array(12).fill(-1),trade:Array(12).fill(-1)}),'Missing all values');
 assert.equal(valuationStatus({private:Array(12).fill(0),trade:Array(12).fill(0)}),'Missing all values');
 assert.equal(valuationStatus({private:[0,0,0,100,200,300],trade:[100,200,300]}),'');
 assert.equal(valuationStatus({private:[-1,-1,-1,100,200,300],trade:[100,200,300]}),'');
 assert.equal(valuationStatus({private:[100,200,300],trade:[-1,0,-1,100,200,300]}),'Missing range');
 assert.equal(valuationStatus({private:[100,200,300],trade:[100,-1,300]}),'');
 const cars=parseInventory(fs.readFileSync(__dirname+'/data/inventory.txt','utf8'));
 const skipped=cars.find(c=>c.lot==='A71');
 assert.equal(valuationStatus(skipped),'Skipped');
 assert.equal(vehicleIssues(skipped).length,0);
});
test('lot searches match exact lot numbers without XX wildcards',()=>{
 const cars=parseInventory(fs.readFileSync(__dirname+'/data/inventory.txt','utf8'));
 assert.deepEqual(cars.filter(c=>matchesInventory(c,'a27')).map(c=>c.lot),['A27']);
 assert.deepEqual(cars.filter(c=>matchesInventory(c,'A 27')).map(c=>c.lot),['A27']);
 assert.equal(cars.filter(c=>matchesInventory(c,'AXX')).length,0);
 assert.equal(cars.filter(c=>matchesInventory(c,'A*')).length,0);
 assert.ok(cars.filter(c=>matchesInventory(c,'Toyota')).length>5);
});
test('scanner matches plain and embedded VINs but never partial or unknown VINs',()=>{
 const cars=parseInventory(fs.readFileSync(__dirname+'/data/inventory.txt','utf8'));
 assert.equal(matchScannedVin('*jtez u14r430016065*',cars).lot,'A1');
 assert.equal(matchScannedVin('VIN: JTEZU14R430016065\nOTHER DATA',cars).lot,'A1');
 assert.equal(matchScannedVin('JTEZU14R43001606',cars),undefined);
 assert.equal(matchScannedVin('1HGCM82633A004352',cars),undefined);
});
test('jump resolves exact lots before other fields, supports arbitrary car details, and rejects empty input',()=>{
 const cars=parseInventory(fs.readFileSync(__dirname+'/data/inventory.txt','utf8'));
 assert.equal(findJumpTarget('A27',cars).lot,'A27');
 assert.equal(findJumpTarget('JTEZU14R430016065',cars).lot,'A1');
 assert.equal(findJumpTarget('4Runner',cars).lot,'A1');
 assert.equal(findJumpTarget('TOTAL LOSS - SALVAGE',cars).lot,'A68');
 assert.equal(findJumpTarget('',cars),undefined);
 assert.equal(findJumpTarget('AXX',cars),undefined);
});
test('reference photos must match exact year, make, and model',()=>{
 const car={year:2003,make:'Toyota',model:'4Runner'};
 const reference={verifiedYearModel:true,matchedYear:2003,matchedMake:'Toyota',matchedModel:'4Runner'};
 assert.equal(matchingReference(car,reference),true);
 assert.equal(matchingReference(car,{...reference,matchedYear:2025}),false);
 assert.equal(matchingReference(car,{...reference,matchedModel:'RAV4'}),false);
 assert.equal(matchingReference(car,{...reference,verifiedYearModel:false}),false);
});
test('auction-listed VINs without photos use the exact-year reference, and broken photos have a fallback',()=>{
 const car={year:2003,make:'Toyota',model:'4Runner'};
 const reference={verifiedYearModel:true,matchedYear:2003,matchedMake:'Toyota',matchedModel:'4Runner',image:'https://file.kelleybluebookimages.com/2003-Toyota-4Runner.jpg'};
 assert.deepEqual(tilePhotoChoices(car,{images:[]},reference),[{image:reference.image,reference}]);
 assert.equal(tilePhotoChoices(car,{images:['https://file3.autolookout.net/no_image.jpg']},reference)[0].reference,reference);
 const choices=tilePhotoChoices(car,{images:['https://file3.autolookout.net/actual.jpg']},reference);
 assert.equal(choices[0].reference,null);
 assert.equal(choices[1].reference,reference);
 assert.equal(tilePhotoChoices(car,{images:[]},{...reference,matchedYear:2025}).length,0);
});
test('reference photos try multiple matching sources when an image is broken',()=>{
 const car={year:2015,make:'Lexus',model:'RX 350'};
 const reference={verifiedYearModel:true,matchedYear:2015,matchedMake:'Lexus',matchedModel:'RX 350',image:'https://platform.cstatic-images.com/lexus2015.png',alternates:[{image:'https://cdn.jdpower.com/lexus2015.png',title:'2015 Lexus RX 350'}]};
 const choices=tilePhotoChoices(car,{images:[]},reference);
 assert.equal(choices.length,2);
 assert.equal(choices[0].image,reference.image);
 assert.equal(choices[1].image,reference.alternates[0].image);
 assert.ok(choices.every(p=>matchingReference(car,p.reference)));
});
test('unlisted records always follow assigned lots, even with stale or shifted AID fields',()=>{
 const {inventoryOrder}=require('./app.js');
 const base=fs.readFileSync(__dirname+'/data/inventory.txt','utf8').split(/\r?\n/)[0].split(':').slice(0,45);
 const listed=base.join(':')+':AID:A27';
 const loose=base.slice();loose[0]='2026';loose[5]='1';loose[34]='1';loose[4]='5XYKU4A73EG468399';
 const divider='0:0:0:N/A:---NOT ON RUN LIST---:0';
 const off=loose.join(':')+':AID:A1';
 const cars=parseInventory([listed,divider,off].join('\n'));
 assert.deepEqual(cars.map(c=>c.lot),['A27','']);
 const all=parseInventory([divider,off,listed].join('\n'));
 assert.equal(all.length,2);
 assert.ok(all.every(c=>!c.lot));
 for(const mode of ['lot','year','miles','value']){
   assert.deepEqual([...cars].reverse().sort(inventoryOrder(mode)).map(c=>c.lot),['A27','']);
   const sorted=[...all].sort(inventoryOrder(mode));
   assert.equal(sorted.length,2);
   if(mode!=='lot')assert.equal(sorted[0].year,2026);
 }
});
test('model codes, punctuation, multiple terms and exact lots',()=>{
 const car={f:['2022','Audi','SQ7','Premium','WA1VWBF79ND007110','62856','GRAY'],lot:'A270',vin:'WA1VWBF79ND007110'};
 for(const q of ['SQ7','sq-7','SQ 7','sq7 Audi','2022 gray audi','007110','A270'])assert.ok(matchesInventory(car,q),q);
 for(const q of ['A27','A 27','AXX','A*','SQ8'])assert.ok(!matchesInventory(car,q),q);
 for(const model of ['F-150','RX 350','Q5','X3','CX-5'])assert.ok(matchesInventory({...car,f:[model]},model.replace(/[ -]/g,'')));
 assert.equal(findJumpTarget('SQ-7',[car]),car);
});
