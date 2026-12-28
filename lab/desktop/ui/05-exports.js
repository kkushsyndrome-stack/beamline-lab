(function () {
  'use strict';
  const BL=window.BL;
  window.BL_HOST = {
    async save(name, data) {
      let result;
      try {
        const file = data instanceof Blob ? data : new Blob([data]);
        result = await window.studioFiles.save(name, new Uint8Array(await file.arrayBuffer()));
      } catch { result='failed'; }
      if (result==='saved') return true;
      if (result==='busy') BL.toast('Finish the open save dialog first.');
      else if (result!=='cancelled') BL.toast('The export could not be saved. Check the file name and folder, then try again.',{kind:'problem'});
      return false;
    }
  };
})();
