const {app, BrowserWindow, Menu, protocol, session} = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const host = 'dragon-empire';
const gameDir = path.join(__dirname, 'game');
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
};
const policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob:; object-src 'none'; base-uri 'none'";

protocol.registerSchemesAsPrivileged([{scheme:'dragon', privileges:{standard:true, secure:true, supportFetchAPI:true, corsEnabled:true}}]);

async function serveGame(request) {
  const url = new URL(request.url);
  if (url.hostname !== host || request.method !== 'GET') return new Response(null, {status:404});
  try {
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const target = path.resolve(gameDir, '.' + pathname);
    if (!target.startsWith(gameDir + path.sep)) return new Response(null, {status:404});
    const type = contentTypes[path.extname(target)];
    if (!type) return new Response(null, {status:404});
    const body = await fs.readFile(target);
    return new Response(body, {headers:{'Content-Type':type, 'Content-Security-Policy':policy}});
  } catch {
    return new Response(null, {status:404});
  }
}

app.whenReady().then(() => {
  protocol.handle('dragon', serveGame);
  session.defaultSession.setPermissionRequestHandler((_contents, permission, respond) => respond(permission === 'clipboard-sanitized-write'));
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*', 'https://*/*']}, (_request, respond) => respond({cancel:true}));
  Menu.setApplicationMenu(null);
  const window = new BrowserWindow({title:'Dragon Empire', width:1280, height:800, minWidth:800, minHeight:500,
    backgroundColor:'#07090f', webPreferences:{sandbox:true, contextIsolation:true, nodeIntegration:false}});
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`dragon://${host}/`)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F11' || input.isAutoRepeat) return;
    event.preventDefault();
    window.setFullScreen(!window.isFullScreen());
  });
  return window.loadURL(`dragon://${host}/index.html`);
}).catch(error => {
  console.error(error);
  app.exit(1);
});
app.on('window-all-closed', () => app.quit());
