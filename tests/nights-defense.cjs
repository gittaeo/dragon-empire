// Chrome integration test. Supply starting funds, positions and isolated enemies;
// recruitment, flight input, projectile simulation and wind commands use game code.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');

const fixture = `
let testKnight, testMoth;
window.defenseFixture = {
  merchant() { gnd.human.pos.copy(gnd.positions.sera); },
  tower() { gnd.human.pos.copy(nights.towerPos); },
  approach() {
    const d = nights.state.dirs[0], p = nights.towerPos;
    const x = p.x + Math.sin(d.a)*125, z = p.z - Math.cos(d.a)*125;
    yaw = pitch = flySpeed = 0;
    player.position.set(x, ground(x,z)+31, z+18);
  },
  airTarget() {
    const p = nights.towerPos;
    testMoth = makeEnemy(p.x+48,ground(p.x+48,p.z)+24,p.z,'moth');
    Object.assign(testMoth.userData, {hp:100, maxHp:100, nightWave:true, raid:{dir:nights.state.dirs[0],speed:0}});
  },
  groundTarget() {
    const p = player.position;
    testKnight = makeEnemy(p.x,ground(p.x,p.z)+2,p.z,'knight');
    Object.assign(testKnight.userData,{hp:160,maxHp:160,nightWave:true,raid:{ground:true,dir:nights.state.dirs[0],marchDelay:600}});
  },
  altitude(height) {player.position.y=ground(player.position.x, player.position.z)+height;},
  aimedBreath() {
    const p = testKnight.position;
    player.position.set(p.x,p.y+22,p.z+22);
    camera.position.set(p.x,p.y+35,p.z+35); camera.lookAt(p); camera.updateMatrixWorld();
    fireBreath(1,true);
    for(let i=0;i<30;i++) updateBolts(1/60);
    return testKnight.userData.hp;
  },
  sample() {return {air:testMoth?.userData.hp,ground:testKnight?.userData.hp,stagger:testKnight?.userData.raid.stagger};}
};`;

(async () => {
  const browser = await chromium.launch({channel:'chrome', args:['--enable-gpu','--ignore-gpu-blocklist']});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    page.setDefaultTimeout(45000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const game = fs.readFileSync(path.join(__dirname, '../game.js'),'utf8');
    await page.route('**/game.js', route => route.fulfill({contentType:'text/javascript;charset=utf-8',body:game+fixture}));
    await page.goto('http://127.0.0.1:4178/?mode=nights&seed=1');
    await page.locator('#begin').click();
    await page.waitForFunction(() => window.__game.ground.mode === 'human');
    await page.evaluate(() => {window.__game.nights.state.coins = 9; window.defenseFixture.merchant();});
    await page.keyboard.press('e');
    await page.locator('[data-order=barracks]').click();
    await page.waitForFunction(() => window.__game.nights.army.soldiers.length === 2);
    await page.keyboard.press('e');
    const hire = page.locator('[data-archer=hire]');
    await hire.click();
    const composition = () => page.evaluate(() => [window.__game.nights.army.soldiers.length,window.__game.nights.state.coins]);
    assert.deepEqual(await composition(),[1,0]);
    assert.ok(await hire.isDisabled());
    await page.locator('[data-archer=return]').click();
    assert.deepEqual(await composition(),[2,0]);
    await hire.click();
    assert.deepEqual(await composition(),[1,0]);
    await page.locator('#craftmenu [data-x]').click();
    await page.evaluate(() => {
      const {nights,ground} = window.__game;
      nights.state.coins = 4;
      ground.human.pos.copy(ground.positions.bench);
    });
    await page.keyboard.press('e');
    await page.locator('[data-book=tactics]').click();
    assert.equal(await page.locator('.dragon-tree [data-upgrade]').count(),6);
    assert.ok(await page.locator('[data-upgrade=pursuit]').isDisabled());
    await page.locator('[data-upgrade=beacon]').click();
    assert.deepEqual(await page.evaluate(() => [window.__game.nights.state.coins,window.__game.nights.state.upgrades.beacon]),[0,true]);
    await page.locator('#craftmenu [data-x]').click();
    await page.evaluate(() => window.defenseFixture.tower());
    await page.keyboard.press('e');
    await page.locator('[data-night]').click();
    const charge = value => page.locator('#wind-command[data-charged="'+value+'"]').waitFor({state:'visible'});
    await charge(false);
    await page.evaluate(() => window.defenseFixture.airTarget());
    await page.waitForFunction(() => window.defenseFixture.sample().air < 100);
    await page.waitForFunction(() => window.__game.nights.army.tally.arrows > 0 && document.querySelector('#raidmarks .lit-target'));
    assert.equal(await page.evaluate(() => window.defenseFixture.sample().air),87);
    await page.evaluate(() => window.defenseFixture.approach());
    await page.keyboard.down('w');
    try { await charge(true); } finally { await page.keyboard.up('w'); }
    await page.keyboard.press('x');
    await charge(true); // no ground target
    await page.evaluate(() => {window.defenseFixture.groundTarget(); window.defenseFixture.altitude(120);});
    await page.keyboard.press('x');
    assert.equal(await page.evaluate(() => window.defenseFixture.sample().ground),160);
    await charge(true);
    await page.evaluate(() => window.defenseFixture.altitude(35));
    await page.getByRole('button', {name:/바람 강타 · 지상 적 1명/}).waitFor();
    await page.keyboard.press('x');
    await charge(false);
    const after = await page.evaluate(() => window.defenseFixture.sample());
    assert.equal(after.ground,95);
    assert.ok(after.stagger > 0);
    const afterBreath = await page.evaluate(() => window.defenseFixture.aimedBreath());
    assert.ok(afterBreath < 95, 'regular breath hits a ground knight without a wind charge');
    assert.deepEqual(errors,[]);
    console.log('PASS: barracks, paid archer and free reassignment; arrow 13; W through ring; X stagger and 65 ground damage; ordinary breath dealt '+(95-afterBreath));
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
