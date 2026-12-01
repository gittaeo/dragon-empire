// Chrome integration: use the actual dialog, field command and knight AI.
// Walk the convoy route with real keys. The engineering route and wave use
// position/wave shortcuts so the second case tests the trap without a full night.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');

async function walkTo(page, target) {
  const held = new Set();
  const deadline = Date.now() + 60000;
  await page.keyboard.down('Shift');
  try {
    while (Date.now() < deadline) {
      const {distance,keys} = await page.evaluate(id => {
        const {ground,nights,hud} = window.__game;
        const dest = id === 'sera' ? ground.positions.sera : nights.base.pad('gate_'+id).pos;
        const dx = dest.x-ground.human.pos.x, dz = dest.z-ground.human.pos.z;
        const fwd = -dx*Math.sin(hud.yaw)-dz*Math.cos(hud.yaw);
        const side = dx*Math.cos(hud.yaw)-dz*Math.sin(hud.yaw);
        const keys = [];
        if (Math.abs(fwd) >= Math.abs(side)*.45) keys.push(fwd>0?'w':'s');
        if (Math.abs(side) >= Math.abs(fwd)*.45) keys.push(side>0?'d':'a');
        return {distance:Math.hypot(dx,dz),keys};
      },target);
      if (distance < 1.8) return;
      for (const k of held) if (!keys.includes(k)) {await page.keyboard.up(k); held.delete(k);}
      for (const k of keys) if (!held.has(k)) {await page.keyboard.down(k); held.add(k);}
      await page.waitForTimeout(100);
    }
    throw Error('Timed out walking to '+target);
  } finally {
    for (const k of held) await page.keyboard.up(k);
    await page.keyboard.up('Shift');
  }
}

(async () => {
  const browser = await chromium.launch({channel:'chrome', args:['--enable-gpu','--ignore-gpu-blocklist']});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    for (const order of ['convoy','engineers']) {
      await page.goto('http://127.0.0.1:4178/?mode=nights&seed=1');
      await page.waitForFunction(() => window.__game?.nights?.state.dispatch, null, {timeout:60000});
      await page.locator('#begin').click();
      await page.waitForFunction(() => window.__game?.ground.mode === 'human');
      assert.match(await page.locator('#tutor').innerText(),/세라/);
      if (order === 'convoy') await walkTo(page,'sera');
      else await page.evaluate(() => {const g = window.__game.ground; g.human.pos.copy(g.positions.sera);});
      await page.keyboard.press('e');
      await page.locator('[data-dispatch="'+order+'"]').click();
      const route = await page.evaluate(order => {
        const {nights,ground} = window.__game;
        const routes = [...nights.state.dispatch.routes].sort((a,b) => a.ground-b.ground);
        const route = order === 'convoy' ? routes[0] : routes.at(-1);
        if (order === 'engineers') ground.human.pos.copy(nights.base.pad('gate_'+route.id).pos);
        return route;
      },order);
      if (order === 'convoy') await walkTo(page,route.id);
      assert.equal(await page.evaluate(() => window.__game.nights.state.coins),0);
      await page.keyboard.press('e');
      assert.deepEqual(await page.evaluate(() => {
        const {ground,nights} = window.__game;
        return [nights.state.coins,nights.state.dispatch.destination,ground.world.bag.branch,ground.world.bag.stone];
      }),[order==='convoy'?9:6, route.id,0,0]);
      if (order === 'convoy') continue;
      await page.evaluate(() => {const g = window.__game.ground; g.human.pos.copy(g.positions.tower);});
      await page.keyboard.press('e'); await page.locator('[data-night]').click();
      await page.waitForFunction(() => window.__game.nights.state.phase === 'night');
      await page.evaluate(dir => {
        const s = window.__game.nights.state;
        s.waveI = s.plan.waves.findIndex(w => w.dir === dir && w.knight + w.siege > 0);
        s.waveT = 0;
      },route.id);
      await page.waitForFunction(() => window.__game.enemies.some(e => e.userData.raid?.ground));
      await page.evaluate(dir => {
        const {enemies,nights} = window.__game;
        const knight = enemies.find(e => e.userData.raid?.ground && e.userData.raid.dir.id === dir);
        const angle = knight.userData.raid.dir.a, pos = nights.towerPos;
        knight.position.x = pos.x + Math.sin(angle) * 38;
        knight.position.z = pos.z - Math.cos(angle) * 38;
        knight.userData.raid.marchDelay = 0;
      },route.id);
      await page.waitForFunction(() => window.__game.nights.state.dispatch.cords === 1);
      assert.ok(await page.evaluate(() => window.__game.enemies.some(e => e.userData.raid?.caughtCord && e.userData.raid.stagger > 0)));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: seed 1, both contracts without harvesting; convoy 9, engineer 6; real knight caught on chosen road');
  } finally {await browser.close();}
})().catch(error => {console.error(error);process.exitCode = 1;});
