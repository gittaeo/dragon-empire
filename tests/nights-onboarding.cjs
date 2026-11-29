// Playwright: live interactions with test-only position/time shortcuts; not a human playtest.
// Start server.cjs and set NODE_PATH to Playwright before running this file.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--no-sandbox']});
  const context = await browser.newContext({viewport: {width: 1280, height: 720}}), page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.route('**/game.js', async route => {
      const source = fs.readFileSync(path.join(__dirname, '../game.js'), 'utf8');
      const hook = `\nwindow.__onboardTest = {
        state: () => ({tutorial:nights.debug.tutorial, phase:nights.state.phase, time:nights.state.t, bag:{...gnd.world.bag}}),
        goSpot: id => { const s=gnd.spots.find(x=>x.id===id); if(!s) throw Error('missing spot '+id); gnd.human.pos.copy(s.pos); },
        goMerchant: () => gnd.human.pos.copy(gnd.positions.sera),
        goTower: () => gnd.human.pos.copy(gnd.positions.tower),
        goWall: () => gnd.human.pos.copy(nights.base.pads.find(p => p.type === "gate").pos),
        lose: () => nights.debug.lose('test', 'ground')
      };`;
      await route.fulfill({status: 200, contentType: 'text/javascript; charset=utf-8', body: source + hook});
    });
    const state = () => page.evaluate(() => window.__onboardTest.state());
    const waitStep = n => page.waitForFunction(n => window.__onboardTest.state().tutorial.step === n, n, {timeout: 30000});
    await page.goto('http://127.0.0.1:4178/?mode=nights&seed=1&playtest=1');
    await page.waitForFunction(() => !!window.__onboardTest);
    await page.locator('#begin').click();
    await waitStep(1);
    assert.match((await state()).tutorial.text, /나무/);
    for (const [id, step] of [['n1_branch0', 2], ['n1_branch1', 2], ['n1_stone0', 2]]) {
      await page.evaluate(id => window.__onboardTest.goSpot(id), id);
      await page.keyboard.press('e');
      await page.waitForFunction(id => window.__game.ground.world.collected.includes(id), id);
      await waitStep(step);
    }
    await page.evaluate(() => window.__onboardTest.goMerchant());
    await page.keyboard.press('e');
    await page.locator('#craftmenu [data-sell]').click(); await waitStep(3);
    await page.keyboard.press('Escape');
    await page.locator('#craftmenu').waitFor({state: 'hidden'});
    assert.equal(await page.locator('#start').isVisible(), false, 'closing a shop does not pause the run');
    await page.evaluate(() => window.__onboardTest.goWall());
    await page.keyboard.press('e'); await waitStep(4);
    await page.evaluate(() => window.__onboardTest.goTower());
    await page.keyboard.press('e');
    await page.locator('#craftmenu [data-night]').click(); await waitStep(6);
    await waitStep(7);
    const rally = page.locator('#rally-command');
    assert.equal(await rally.isVisible(), false);
    await page.evaluate(() => {
      const n = window.__game.nights;
      n.army.setSoldiers(1, 80, n.base.pad('barracks').pos);
      n.army.hurt(n.army.soldiers[0], 80);
    });
    await rally.waitFor({state: 'visible'});
    await page.keyboard.press('t');
    assert.deepEqual(await page.evaluate(() => {
      const n = window.__game.nights;
      return [n.state.rallyUsed, n.army.alive, n.army.soldiers[0].hp];
    }), [true, 1, 48]);
    await page.evaluate(() => {
      const n = window.__game.nights;
      n.army.hurt(n.army.soldiers[0], 80);
    });
    await page.keyboard.press('t');
    assert.equal(await page.evaluate(() => window.__game.nights.army.alive), 0, 'the signal works once per night');
    assert.equal(await rally.isVisible(), false);
    await page.evaluate(() => window.__onboardTest.lose());
    assert.match(await page.locator('#result-tip').innerText(), /기사.*성문.*창병.*집결/);
    await page.locator('#playtest-report summary').click();
    await page.locator('#playtest-score').selectOption('4');
    await page.locator('#playtest-notes').fill('예보를 보고 성문을 지었습니다.');
    await page.locator('#playtest-copy').click();
    assert.match(await page.locator('#playtest-export').inputValue(), /시드 1[\s\S]*즐거움: 4\/5[\s\S]*예보를 보고 성문/);
    await page.locator('#restart').click();
    await page.waitForFunction(() => !!window.__onboardTest);
    assert.equal(new URL(page.url()).searchParams.get('seed'), '1');
    await page.locator('#begin').click(); await waitStep(1);
    await page.evaluate(() => window.__onboardTest.goTower());
    await page.keyboard.press('e');
    await page.locator('#craftmenu [data-night]').click(); await waitStep(6);
    assert.equal((await state()).phase, 'dusk', 'player can start night without gathering');
    await waitStep(7);
    await page.keyboard.press('Escape');
    await page.locator('#playtest-stop').click();
    assert.match(await page.locator('#result-title').innerText(), /플레이를 종료/);
    await page.locator('#playtest-report summary').click();
    await page.locator('#playtest-copy').click();
    assert.match(await page.locator('#playtest-export').inputValue(), /종료 원인: 플레이어가 중단/);
    await page.locator('#restart-new').click();
    await page.waitForFunction(() => !!window.__onboardTest);
    assert.equal(new URL(page.url()).searchParams.has('seed'), false);
    await page.locator('#begin').click(); await waitStep(1);
    await page.keyboard.press('Escape');
    await page.locator('#playtest-stop').click();
    assert.match(await page.locator('#result-desc').innerText(), /1번째 낮에 중단/);
    assert.deepEqual(errors, []);
    console.log('PASS: 1→2→3→4→6→7; manual night start; one rally per night; same/new-seed retry; failure and early-stop feedback; test teleports');
  } finally { await context.close(); await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
