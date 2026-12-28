'use strict';
const path = require('node:path');
const { writeFile, rename, unlink } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const types = new Map(Object.entries({
  txt:'Plain text', tsv:'Tab-separated text', json:'JSON', csv:'Comma-separated values',
  png:'PNG image', webm:'WebM video', mp4:'MP4 video', ics:'Calendar'
}));
function format(name) {
  if (typeof name !== 'string' || name.length>220 || !name.trim() ||
      /[<>:"/\\|?*\x00-\x1f]/.test(name) || name.startsWith('.') ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(name)) return null;
  const ext = path.extname(name).toLowerCase().slice(1);
  return types.has(ext) ? ext : null;
}
function saver(chooser, folder) {
  let active=false;
  return async function save(win, name, bytes) {
    const ext=format(name);
    if (!ext || !(bytes instanceof Uint8Array) || bytes.byteLength>256*1024*1024) return 'failed';
    if (active) return 'busy';
    active=true;
    let partial;
    try {
      const res = await chooser(win, {
        title:'Save from Beamline Lab', defaultPath:path.join(folder, name),
        filters:[{name:types.get(ext),extensions:[ext]}], properties:['showOverwriteConfirmation']
      });
      if (res.canceled) return 'cancelled';
      if (!path.isAbsolute(res.filePath) || format(path.basename(res.filePath))!==ext) return 'failed';
      const next=path.join(path.dirname(res.filePath), '.studio-'+randomUUID()+'.tmp');
      // Finish the complete file before replacing an older export.
      const {open} = require('node:fs/promises');
      const file=await open(next,'wx');
      partial=next;
      try { await writeFile(file, bytes); await file.sync(); } finally { await file.close(); }
      await rename(next,res.filePath);
      partial=null;
      return 'saved';
    } catch { return 'failed'; }
    finally {
      if (partial) await unlink(partial).catch(()=>{});
      active=false;
    }
  };
}
module.exports={saver,format};
