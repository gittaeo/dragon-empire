// Smoke-test the packaged executable. Run scripts/build-windows.mjs first.
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const executablePath = path.resolve(__dirname, '../dist/windows-x64/Dragon Empire.exe');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dragon-windows-test-'));
const saveKey = 'dragonEmpireNightsBest';

async function launch() {
  const desktop = await electron.launch({executablePath, args:[`--user-data-dir=${profile}`], timeout:45000});
  try {
    const activeProfile = await desktop.evaluate(({app}) => app.getPath('userData'));
    assert.equal(path.resolve(activeProfile), path.resolve(profile), 'playtest saves must be isolated from player saves');
    const page = await desktop.firstWindow();
    const failures = [];
    page.on('pageerror', error => failures.push(error.message));
    page.on('requestfailed', request => failures.push(request.url()));
    page.on('response', response => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`); });
    page.on('request', request => { if (/^https?:/.test(request.url())) failures.push(request.url()); });
    await page.getByRole('button', {name:/첫 낮 시작/}).waitFor({timeout:60000});
    assert.match(await page.locator('.hero > small.note:last-of-type').innerText(), /F11 전체 화면/);
    await page.locator('#begin').click();
    assert.equal(new URL(page.url()).protocol, 'dragon:');
    assert.deepEqual(await page.evaluate(() => window.__game.ground.locomotionClips), {walk:'Walk', run:'Run'});
    return {desktop, page, failures};
  } catch (error) {
    await desktop.close();
    throw error;
  }
}

(async () => {
  const first = await launch();
  try {
    const toggle = () => first.desktop.evaluate(({BrowserWindow}) => {
      const game = BrowserWindow.getAllWindows()[0];
      game.focus();
      game.webContents.sendInputEvent({type:'keyDown', keyCode:'F11'});
      game.webContents.sendInputEvent({type:'keyUp', keyCode:'F11'});
    });
    const verifyFullscreen = async expected => {
      const deadline = Date.now() + 3500;
      do {
        const fullscreen = await first.desktop.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].isFullScreen());
        if (fullscreen === expected) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      } while (Date.now() < deadline);
      assert.fail(`fullscreen state did not change to ${expected}`);
    };
    await toggle(); await verifyFullscreen(true);
    await toggle(); await verifyFullscreen(false);
    await first.desktop.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].focus());
    if (await first.page.locator('#start').isVisible()) await first.page.locator('#begin').click();
    await first.page.keyboard.down('w');
    try {
      await first.page.waitForFunction(() => {
        const ground = window.__game.ground;
        const tree = ground.spots.find(spot => spot.id === 'n1_branch0');
        return tree && ground.human.pos.distanceTo(tree.pos) < 2.3;
      }, null, {timeout:10000});
    } finally { await first.page.keyboard.up('w'); }
    await first.page.keyboard.press('e');
    await first.page.waitForFunction(() => window.__game.ground.world.collected.includes('n1_branch0'));
    await first.page.evaluate(() => window.__game.ground.human.pos.copy(window.__game.ground.positions.tower));
    await first.page.keyboard.press('e');
    await first.page.locator('#craftmenu [data-night]').click();
    try { await first.page.getByText(/1번째 밤 · 습격/).waitFor({timeout:45000}); }
    catch (error) {
      console.error(await first.page.evaluate(() => ({phase:window.__game.nights.state.phase, form:window.__game.ground.mode, hud:window.__game.hud})));
      throw error;
    }
    await first.page.evaluate(() => window.__game.nights.debug.lose('Windows save test', 'ground'));
    await first.page.locator('#result-title').waitFor();
    assert.deepEqual(first.failures, []);
  } finally {
    await first.desktop.close();
  }
  const second = await launch();
  try {
    const best = await second.page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey);
    assert.equal(best?.night, 1);
    assert.deepEqual(second.failures, []);
    console.log('PASS: packaged Windows executable, offline Walk/Run, fullscreen, first night and best record after relaunch');
  } finally {
    await second.desktop.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
