// Windows application host. The renderer can only request an export through
// the native chooser. Document and resource requests use a fixed manifest.
'use strict';
const { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell } = require('electron');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {saver,format} = require('./exports.cjs');
const {createVoice} = require('./voice.cjs');
const { readFile } = require('node:fs/promises');
const { URL } = require('node:url');
const manifest = require('./bundle.json');
const appUrl = 'beamline://studio/';
let mainWindow;
let voice;
protocol.registerSchemesAsPrivileged([{ scheme: 'beamline', privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true
} }]);
app.setAppUserModelId('org.beamlinelab.Studio');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');

function sameApp(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'beamline:' && u.host === 'studio' && !u.username && !u.password;
  } catch { return false; }
}
function contentType(name) {
  const type = {
    '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8', '.json': 'application/json',
    '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.mp3':'audio/mpeg', '.ogg':'audio/ogg'
  }[path.extname(name)];
  return type || 'application/octet-stream';
}
async function asset(req) {
  if (!sameApp(req.url) || req.method !== 'GET') return new Response(null, { status: 403 });
  const u = new URL(req.url), name = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
  if (!/^[a-zA-Z0-9_./-]+$/.test(name) || !Object.hasOwn(manifest.assets, name))
    return new Response(null, { status: 404 });
  const headers = {
    'Content-Type': contentType(name), 'Content-Security-Policy': manifest.policy,
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store'
  };
  try {
    const bytes = await readFile(path.join(__dirname, 'public', name));
    if (createHash('sha256').update(bytes).digest('hex') !== manifest.assets[name]) throw Error('Invalid asset');
    return new Response(bytes, { headers });
  } catch { return new Response(null, { status: 404 }); }
}
function protect(ses) {
  const trusted = wc => !!wc && wc === mainWindow?.webContents && sameApp(wc.getURL());
  const frame = ev => trusted(ev.sender) && ev.senderFrame === ev.sender.mainFrame && ev.senderFrame?.origin === 'beamline://studio';
  voice = createVoice({
    getKey:()=>process.env.BEAMLINE_OPENAI_API_KEY || '',
    emit:event=>{if(mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('studio:voice:event',event);},
    confirm:async ({snapshot,limits})=>{
      if(!mainWindow || mainWindow.isDestroyed())return false;
      const win=mainWindow;
      const result=await dialog.showMessageBox(win,{
        type:'warning',title:'Enable paid voice tutor?',message:'Send push-to-talk audio to OpenAI for this session?',
        detail:'OpenAI bills your API account for audio, transcription and text. ChatGPT subscriptions do not cover this. There is no dollar cap.\n\n'+
          'For five minutes, each question sends up to '+limits.recordMs/1000+' seconds of audio while you hold Talk, the fixed instructions and this room data.\n'+
          (Object.keys(snapshot).length ? JSON.stringify(snapshot) : 'No room settings available.')+'\n\n'+
          'No files or prior questions are sent. OpenAI data policies apply. The synthetic voice can make mistakes. For teaching only. Never share personal or clinical information.',
        buttons:['Keep offline','Enable paid voice'],defaultId:0,cancelId:0,noLink:true
      });
      return result.response===1 && mainWindow===win && !win.isDestroyed();
    }
  });
  const copy = (wc,name) => name === 'clipboard-sanitized-write' && trusted(wc);
  ses.setPermissionRequestHandler((wc,name,answer,details) => {
    const mic=name==='media' && voice.microphone() && trusted(wc) && details.isMainFrame===true &&
      sameApp(details.requestingUrl || '') && details.mediaTypes?.length===1 && details.mediaTypes[0]==='audio';
    answer(mic || (copy(wc,name) && details.isMainFrame !== false && sameApp(details.requestingUrl || wc.getURL())));
  });
  ses.setPermissionCheckHandler((wc,name,origin,details) =>
    (copy(wc,name) && sameApp(origin)) || (name==='media' && voice.microphone() && trusted(wc) && sameApp(origin) &&
      details.isMainFrame===true && details.mediaType==='audio'));
  for(const operation of ['status','enable','begin','end','stop','disable'])
    ipcMain.handle('studio:voice:'+operation,(ev,arg)=>frame(ev)?voice[operation](arg):false);
  ipcMain.on('studio:voice:audio',(ev,bytes,turnId)=>{if(frame(ev))voice.audio(bytes,turnId);});
  const save = saver((win,opts)=>dialog.showSaveDialog(win,opts),app.getPath('downloads'));
  ipcMain.handle('studio:save', (ev, name, bytes) => {
    if (!trusted(ev.sender) || !ev.senderFrame || ev.senderFrame !== ev.sender.mainFrame ||
        ev.senderFrame.origin !== 'beamline://studio') return 'failed';
    return save(mainWindow,name,bytes);
  });
  ses.webRequest.onBeforeRequest((details, answer) => {
    const url = details.url;
    answer({ cancel: !(sameApp(url) || url.startsWith('blob:beamline://studio/') ||
      url.startsWith('data:') || url === 'about:blank') });
  });
  ses.on('will-download', (event, item, contents) => {
    if (contents !== mainWindow?.webContents || !sameApp(contents.getURL()) ||
        !/^(blob:beamline:\/\/studio\/|data:)/.test(item.getURL())) { event.preventDefault(); return; }
    const name = path.basename(item.getFilename());
    if (!format(name)) { event.preventDefault();return; }
    item.setSaveDialogOptions({ title: 'Save from Beamline Lab', defaultPath: path.join(app.getPath('downloads'), name) });
    item.once('done',(_ev,state) => {
      if (state === 'interrupted' && !mainWindow?.isDestroyed())
        dialog.showErrorBox('Beamline Lab Studio','The export was interrupted. Check the destination and try again.');
    });
  });
}
// Opening a cited source requires a separate choice in the system browser flow.
let confirming = false;
async function reference(raw) {
  if (confirming || !/^https:\/\//i.test(raw) || raw.length > 3000 || !mainWindow) return;
  let u;
  try { u = new URL(raw); } catch { return; }
  if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return;
  confirming = true;
  try {
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: 'question', title: 'Open reference', message: 'Open ' + u.hostname + ' in your browser?',
      detail: u.href, buttons: ['Cancel', 'Open reference'], defaultId: 0, cancelId: 0, noLink: true
    });
    if (response === 1) await shell.openExternal(u.href);
  } catch { /* The external viewer is optional. */ } finally { confirming = false; }
}
function openWindow() {
  // The installed executable is also tested off screen with an isolated profile.
  const offscreen = app.commandLine.hasSwitch('test-type') && app.commandLine.hasSwitch('remote-debugging-port')
    && app.commandLine.hasSwitch('user-data-dir');
  const win = mainWindow = new BrowserWindow({
    width: 1540, height: 1000, minWidth: 920, minHeight: 660, backgroundColor: '#0b1319',
    title: 'Beamline Lab Studio', titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#10191f', symbolColor: '#dfeaed', height: 54 },
    show: false, autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname,'preload.cjs'),
      nodeIntegration: false, contextIsolation: true, sandbox: true,
      webviewTag: false, webSecurity: true, spellcheck: false, allowRunningInsecureContent: false,
      navigateOnDragDrop: false, backgroundThrottling: !offscreen, offscreen
    }
  });
  const wc = win.webContents;
  win.on('blur',()=>voice?.stop());
  win.on('hide',()=>voice?.disable());
  wc.on('did-start-navigation',(_ev,_url,inPlace,isMain)=>{if(isMain&&!inPlace)voice?.disable();});
  wc.on('render-process-gone',()=>voice?.disable());
  win.once('closed',()=>voice?.disable());
  wc.on('will-attach-webview', ev => ev.preventDefault());
  wc.setWindowOpenHandler(({ url }) => { void reference(url); return { action: 'deny' }; });
  wc.on('will-navigate', (ev, url) => { ev.preventDefault(); void reference(url); });
  wc.on('will-redirect', ev => ev.preventDefault());
  wc.on('before-input-event', (ev, key) => {
    if (key.type !== 'keyDown' || key.isAutoRepeat) return;
    if (key.alt && !key.control && !key.shift && !key.meta && /^Arrow(Left|Right)$/.test(key.key)) {
      const nh = wc.navigationHistory; ev.preventDefault();
      if (key.key === 'ArrowLeft' && nh.canGoBack()) nh.goBack();
      if (key.key === 'ArrowRight' && nh.canGoForward()) nh.goForward();
    }
    if (key.control && !key.alt && !key.meta && ['+','=','-','0'].includes(key.key)) {
      ev.preventDefault();
      const zoom = wc.getZoomFactor();
      wc.setZoomFactor(key.key === '0' ? 1 : Math.max(.7, Math.min(2, Math.round(10*zoom + (key.key === '-' ? -1 : 1)) / 10)));
    }
  });
  let failed = false;
  const showError = () => {
    if (failed || win.isDestroyed()) return; failed = true;
    const message='The desktop workspace could not start. Reinstall the application. Saved progress is kept separately.';
    if (offscreen) console.error(message);
    else dialog.showErrorBox('Beamline Lab Studio',message);
    win.destroy();
  };
  wc.on('did-fail-load', (_ev, code, _message, _url, main) => { if (main && code !== -3) showError(); });
  wc.on('render-process-gone', (_ev, detail) => { if (detail.reason !== 'clean-exit') showError(); });
  const startup = setTimeout(showError,60000);
  wc.once('did-finish-load',async()=>{
    try {
      const healthy = await wc.executeJavaScript("Boolean(window.BL?.started && window.BL?.desktop && window.studioFiles?.save && window.BLStudioEngine?.Engine && document.getElementById('ds-menu') && document.querySelector('#view > :not(#boot)'))");
      clearTimeout(startup);
      if (!healthy) return showError();
      if (!offscreen && !win.isDestroyed()) win.show();
    } catch { showError(); }
  });
  win.once('closed',()=>clearTimeout(startup));
  win.once('closed', () => { mainWindow = null; });
  win.loadURL(appUrl).catch(showError);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protect(session.defaultSession);
    protocol.handle('beamline', asset);
    openWindow();
  });
}
