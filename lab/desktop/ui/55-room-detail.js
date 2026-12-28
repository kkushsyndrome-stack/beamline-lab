// Desktop-only local mesh preload. No loader or remote asset service required.
(function () {
  'use strict';
  const BL = window.BL;
  BL.desktop.roomDetail = { revision: 0, data: null, error: null };
  const state = BL.desktop.roomDetail;
  state.ready = fetch('assets/room-detail.json').then(r => {
    if (!r.ok) throw Error('Room fitting asset: ' + r.status);
    return r.json();
  }).then(data => {
    if (data.version !== 1 || !Array.isArray(data.batches)) throw Error('Invalid room fitting asset');
    for (const b of data.batches) {
      if (!['room', 'gantry', 'coll', 'couch'].includes(b.frame) ||
          !Array.isArray(b.pos) || b.pos.length !== b.nrm?.length || b.pos.length % 3 ||
          !Array.isArray(b.idx) || b.idx.length % 3 ||
          !b.pos.every(Number.isFinite) || !b.nrm.every(Number.isFinite) ||
          !b.idx.every(i => Number.isInteger(i) && i >= 0 && i < b.pos.length / 3))
        throw Error('Invalid room fitting mesh');
    }
    state.data = data;
    state.revision++;
    for (const view of BL.gl?.views || []) view.redraw();
    return data;
  }).catch(error => { state.error = String(error); return null; });
})();
