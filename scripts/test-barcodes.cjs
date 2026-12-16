// Integration check: pass a temporary node_modules directory containing bwip-js and pngjs.
const path=require('node:path');
const assert=require('node:assert/strict');
global.window={};
const ZX=require('../vendor/zxing-browser.min.js');
const bwip=require(path.join(process.argv[2],'bwip-js'));
const {PNG}=require(path.join(process.argv[2],'pngjs'));
(async()=>{
 const vin='JTEZU14R430016065';
 for(const bcid of ['code39','code128','qrcode','datamatrix','pdf417']){
  const png=PNG.sync.read(await bwip.toBuffer({bcid,text:vin,scale:3,height:18,padding:20}));
  const canvas={width:png.width,height:png.height,getContext:()=>({getImageData:()=>({data:png.data})})};
  const reader=new ZX.BrowserMultiFormatReader(new Map([[3,true]]));
  reader.possibleFormats=[ZX.BarcodeFormat.CODE_39,ZX.BarcodeFormat.CODE_93,ZX.BarcodeFormat.CODE_128,ZX.BarcodeFormat.QR_CODE,ZX.BarcodeFormat.DATA_MATRIX,ZX.BarcodeFormat.PDF_417,ZX.BarcodeFormat.ITF];
  const result=reader.decodeFromCanvas(canvas).getText();assert.equal(result,vin);console.log(`${bcid}: decoded full VIN`);
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
