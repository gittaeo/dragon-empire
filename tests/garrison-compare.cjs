// Same first-night wave timings, terrain, seed and budget. Only army purchases
// differ. Run production defense + raid movement at 30 Hz, without hero attacks.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const seed = 1234;
const url = 'http://127.0.0.1:4178/?mode=nights&campaign=long&continue=1&seed='+seed;
const baseline = {
  version:1,night:1,seed,coins:9,towerHp:80,stats:{minTower:80,blocked:0,raidHits:0,impacts:0,intercepted:0,crafted:[]},
  upgrades:{},hero:{level:1,path:'flame',xp:0,kills:0,time:0},bag:{branch:0,stone:0,shard:0,kit:0},
  collected:[],pads:{house_1:1},archerCount:0,archerTrained:0
};
async function compare(browser, composition) {
  const page = await browser.newPage();
  try {
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const dawn = structuredClone(baseline);
    if(composition !== 'reserve') {dawn.pads.barracks=1;dawn.coins-=6;}
    if(composition === 'mixed') {dawn.archerTrained=dawn.archerCount=1;dawn.coins-=3;}
    await page.addInitScript(d=>localStorage.setItem('dragonEmpireExpeditionDawn.v1',JSON.stringify(d)),dawn);
    await page.route('**/game.js', async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:await response.text()+`
        window.measureDefense = () => {
          const dt=1/30;
          let ticks=0,airDamage=0,groundDamage=0;
          while (nights.state.phase==='night' && !nights.state.over && ticks++ < 30*240) {
            nights.update(dt);
            for(const e of [...enemies]) {
              if(!e.parent || !e.userData.nightWave || nights.state.over) continue;
              const before=nights.state.towerHp;
              nights.raidStep(e,dt);
              const damage=before-nights.state.towerHp;
              if(e.userData.raid?.ground) groundDamage+=damage;
              else airDamage+=damage;
            }
          }
          return {tower:Math.max(0,nights.state.towerHp),airDamage,groundDamage,...nights.army.tally,seconds:Math.round(ticks*dt),waves:nights.state.waveI};
        };`});
    });
    await page.goto(url);
    await page.locator('#begin').click();
    assert.equal(await page.evaluate(()=>window.__game.nights.state.coins),dawn.coins);
    await page.evaluate(()=>window.__game.nights.debug.startNight());
    await page.waitForFunction(()=>window.__game.nights.state.phase==='night');
    const result=await page.evaluate(()=>window.measureDefense());
    assert.deepEqual(errors,[]);
    return result;
  } finally {await page.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const results={};
    for(const roster of ['reserve','spears','mixed']) results[roster]=await compare(browser,roster);
    console.table(results);
    assert.ok(results.spears.braces>0 && results.mixed.arrows>0);
    assert.ok(results.mixed.airDamage<results.spears.airDamage,'archers intercept airborne attackers');
    assert.ok(results.spears.groundDamage<results.mixed.groundDamage,'two spears better hold this ground assault');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
