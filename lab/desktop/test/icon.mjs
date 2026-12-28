// Rasterise the bundled vector mark at every Windows shell size.
import {launch,base} from './driver.mjs';
import {join} from 'node:path';
import {writeFileSync} from 'node:fs';
const s=await launch({});
try {
  const sizes=[16,20,24,32,40,48,64,96,128,256], layers=[];
  const table=Buffer.alloc(6+16*sizes.length);
  table.writeUInt16LE(1,2);table.writeUInt16LE(sizes.length,4);
  let offset=table.length;
  for (const [i,n] of sizes.entries()) {
    const data=await s.ev("(async n=>{const svg=new Image();svg.src='assets/mark.svg';await svg.decode();const c=document.createElement('canvas');c.width=c.height=n;const ctx=c.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(svg,0,0,n,n);return c.toDataURL().split(',')[1];})("+n+")");
    const layer=Buffer.from(data,'base64');
    const pos=6+i*16;
    table[pos]=table[pos+1]=n&255;
    table.writeUInt16LE(1,pos+4);table.writeUInt16LE(32,pos+6);
    table.writeUInt32LE(layer.length,pos+8);table.writeUInt32LE(offset,pos+12);
    offset+=layer.length;layers.push(layer);
  }
  writeFileSync(join(base,'assets','studio.ico'),Buffer.concat([table,...layers]));
  console.log('Windows icon',sizes,offset);
} finally {await s.close()}
