// Seven-day progression smoke. Positions, wave timers, resources and kills are
// controlled by the fixture; this measures transitions and gates, not difficulty.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

(async () => {
  const browser = await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/game.js',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:await response.text()+`
        window.routeQA={
          advanceWave() {
            if(nights.state.phase !== 'night') return;
            for(const e of [...enemies]) if(e.userData.nightWave) killEnemy(e);
            nights.state.waveT = 0;
          },
          async land() {
            const {PAD}=await import('./ground.js');
            player.position.set(PAD.x,ground(PAD.x,PAD.z)+10,PAD.z);
            return gnd.tryLand();
          },
          finishBoss(){damageBoss(boss.userData.hp+1,boss.position);}
        };`});
    });
    await page.goto('http://127.0.0.1:4178/?mode=nights&seed=22');
    await page.waitForFunction(()=>!!window.routeQA);
    const check = (fn, arg) => page.waitForFunction(fn,arg,{timeout:45000});
    await page.getByLabel('풍향탑 원정 · 7밤').check();
    assert.equal(new URL(page.url()).searchParams.get('campaign'),'long');
    await page.locator('#begin').click();
    for(let day=1;day<=7;day++){
      await check(n=>window.__game.nights.state.night===n&&window.__game.nights.state.phase==='day',day);
      if(day===4) {
        const progress=()=>page.evaluate(()=>{
          const g=window.__game,n=g.nights.state;
          return [n.night,n.coins,n.towerHp,n.upgrades,g.hud.level,g.hud.xp,g.hud.path,
            g.ground.world.bag,g.nights.base.pads.map(p=>p.level),n.plan];
        });
        const atDawn=await progress();
        const stored=()=>page.evaluate(()=>localStorage.getItem('dragonEmpireExpeditionDawn.v1'));
        const original=await stored();
        assert.equal(JSON.parse(original).night,4);
        await page.goto('http://127.0.0.1:4178/?mode=nights');
        await page.locator('#campaign-continue').waitFor();
        assert.equal(await stored(),original,'opening the title must preserve the expedition');
        await page.locator('#campaign-continue').click();
        await page.locator('#begin').click();
        assert.deepEqual(await progress(),atDawn,'resume restores the day without collecting income again');
      }
      await page.evaluate(()=>{
        const g=window.__game;g.nights.state.coins+=10;
        g.ground.human.pos.copy(g.ground.positions.bench);
      });
      await page.keyboard.press('e');
      const drake=page.locator('[data-upgrade="drake"]'),wyrm=page.locator('[data-upgrade="wyrm"]');
      await drake.waitFor();
      if(day<3) assert.match(await drake.innerText(),/3번째 낮/);
      if(day<6) assert.match(await wyrm.innerText(),/6번째 낮/);
      if(day===3) await drake.click();
      if(day===6) await wyrm.click();
      assert.equal(await page.evaluate(()=>window.__game.hud.stage),day<3?1:day<6?2:3);
      await page.locator('#craftmenu [data-x]').click();
      await page.evaluate(()=>window.__game.ground.human.pos.copy(window.__game.ground.positions.tower));
      await page.keyboard.press('e');
      await page.locator('[data-night]').click();
      await check(()=>window.__game.nights.state.phase==='night');
      await page.waitForFunction(()=>{
        window.routeQA.advanceWave();
        return window.__game.nights.state.phase!=='night';
      },null,{timeout:60000});
      if(day<7){
        await check(()=>window.__game.nights.state.phase==='await');
        assert.ok(await page.evaluate(()=>window.routeQA.land()));
        await check(()=>window.__game.ground.mode==='landed'&&!window.__game.ground.busy);
        assert.ok(await page.evaluate(()=>window.__game.ground.toHuman()));
        await check(()=>window.__game.nights.state.phase==='day');
        const dawn=page.locator('#dawn-report');
        await dawn.getByRole('button',{name:'아침 기록 닫기'}).click();
      }
    }
    await check(()=>window.__game.nights.state.phase==='boss'&&window.__game.hud.stage===4);
    await page.evaluate(()=>window.routeQA.finishBoss());
    await page.locator('#result').waitFor();
    assert.match(await page.locator('#result-desc').innerText(),/7번째 밤/);
    assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('dragonEmpireExpeditionBest'))?.won));
    assert.equal(await page.evaluate(()=>localStorage.getItem('dragonEmpireNightsBest')),null);
    assert.equal(await page.evaluate(()=>localStorage.getItem('dragonEmpireExpeditionDawn.v1')),'');
    assert.deepEqual(errors,[]);
    console.log('PASS: 7 nights, sages on days 3/6, coronation, boss and expedition record; fixture clears waves');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
