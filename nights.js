// 「풍향탑의 세 밤」 (docs/PIVOT_THREE_NIGHTS.md, 사용자 승인 2026-11-21) — 1주차: 낮 → 밤 → 탑 승패 → 재시작
// 낮: 여성 폴리모프로 공터에서 재료를 모아 작업대에서 '탑 수리' 또는 '방향 방어막'을 만든다.
// 밤: 용으로 이륙해, 예보된 방향에서 풍향탑으로 날아드는 등불 군단(습격자)을 요격한다. 탑 HP 0 → 패배.
// 아침: 진화(1밤 → 드레이크, 2밤 → 웜). 세 번째 밤을 버티면 승리(루세르나·엠페러는 2주차).
import * as T from './vendor/three.module.js';
import {PAD, ZONE} from './ground.js';
import {createFortify} from './fortify.js';
import {createDispatch, orderDispatch, routeFee, finishDispatch, snagKnight, createDispatchScene, showDispatchOrders} from './village-dispatch.js';
import {createBase, BUILD, costText} from './base.js';
import {createArmy, primaryGuardCount} from './army.js';
import {createWindDefense} from './wind-defense.js';
import {campaignFor, EXPEDITION, unlockDay} from './campaign.js';
import {TACTICS} from './defense-tactics.js';

export const NIGHTS_TOTAL = 3;
export const BUILD_COINS = {house: [4, 6], barracks: [6, 8], gate: [5, 8], tower: [6, 8]};
export const SALE_PRICE = {branch: 2, stone: 1, shard: 3};
const ARCHER_COST = 3;
const DEFENSE_REWARD = 6;
const DRAGON_BRANCHES = [
  {name: '진화와 혈통', icon: '◇', nodes: [
    {id: 'drake', night: 2, cost: 4, stage: 2, name: '드레이크 진화', desc: '해츨링에서 진화 · 첫 전투 스킬 해금'},
    {id: 'wyrm', night: 3, cost: 5, stage: 3, requires: 'drake', name: '웜 진화', desc: '드레이크에서 진화 · 두 번째 스킬 해금'},
    {id: 'storm', night: 2, cost: 5, requires: 'drake', name: '폭풍 혈통', desc: '드레이크부터 선택 가능 · 낙뢰 계열 스킬로 전환'},
  ]},
  {name: '추적', icon: '◎', nodes: [
    {id: 'guidance', cost: 4, name: '등불 추적', desc: '조준점 근처 공중 표적에 브레스를 유도'},
    {id: 'lock', requires: 'guidance', night: 2, cost: 5, name: '사냥꾼의 눈', desc: '유도 거리 320 → 420 m · 조준 허용 범위 확대'},
  ]},
  {name: '숨결', icon: '△', nodes: [
    {id: 'reach', cost: 5, name: '넓은 숨결', desc: '스킬 범위 25% 증가'},
    {id: 'breath', requires: 'reach', night: 2, cost: 6, name: '잿불 심장', desc: '브레스와 브레스 기반 스킬 피해 20% 증가'},
  ]},
  ...TACTICS,
];
const DRAGON_SHOP = DRAGON_BRANCHES.flatMap(branch => branch.nodes);
const NIGHT_LESSON = [
  ['등불의 선발대', '나방을 먼저 요격하세요. 기사 예보가 있는 길에 성문과 창병을 준비하세요.'],
  ['사냥꾼의 습격', '나방은 탑을, 기수는 용을 노립니다. 이란에게 첫 진화를 배울 수 있습니다.'],
  ['마지막 공성', '큰 공성꾼이 성문을 빠르게 부숩니다. 두 방향의 성문과 창병을 점검하세요.'],
];
export const DIRS = [{id: 'n', name: '북쪽', a: 0}, {id: 'e', name: '동쪽', a: Math.PI / 2}, {id: 's', name: '남쪽', a: Math.PI}, {id: 'w', name: '서쪽', a: -Math.PI / 2}];
// 밤 n(1~3)의 웨이브: 웨이브 수·크기·간격·속도·습격자 비율
export const NIGHT_PLAN = n => ({waves: 3 + n, size: 4 + n, interval: [25, 22, 20][n - 1] ?? 20, speed: 15 + n, hunters: n - 1}); // v2(DEFENSE_V2_DECISION §3.5): 간격 25/22/20초, 나방 16m/s 내외 // 첫 밤은 사냥꾼 없음(Codex QA: 1밤 처치 0으로 사망) · 2·3밤 속도·간격 상향(사람 조준 봇: 탑 최저 72~80으로 긴장 부족, 11-21)
// 하루 재료: 수리(가지2·돌1)와 방어막(가지1·돌2·파편1)을 동시에 만들 수 없게 → 택일 (Codex 리뷰). 남은 재료는 다음 날로 이월
export const DAY_ITEMS = [['branch', 6], ['stone', 5], ['shard', 1]]; export const DAY_ITEMS_LATER = [['branch', 5], ['stone', 5]]; // §3.3 1낮 6·5·1, 2·3낮 5·5 // 건설 자리 도입: 첫날 목책+망루 또는 목책+집 등 선택지
// 셋째 밤 피날레 (NIGHTS_WEEK2.md P0): 웨이브 정리 → 엠페러 진화·대관식 → 루세르나(세 밤 전용 HP) → 격파 시 승리
// 보스 HP 가설: Codex 입력 봇(거의 완벽 조준) 15000HP → 11.1초 ≈ 1350 DPS. 사람 명중률 ~30% 가정 시 ~400 DPS × 목표 90~150초(NIGHTS_BOSS.md) ≈ 45000. 사람 플레이테스트로 조정
export const FINALE = {bossHp: 65000, boltDamage: .01}; // boltDamage: 보스 탄 1발 = 최대 HP 비율 (탐험 모드 .04 → 봇 비회피 21초 사망, Codex 보스 봇) · HP 45000→65000(사람 조준 봇 36~38초 승리, 목표 사람 90~150초) · 탄 1.5%→1%(65000에서 비회피 봇 42초 사망)
// 탑은 지난 습격으로 손상된 채 시작 → 첫 낮부터 수리/방어막 택일이 성립 (Codex 입력 봇: HP 100이면 수리 불가)
export const TOWER_START = 80;
export const DAY_SEC = 60, TOWER_MAX = 100, RAID_DAMAGE = 5, SHIELD_CHARGES = 6, SHIELD_R = 34; // 목책 반경: 압축 기지(건설 자리 바깥)
// 세 밤 적 HP 고정표 (용 진화와 분리) · 지상 사슬 기사 (§3.4, 시작값)
export const ENEMY_HP = {moth: [20, 35, 50], knight: [60, 100, 140], rider: [60, 60, 90], siege: [210, 210, 275]};
export const AIR_GROWTH = {moth: [1.15, 1.28, 1.4], rider: [1.3, 1.52, 1.76]};
export const KNIGHT = {speed: 4.5, siegeSpeed: 3, hitSoldier: 12, hitGate: 12, siegeGate: 30, siegeArea: 9, rate: 1.5, siegeRate: 2.4, towerHit: 6, towerRate: 2, spawnR: 150, gateR: 36, towerR: 9, size: .5, siegeSize: .7};
export const GATE_R = 34;
export const RECIPES_N = {
  repair: {name: '탑 수리', items: {branch: 1, stone: 1}, desc: '풍향탑 +25'},
  shield: {name: '목책 방벽', items: {branch: 1, stone: 2, shard: 1}, desc: '그 방향 습격 6회 막음'},
};
// 예보: 밤마다 서로 다른 두 방향 (판마다 무작위)
export function forecast(rand = Math.random) { const i = Math.floor(rand() * 4), j = (i + 1 + Math.floor(rand() * 3)) % 4; return [DIRS[i], DIRS[j]]; }
// ── 시드 기반 웨이브 (docs/NIGHTS_WAVES.md, Codex 설계) ──
// PRNG: mulberry32. 스트림 시드: FNV-1a 32비트로 `${runSeed}:${night}:${tag}` 해시 (버전 1 고정)
export const WAVES_VERSION = 3;
export function mulberry32(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function streamSeed(runSeed, night, tag) { let h = 0x811c9dc5; for (const c of `${runSeed >>> 0}:${night}:${tag}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h; }
export const rngFor = (runSeed, night, tag) => mulberry32(streamSeed(runSeed, night, tag));
export function parseSeed(str) { if (str == null || !/^\d{1,10}$/.test(str)) return null; const n = Number(str); return n <= 0xffffffff ? n : null; }
// 패턴: alternate(A,B,A,B…) · focus(A,A,B,A… 한쪽 집중) / 수정자: escort(사냥꾼 호위, 2밤~) · rush(마지막 파 한 방향 돌진 ×1.15, 2밤~)
export const RUSH_SPEED = 1.15;
// 대본 (DEFENSE_V2_DECISION §3.5): [방향, 나방, 기사, 기수, 공성꾼, 수정자]
export const WAVE_SCRIPT = {
  1: [['A', 5, 0, 0, 0], ['B', 5, 0, 0, 0], ['A', 3, 3, 0, 0], ['B', 6, 0, 0, 0]],
  2: [['A', 6, 0, 0, 0], ['B', 5, 0, 1, 0], ['A', 4, 3, 0, 0], ['B', 4, 3, 1, 0], ['A', 5, 2, 0, 1, 'rush']],
  3: [['A', 7, 0, 1, 0], ['B', 4, 4, 0, 0], ['A', 6, 3, 0, 0], ['B', 4, 3, 1, 1], ['A', 5, 3, 0, 0], ['B', 6, 3, 0, 1]],
};
export function buildWaves({night, runSeed, dirs, campaign = 'quick'}) {
  const r = rngFor(runSeed, night, 'pattern'), swap = night > 1 && r() < .5; // 1밤은 고정(지상은 A만), 2·3밤은 A/B 배정만 시드 무작위
  const A = dirs[swap ? 1 : 0], B = dirs[swap ? 0 : 1];
  const chapter = campaign === 'long' ? EXPEDITION[night - 1] : null;
  const script = chapter?.waves ?? WAVE_SCRIPT[chapter?.rank ?? night] ?? WAVE_SCRIPT[3];
  const waves = script.map(([ab, moth, knight, rider, siege, mod], index) => ({index, dir: (ab === 'A' ? A : B).id, moth, knight, rider, siege,
    count: moth + knight + rider + siege, hunters: rider, speedMultiplier: mod === 'rush' ? RUSH_SPEED : 1, modifier: mod || null}));
  return {version: WAVES_VERSION, seed: runSeed >>> 0, pattern: 'script', waves};
}
// 예보 합계: 방향별 종류 수 (예보 칩과 스폰이 같은 데이터에서 나옴)
export function forecastTotals(plan) { const t = {}; for (const w of plan.waves) { const o = t[w.dir] ||= {moth: 0, knight: 0, rider: 0, siege: 0}; o.moth += w.moth; o.knight += w.knight; o.rider += w.rider; o.siege += w.siege; } return t; }
// ── 루세르나의 풍향탑 공격: 등불 낙하 (docs/NIGHTS_BOSS.md, Codex 설계 · 수치는 가설) ──
export const TOWER_ASSAULT = {initialDelay: 10, cooldown: 20, telegraph: 4, travel: 5, damage: 12, projectileHp: 300, maxActive: 1, shieldPolicy: 'no-block'};
// 순수 상태 머신: idle → telegraph → travel → (resolve) → idle. 쿨다운은 해결 시점부터.
export function createAssault(cfg = TOWER_ASSAULT) { return {cfg, state: 'idle', t: cfg.initialDelay, id: 0, results: {}}; }
export function assaultStep(A, dt) {
  const ev = [];
  if (A.state === 'idle') { A.t -= dt; if (A.t <= 0) { A.state = 'telegraph'; A.id++; A.t = A.cfg.telegraph; ev.push({kind: 'tower_assault', id: A.id, phase: 'telegraph', remaining: A.t}); } }
  else if (A.state === 'telegraph') { A.t -= dt; if (A.t <= 0) { A.state = 'travel'; A.t = A.cfg.travel; ev.push({kind: 'tower_assault', id: A.id, phase: 'travel', remaining: A.t}); } }
  return ev;
}
// id별 결과는 한 번만 (중복 피해 금지). 반환: 이벤트 또는 null
export function assaultResolve(A, id, result) {
  if (A.state !== 'travel' || id !== A.id || A.results[id]) return null;
  A.results[id] = result; A.state = 'idle'; A.t = A.cfg.cooldown;
  return {kind: 'tower_assault', id, phase: 'resolved', result};
}
export function angleDiff(a, b) { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); }

export function createNights(ctx) {
  const {scene, gnd, tod} = ctx, towerPos = gnd.positions.tower.clone(), v = new T.Vector3();
  const runSeed = (ctx.seed ?? Math.floor(Math.random() * 0x100000000)) >>> 0;
  const route = campaignFor(ctx.campaign);
  const S = {phase: 'day', night: 1, t: DAY_SEC, towerHp: TOWER_START, dirs: forecast(rngFor(runSeed, 1, 'forecast')), shields: {}, waveI: 0, waveT: 0, raiders: 0, over: false, crafted: 0, best: null, seed: runSeed, plan: null, assault: null, gates: {}, dragonKills: 0, coins: 0, upgrades: {},
    campaign: route.id, totalNights: route.nights,
    stats: {minTower: TOWER_START, blocked: 0, raidHits: 0, intercepted: 0, impacts: 0, crafted: []}}; // 플레이테스트 기록용 (PLAYTEST_KIT.md)
  const rank = () => S.campaign === 'long' ? EXPEDITION[S.night - 1].rank : S.night;
  const planForDay = () => buildWaves({night: S.night, runSeed, dirs: S.dirs, campaign: S.campaign});
  function selectCampaign(id) {
    if (S.phase !== 'day' || S.night !== 1) return;
    const selected = campaignFor(id);
    S.campaign = selected.id; S.totalNights = selected.nights;
    S.plan = planForDay(); showForecast();
  }
  console.info(`[세 밤] seed=${runSeed} waves v${WAVES_VERSION}`);
  // 탑 HP 바
  const bar = document.createElement('div'); bar.id = 'towerbar'; bar.innerHTML = '<b>풍향탑</b><i><span></span></i><small></small>'; document.getElementById('hud').appendChild(bar);
  const signal = document.createElement('button');
  signal.id = 'rally-command'; signal.type = 'button'; signal.hidden = true;
  signal.textContent = 'T · 창병 재집결 (밤마다 1회)';
  signal.onclick = () => rally();
  bar.appendChild(signal);
  const strikeButton = document.createElement('button');
  strikeButton.id = 'wind-command'; strikeButton.type = 'button'; strikeButton.hidden = true;
  strikeButton.textContent = 'X · 바람 강타'; strikeButton.onclick = () => windStrike();
  document.getElementById('hud').appendChild(strikeButton);
  const fort = createFortify({scene, groundAt: ctx.groundAt, towerPos, radius: SHIELD_R, segments: SHIELD_CHARGES, burst: ctx.burst, sfx: ctx.sfx});
  const base = createBase({scene, groundAt: ctx.groundAt, towerPos, DIRS, burst: ctx.burst, sfx: ctx.sfx,
    hitEnemy:(enemy, amount, source) => {
      if (source === 'archer') army.tally.arrows++;
      return ctx.hitEnemy(enemy, amount, source);
    }});
  const dispatchScene = createDispatchScene(scene, base, ctx.groundAt);
  const army = createArmy({scene, camera:ctx.camera, groundAt: ctx.groundAt, towerPos, hitEnemy: ctx.hitEnemy, launchArrow: base.launchArrow, burst: ctx.burst, sfx: ctx.sfx, upgrades:()=>S.upgrades, dragon:ctx.playerPosition});
  const wind = createWindDefense({scene, camera:ctx.camera, towerPos, groundAt:ctx.groundAt, playerPosition:ctx.playerPosition,
    upgrades:()=>S.upgrades, targets:ctx.raiders, damage:ctx.groundStrike, pulse:ctx.pulse, banner:ctx.banner, sfx:ctx.sfx, burst:ctx.burst, shake:ctx.shake});
  const windStrike = () => S.phase === 'night' && !S.over && ctx.canCommand() && wind.strike();
  base.build('house_1', true); // 세라의 집: 시작부터 주민 2 (§3.1)
  const keeper = gnd.makePerson(0x294c64, 0xd9af87, 0x293334, 'dragon-keeper');
  keeper.position.copy(gnd.positions.bench);
  keeper.rotation.y = Math.PI / 4;
  const KN = {n: '북', e: '동', s: '남', w: '서'};
  // 주민·병사 갱신: 병사 = min(주민, 막사 정원), 남는 주민 = 일꾼
  let archerCount = 0, archerTrained = 0;
  function refreshPeople() { const res = base.residents(), bk = base.barracks(), recruits = bk ? Math.min(res, bk.cap) : 0;
    S.residents = res; S.soldierCap = bk ? bk.cap : 0; S.workers = res - recruits;
    const post = base.pad('barracks').pos;
    army.setSoldiers(recruits - archerCount, bk ? bk.hp : 80, post); army.setArchers(archerCount, post); army.setResidents(base.homes()); }
  // 길 표식: 4방향 횃불 기둥 + r70 깃발 (지상 적이 오는 길)
  { const post = new T.CylinderGeometry(.12, .15, 2.6, 6), postM = new T.MeshStandardMaterial({color: 0x4e331c}), fireM = new T.MeshBasicMaterial({color: 0xffa04a});
    for (const d of DIRS) for (const r of [44, 56, 68]) for (const s of [-3.5, 3.5]) { const x = towerPos.x + Math.sin(d.a) * r + Math.cos(d.a) * s, z = towerPos.z - Math.cos(d.a) * r + Math.sin(d.a) * s;
      const g = new T.Group(); const p = new T.Mesh(post, postM); p.position.y = 1.3; g.add(p); const f = new T.Mesh(new T.SphereGeometry(.22, 8, 6), fireM); f.position.y = 2.7; g.add(f); g.position.set(x, ctx.groundAt(x, z), z); scene.add(g); } }
  const setBar = () => { fort.setTowerHp(Math.max(0, S.towerHp) / TOWER_MAX);
    S.stats.minTower = Math.min(S.stats.minTower, Math.max(0, Math.ceil(S.towerHp)));
    bar.querySelector('span').style.width = Math.max(0, S.towerHp) + '%'; bar.classList.toggle('low', S.towerHp < 35);
    const gt = Object.entries(S.gates).map(([id, g]) => `${KN[id]}문 ${Math.max(0, Math.ceil(g.hp))}`).join(' · ');
    bar.querySelector('small').textContent = `${Math.ceil(Math.max(0, S.towerHp))} / ${TOWER_MAX}` + (gt ? ' · ' + gt : '') + ` · 금화 ${S.coins} · 주민 ${S.residents || 0} · 창병 ${S.phase === 'night' || S.phase === 'boss' ? army.alive + '/' : ''}${army.soldiers.length} · 궁수 ${archerCount}`;
  };
  const hasBreach = () => Object.values(S.gates).some(gate => gate.hp <= 0);
  function rally() {
    if (S.phase !== 'night' || S.over || S.rallyUsed || ctx.canCommand?.() === false) return false;
    const count = army.regroup();
    const moved = hasBreach() ? army.fallBack() : 0;
    if (!count && !moved) return false;
    S.rallyUsed = true;
    const orders = [count && `창병 ${count}명 복귀`, moved && `생존 창병 ${moved}명 풍향탑으로 후퇴`].filter(Boolean);
    ctx.banner('창병 재집결', orders.join(' · '), 2.6);
    ctx.sfx?.('day_start');
    signal.hidden = true;
    setBar();
    return true;
  }
  const fc = document.createElement('div'); fc.id = 'forecast'; fc.hidden = true; document.getElementById('hud').appendChild(fc);
  const dawn = document.createElement('aside');
  dawn.id = 'dawn-report';
  dawn.hidden = true;
  dawn.innerHTML = '<div role="status"><strong></strong><p></p><p></p></div><button type="button" aria-label="아침 기록 닫기">×</button>';
  document.getElementById('hud').appendChild(dawn);
  dawn.querySelector('button').onclick = () => { dawn.hidden = true; };
  let dawnTime = 0;
  const nightKillsBy = {dragon: 0, soldier: 0, tower: 0, archer: 0};
  let towerAtDusk = TOWER_START;
  const fieldReport = document.createElement('div');
  fieldReport.id = 'field-report'; fieldReport.hidden = true; bar.querySelector('small').after(fieldReport);
  function reportArmy(battle) {
    fieldReport.hidden = !battle || (!army.soldiers.length && !archerCount);
    if (fieldReport.hidden) return;
    const text = [army.soldiers.length && `창병 저지 ${army.tally.braces}회`, archerCount && `궁수 명중 ${army.tally.arrows}발`].filter(Boolean).join(' · ');
    if (fieldReport.textContent !== text) fieldReport.textContent = text;
  }
  function showDawn(income, restored) {
    const [tower, rewards] = dawn.querySelectorAll('p');
    const fallen = army.soldiers.length - army.alive;
    dawn.querySelector('strong').textContent = `${S.night - 1}번째 밤을 버텼습니다`;
    tower.textContent = `풍향탑 ${Math.ceil(towerAtDusk)} → ${Math.ceil(S.towerHp)} · 처치 용 ${nightKillsBy.dragon} / 망루 ${nightKillsBy.tower} / 창병 ${nightKillsBy.soldier} / 궁수 ${nightKillsBy.archer}`;
    if (army.tally.braces || army.tally.arrows) tower.append(` · 창병 저지 ${army.tally.braces}회 · 궁수 명중 ${army.tally.arrows}발`);
    rewards.textContent = [`수입 금화 ${DEFENSE_REWARD + S.workers} (방어 보상 ${DEFENSE_REWARD} + 일꾼 ${S.workers})` + (Object.keys(income).length ? ' · ' + costText(income) : ''), restored && '성문 복구 ' + restored, fallen && '병사 복귀 ' + fallen].filter(Boolean).join(' · ');
    const duty = S.dispatch;
    if (duty?.destination) {
      const road = duty.routes.find(r => r.id === duty.destination).name;
      rewards.append(duty.order === 'convoy' ? ` · ${road} 수레가 피란민을 옮겼습니다` : ` · ${road} 공병대가 기사 ${2-duty.cords}명을 저지했습니다`);
    }
    dawnTime = 6;
    dawn.hidden = false;
  }
  function showForecast() { if (!S.plan) { fc.hidden = true; return; } const t = forecastTotals(S.plan);
    fc.innerHTML = '<b>오늘 밤</b>' + Object.entries(t).map(([id, o]) => `<span>${DIRS.find(d => d.id === id).name} · 나방 ${o.moth}${o.knight ? ' · <em>기사 ' + o.knight + '</em>' : ''}${o.rider ? ' · 기수 ' + o.rider : ''}${o.siege ? ' · <em>공성꾼 ' + o.siege + '</em>' : ''}</span>`).join(''); fc.hidden = false; }
  const raidOrbGeo = new T.SphereGeometry(1.1, 10, 8), raidOrbMat = new T.MeshBasicMaterial({color: 0xff3a2a, transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false});
  // 습격자 위치 표시: 화면 안이면 붉은 표식, 밖이면 화면 가장자리 화살표 (가까운 8마리)
  const marks = document.createElement('div'); marks.id = 'raidmarks'; document.body.appendChild(marks);
  const pool = Array.from({length: 8}, () => { const d = document.createElement('i'); marks.appendChild(d); return d; });
  const pv = new T.Vector3();
  function updateMarks() {
    const cam = ctx.camera, list = S.phase === 'night' || S.phase === 'boss' ? ctx.raiders() : [];
    const priority = e => e.userData.assault ? 0 : e.userData.raid?.ground ? 3 : e.userData.kind === 'rider' ? 2 : 1;
    list.sort((a, b) => priority(a) - priority(b) || a.position.distanceToSquared(towerPos) - b.position.distanceToSquared(towerPos));
    const W = innerWidth, H = innerHeight, m = 64, mt = W > 520 ? 130 : 150; // 위 여백: 제목·탑 바·패널 아래
    pool.forEach((el, i) => {
      const e = list[i]; if (!e) { el.style.display = 'none'; return; }
      pv.copy(e.position).project(cam); const behind = pv.z > 1;
      let x = (pv.x * .5 + .5) * W, y = (-pv.y * .5 + .5) * H; const on = !behind && x > m && x < W - m && y > mt && y < H - m;
      if (!on) { let dx = x - W / 2, dy = y - H / 2; if (behind) { dx = -dx; dy = -dy; } const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-3), (H / 2 - (dy < 0 ? mt : m)) / Math.abs(dy || 1e-3)); x = W / 2 + dx * k; y = H / 2 + dy * k; el.style.transform = `translate(${x}px,${y}px) rotate(${Math.atan2(dy, dx)}rad)`; el.className = 'edge' + (e.userData.assault ? ' as' : ''); }
      else { el.style.transform = `translate(${x}px,${y}px)`; el.className = 'on' + (e.userData.assault ? ' as' : ''); }
      el.classList.toggle('ground-raid', !!e.userData.raid?.ground);
      el.classList.toggle('lit-target', e.userData.lit > 0);
      el.style.display = 'block';
    });
  }
  const warnRing = new T.Mesh(new T.RingGeometry(40, 50, 64), new T.MeshBasicMaterial({color: 0xff8a1a, transparent: true, opacity: .7, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending}));
  warnRing.rotation.x = -Math.PI / 2; warnRing.visible = false; scene.add(warnRing);
  const warnBeam = new T.Mesh(new T.CylinderGeometry(7, 7, 420, 12, 1, true), new T.MeshBasicMaterial({color: 0xff8a1a, transparent: true, opacity: .35, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending}));
  warnBeam.visible = false; scene.add(warnBeam);
  const pathGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]);
  const pathLine = new T.Line(pathGeo, new T.LineBasicMaterial({color: 0xffa31a, transparent: true, opacity: .85, depthWrite: false, blending: T.AdditiveBlending}));
  pathLine.frustumCulled = false; pathLine.visible = false; scene.add(pathLine);
  const setWarn = on => { warnRing.visible = warnBeam.visible = on; if (!on) pathLine.visible = false; };
  const assaultOrbMat = new T.MeshBasicMaterial({color: 0xff9a1a, transparent: true, opacity: .95, blending: T.AdditiveBlending, depthWrite: false});
  const towerTop = () => towerPos.clone().add(new T.Vector3(0, 14, 0));
  function onAssaultEvent(ev) {
    if (!ev) return;
    if (ev.phase !== 'telegraph') ctx.stopSfx?.('assault_warn');
    if (ev.phase === 'telegraph') { warnRing.position.set(towerPos.x, ctx.groundAt(towerPos.x, towerPos.z) + 1.5, towerPos.z); warnBeam.position.set(towerPos.x, warnRing.position.y + 210, towerPos.z); setWarn(true); ctx.banner('루세르나가 풍향탑을 노립니다', '루세르나와 풍향탑 사이로 이동해 주황 등불을 요격하세요', 3); ctx.sfx?.('assault_warn'); }
    else if (ev.phase === 'travel') {
      const bp = ctx.bossPos?.(); if (!bp) { onAssaultEvent(assaultResolve(S.assault, ev.id, 'cancelled')); return; }
      const e = ctx.makeEnemy(bp.x, bp.y - 6, bp.z, 'moth'); e.scale.multiplyScalar(1.6);
      e.userData.hp = e.userData.maxHp = S.assault.cfg.projectileHp; e.userData.nightWave = true;
      e.userData.assault = {id: ev.id, t: 0, start: e.position.clone()};
      const orb = new T.Mesh(raidOrbGeo, assaultOrbMat); orb.scale.setScalar(4 / Math.max(.5, e.scale.y)); e.add(orb);
    }
    else if (ev.phase === 'resolved') {
      setWarn(false);
      if (ev.result === 'intercepted') { ctx.banner('요격!', '풍향탑을 지켰다', 1.2); ctx.sfx?.('assault_intercept'); }
    }
  }
  // 예보 표시: 하늘에 방향별 붉은 등불 기둥
  const omen = [];
  function showOmens() { for (const o of omen) scene.remove(o); omen.length = 0; for (const d of S.dirs) { const p = towerPos.clone().addScaledVector(dirVec(d.a).clone(), 300); const m = new T.Mesh(new T.CylinderGeometry(4, 4, 500, 10, 1, true), new T.MeshBasicMaterial({color: 0xff5a2a, transparent: true, opacity: .2, blending: T.AdditiveBlending, depthWrite: false})); m.position.set(p.x, ctx.groundAt(p.x, p.z) + 250, p.z); scene.add(m); omen.push(m); } }
  // 방향 벡터: a=0 이면 북쪽(-Z)
  const dirVec = a => v.set(Math.sin(a), 0, -Math.cos(a)); // 북=-Z, 동=+X (Codex 리뷰로 동서 반전 수정)

  // 낮: 재료 재배치
  function saveDawn() {
    if (S.campaign !== 'long') return;
    ctx.saveDawn?.({seed:runSeed, night:S.night, coins:S.coins, towerHp:S.towerHp,
      upgrades:S.upgrades, stats:S.stats, bag:gnd.world.bag, collected:gnd.world.collected,
      pads:Object.fromEntries(base.pads.map(p => [p.id,p.level])), archerCount, archerTrained});
  }
  function startDay(restored = false) {
    if (!restored) S.archerFront = '';
    S.phase = 'day'; S.dayCue = true; S.t = 0; S.crafted = 0; S.dirs = forecast(rngFor(runSeed, S.night, 'forecast')); showOmens();
    tod.setHour(12);
    // 아침 수입: 풍향탑 방어 보상 + 일꾼당 금화 1 + 용 기여 처치 6당 파편 1(상한 3)
    if (S.night > 1 && !restored) { const w = S.workers || 0, got = {}, sh = Math.min(3, Math.floor((S.dragonKills || 0) / 6)); if (sh) got.shard = sh;
      for (const [k, n] of Object.entries(got)) gnd.world.bag[k] = (gnd.world.bag[k] || 0) + n;
      S.coins += DEFENSE_REWARD + w;
      showDawn(got, Object.values(S.gates).filter(g => g.hp < g.max).length);
    }
    S.nightKills = 0; S.dragonKills = 0;
    // 성문은 아침마다 무료 복구, 병사는 전원 복귀
    for (const p of base.pads) if (p.type === 'gate' && p.level) { const m = base.info(p).hp; S.gates[p.dir.id] = {hp: m, max: m}; fort.buildWall(p.dir, .3, 6); base.gateState(p.dir.id, 1); }
    refreshPeople(); army.morning();
    S.plan = planForDay(); showForecast();
    const tt = forecastTotals(S.plan), gk = Object.entries(tt).filter(([, o]) => o.knight + o.siege).map(([id]) => DIRS.find(d => d.id === id).name);
    S.dispatch = createDispatch(S.night, S.dirs, tt);
    dispatchScene.reset(); dispatchScene.sync(S.dispatch, 'day');
    ctx.banner(`${S.night}번째 낮`, `오늘 밤 ${S.dirs.map(d => d.name).join('·')}${gk.length ? ' — 걸어오는 기사: ' + gk.join('·') : ''}`, 3.8);
    setBar();
    if (restored) for (let day = 1; day < S.night; day++) placeResources(day);
    placeResources(S.night);
    if (S.night > 1 && !restored) saveDawn();
    ctx.onPhase?.('day');
    if (S.night === 1) { TU.bag0 = bagSum(); tutorStep(canCraft() ? 3 : 1); } else tutorStep(99);
  }
  function placeResources(day) {
    const bx = towerPos.x - ZONE.x, bz = towerPos.z - ZONE.z, ITEMS = day === 1 ? DAY_ITEMS : DAY_ITEMS_LATER;
    let k = 0; const total = ITEMS.reduce((a, [, n]) => a + n, 0);
    const starter = {branch0: [-1, 33], branch1: [-4, 26], stone0: [3, 31]};
    for (const [type, n] of ITEMS) for (let i = 0; i < n; i++, k++) {
      const a = k / total * Math.PI * 2 + day + .2, r = 40 + (k % 3) * 8;
      const [x, z] = (day === 1 && starter[type + i]) || [Math.sin(a) * r, -Math.cos(a) * r];
      gnd.addGather(`n${day}_${type}${i}`, type, bx + x, bz + z);
    }
  }
  function startNight() {
    dispatchScene.sync(S.dispatch, 'dusk');
    S.rallyUsed = false;
    dawn.hidden = true;
    menu.hidden = true;
    towerAtDusk = S.towerHp;
    nightKillsBy.dragon = nightKillsBy.soldier = nightKillsBy.tower = nightKillsBy.archer = 0;
    army.tally.braces = army.tally.arrows = 0;
    S.phase = 'dusk'; S.t = 2.2; tod.setHour(19); ctx.banner(`${S.night}번째 밤`, `${S.dirs.map(d => d.name).join('·')}에서 등불 군단이 온다`, 2.4); ctx.sfx?.('dusk');
    if (S.night === 1) tutorStep(6);
    const [primary, secondary] = groundFronts();
    army.deploy(primary || S.dirs[0], secondary, S.gates);
    const totals = forecastTotals(S.plan);
    const airCount = dir => (totals[dir.id]?.moth || 0) + (totals[dir.id]?.rider || 0);
    army.deployArchers([...S.dirs].sort((a,b) => airCount(b) - airCount(a)), S.archerFront);
    wind.deploy(S.dirs);
    fc.hidden = true;
    S.retry = 0; // 실제 변신·이륙은 update의 dusk 단계에서 게임 시간으로 재시도
  }
  function groundFronts() {
    const totals = forecastTotals(S.plan);
    const threat = dir => (totals[dir.id]?.knight || 0) + 2 * (totals[dir.id]?.siege || 0);
    return S.dirs.filter(dir => threat(dir) > 0).sort((a, b) => threat(b) - threat(a));
  }
  function beginWaves() { if (S.night === 1) tutorStep(7); S.phase = 'night'; tod.setHour(22); S.waveI = 0; S.waveT = 1.5; S.raiders = 0; S.plan ??= planForDay(); S.spawnRng = rngFor(runSeed, S.night, 'spawn'); ctx.onPhase?.('night'); }
  function spawnWave() {
    const stage = rank();
    const plan = NIGHT_PLAN(stage), w = S.plan.waves[S.waveI], d = DIRS.find(x => x.id === w.dir), base = dirVec(d.a).clone(), rnd = S.spawnRng;
    const HPN = k => ENEMY_HP[k][stage - 1];
    const air = w.moth + w.rider;
    for (let i = 0; i < air; i++) {
      const hunter = i < w.rider, side = (i - air / 2) * 18;
      const p = towerPos.clone().addScaledVector(base, 320 + rnd() * 40).add(v.set(-base.z * side, 0, base.x * side));
      p.y = ctx.groundAt(p.x, p.z) + (hunter ? 60 + rnd() * 20 : 25 + rnd() * 15);
      const kind = hunter ? 'rider' : 'moth';
      const e = ctx.makeEnemy(p.x, p.y, p.z, kind, AIR_GROWTH[kind][stage - 1]);
      e.userData.hp = e.userData.maxHp = HPN(kind);
      if (!hunter) { e.userData.raid = {dir: d, speed: plan.speed * w.speedMultiplier * (.9 + rnd() * .2)}; S.raiders++; const orb = new T.Mesh(raidOrbGeo, raidOrbMat); orb.position.y = 3.2 / Math.max(.5, e.scale.y); orb.scale.setScalar(1 / Math.max(.5, e.scale.y)); e.add(orb); }
      e.userData.nightWave = true;
    }
    for (let i = 0; i < w.knight + w.siege; i++) {
      const lane = (i - (w.knight + w.siege - 1) / 2) * 3;
      spawnKnight(d, i < w.siege, lane, HPN(i < w.siege ? 'siege' : 'knight'), i * (S.night === 1 ? 2.7 : 2.1));
    }
    const tag = w.modifier === 'rush' ? ' · 돌진!' : '';
    const parts = [w.moth && `나방 ${w.moth}`, w.knight && `기사 ${w.knight}`, w.rider && `기수 ${w.rider}`, w.siege && `공성꾼 ${w.siege}`].filter(Boolean).join(' · ');
    ctx.banner(`습격 ${S.waveI + 1} / ${S.plan.waves.length}${tag}`, `${d.name}에서 ${parts}${w.knight + w.siege ? ' — 성문을 지켜라' : ''}`, w.modifier === 'rush' ? 2 : 1.6);
    if (w.modifier === 'rush') { ctx.shake?.(.3); ctx.sfx?.('wave_rush'); }
    S.waveI++;
  }
  // ── 사슬 기사 (지상): 길 웨이포인트 r150 → r70 → 성문 앞 r36 → 탑 r9 (§3.4) ──
  const roadPt = (a, r, lane) => { const x = towerPos.x + Math.sin(a) * r + Math.cos(a) * lane, z = towerPos.z - Math.cos(a) * r + Math.sin(a) * lane; return new T.Vector3(x, ctx.groundAt(x, z), z); };
  function spawnKnight(d, siege, lane, hp, marchDelay) {
    const p = roadPt(d.a, KNIGHT.spawnR + S.spawnRng() * 6, lane), e = ctx.makeEnemy(p.x, p.y + 3, p.z, 'knight'), u = e.userData;
    e.scale.multiplyScalar((siege ? KNIGHT.siegeSize : KNIGHT.size) * (1.05 + rank() * .05) / (u.grow || 1)); e.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(e); u.foot = e.position.y - box.min.y; u.radius = Math.max(1, (box.max.x - box.min.x) * .35);
    if (siege) e.traverse(o => { if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.emissive?.set(0x7a1a10); } });
    u.hp = u.maxHp = hp; u.nightWave = true; u.raid = {dir: d, ground: true, siege, lane, marchDelay, cd: 0, walk: S.spawnRng() * 6};
    e.position.y = p.y + u.foot + Math.abs(Math.sin(u.raid.walk)) * .3;
    const lamp = new T.Mesh(raidOrbGeo, raidOrbMat); lamp.scale.setScalar(.35 / Math.max(.2, e.scale.y)); lamp.position.y = (box.max.y - box.min.y - u.foot + .3) / e.scale.y; e.add(lamp);
    S.raiders++;
  }
  function knightStep(e, r, dt) {
    if (r.braceCd > 0) r.braceCd -= dt;
    if (r.stagger > 0) { r.stagger -= dt; return; }
    if (r.marchDelay > 0) { r.marchDelay -= dt; return; }
    const u = e.userData, a = r.dir.a, dist = Math.hypot(e.position.x - towerPos.x, e.position.z - towerPos.z), gate = S.gates[r.dir.id];
    if (snagKnight(S.dispatch, r, dist)) {
      dispatchScene.used(S.dispatch.cords);
      ctx.burst(e.position, 0xffb267, 15, 5, .8); ctx.sfx?.('wood_break', e.position);
      ctx.banner(`${r.dir.name} 발목줄 발동`, `기사 3초 정지 · 남은 줄 ${S.dispatch.cords}개`, 1.4);
      return;
    }
    r.cd -= dt;
    // 대상: 4m 안 병사 → 성문(HP>0, 성문 앞 도착) → 탑
    let foe = null, nearestSoldier = 4 + u.radius;
    for (const s of army.soldiers) {
      if (s.state === 'down' || army.isCovered(s, S.gates)) continue;
      const distance = s.mesh.position.distanceTo(e.position);
      if (distance < nearestSoldier) { nearestSoldier = distance; foe = s; }
    }
    let goal = null, act = null;
    if (foe) { goal = foe.mesh.position; act = 'soldier'; }
    else if (gate && gate.hp > 0 && dist <= KNIGHT.gateR + 1.5) act = 'gate';
    else if (dist <= KNIGHT.towerR + 1) act = 'tower';
    else goal = roadPt(a, dist > 72 ? 70 : gate && gate.hp > 0 ? KNIGHT.gateR : KNIGHT.towerR, r.lane);
    if (goal) { const to = new T.Vector3(goal.x - e.position.x, 0, goal.z - e.position.z), L = to.length(), stop = act === 'soldier' ? 1.6 + u.radius : .3;
      if (L > stop) { e.position.addScaledVector(to.divideScalar(L), Math.min(L - stop, (r.siege ? KNIGHT.siegeSpeed : KNIGHT.speed) * dt)); r.walk += dt * 6; } }
    const tgt = goal || (act === 'gate' ? roadPt(a, GATE_R, 0) : towerPos);
    e.lookAt(tgt.x, e.position.y, tgt.z); e.rotateY(Math.PI);
    e.position.y = ctx.groundAt(e.position.x, e.position.z) + u.foot + Math.abs(Math.sin(r.walk)) * .3; e.rotation.z = Math.sin(r.walk) * .07;
    if (r.cd > 0) return;
    if (act === 'soldier') {
      if (Math.hypot(foe.mesh.position.x - e.position.x, foe.mesh.position.z - e.position.z) > 2.2 + u.radius) return;
      r.cd = r.siege ? KNIGHT.siegeRate : KNIGHT.rate;
      army.hurt(foe, r.siege ? KNIGHT.siegeArea : KNIGHT.hitSoldier);
      if (r.siege) {
        ctx.burst(e.position, 0xf18a44, 14, 8, .6);
        for (const s of army.soldiers) if (s !== foe && s.state !== 'down' && !army.isCovered(s, S.gates) && s.mesh.position.distanceTo(e.position) < 4) army.hurt(s, KNIGHT.siegeArea);
      }
      ctx.sfx?.('hit', e.position, .5);
    }
    else if (act === 'gate') { r.cd = KNIGHT.rate; gate.hp -= r.siege ? KNIGHT.siegeGate : KNIGHT.hitGate; const gp = roadPt(a, GATE_R, 0); ctx.burst(gp.clone().add(new T.Vector3(0, 2, 0)), 0xc8a676, 14, 8, .5); ctx.sfx?.('tower_hit', gp);
      fort.hitWall(r.dir.id, Math.ceil(Math.max(0, gate.hp) / gate.max * 6)); if (gate.hp <= 0) { gate.hp = 0; base.gateState(r.dir.id, 0); ctx.banner(`${r.dir.name} 성문이 무너졌습니다`, '지상 기사가 풍향탑으로 향합니다', 2); ctx.shake(.4); } setBar(); }
    else if (act === 'tower') { r.cd = KNIGHT.towerRate; S.stats.raidHits++; S.towerHp -= S.night === 1 ? 4 : KNIGHT.towerHit; setBar(); ctx.burst(towerPos.clone().add(new T.Vector3(0, 2, 0)), 0xff6a2a, 20, 10, .6); ctx.sfx?.('tower_hit', towerPos); if (S.towerHp <= 0) lose('사슬 기사들이 풍향탑을 무너뜨렸습니다', 'ground'); }
  }
  // game.js updateEnemies에서 호출: 습격자 이동·방어막·탑 피해. true면 일반 AI 건너뜀
  function raidStep(e, dt) {
    const u = e.userData;
    if (u.assault) {
      const a = u.assault, cfg = S.assault.cfg; a.t += dt; const k = Math.min(1, a.t / cfg.travel);
      e.position.lerpVectors(a.start, towerTop(), k); e.lookAt(towerPos); e.rotateY(Math.PI);
      pathGeo.attributes.position.setXYZ(0, e.position.x, e.position.y, e.position.z); const tt = towerTop(); pathGeo.attributes.position.setXYZ(1, tt.x, tt.y, tt.z); pathGeo.attributes.position.needsUpdate = true; pathLine.visible = true;
      if (k >= 1) { const ev = assaultResolve(S.assault, a.id, 'impact'); ctx.removeEnemy(e);
        if (ev) { S.stats.impacts++; S.towerHp -= cfg.damage; setBar(); ctx.burst(towerTop(), 0xff8a1a, 80, 30, 1.8); ctx.shake(.8); ctx.sfx?.('tower_hit', towerPos); onAssaultEvent(ev); if (S.towerHp <= 0) lose('루세르나의 등불이 풍향탑을 무너뜨렸습니다', 'assault'); } }
      return true;
    }
    const r = u.raid; if (!r) return false;
    if (r.ground) { knightStep(e, r, dt); return true; }
    const to = v.copy(towerPos).add(new T.Vector3(0, 10, 0)).sub(e.position), d = to.length(); to.divideScalar(d || 1);
    e.position.addScaledVector(to, r.speed * dt); e.position.y = Math.max(e.position.y, ctx.groundAt(e.position.x, e.position.z) + 8);
    e.lookAt(towerPos); e.rotateY(Math.PI);
    if (d < 22) { tutorTower(false); S.stats.raidHits++; S.towerHp -= S.night === 1 ? 4 : RAID_DAMAGE; setBar(); ctx.burst(e.position, 0xff6a2a, 50, 25, 1.4); ctx.shake(.5); ctx.sfx?.('tower_hit', e.position); ctx.removeEnemy(e); S.raiders--; if (S.towerHp <= 0) lose('등불 나방이 풍향탑을 무너뜨렸습니다', 'air'); return true; }
    return true;
  }
  function startFinale() {
    wind.reset(); S.phase = 'crown'; tod.setHour(23.5); ctx.clearNightEnemies(); ctx.crown(); // 엠페러 진화 + 기존 대관식 연출
  }
  function onKill(e) { tutorKill(); if (S.phase === 'night' && e.userData.nightWave) nightKillsBy[e.userData.defenseSource || 'dragon']++; if (e.userData.raid) { S.raiders--; S.nightKills = (S.nightKills || 0) + 1; } if (e.userData.nightWave && e.userData.dragonHit) S.dragonKills += (e.userData.kind === 'rider' || e.userData.raid?.siege) ? 2 : 1; if (e.userData.assault && S.assault) { S.stats.intercepted++; } if (e.userData.assault && S.assault) onAssaultEvent(assaultResolve(S.assault, e.userData.assault.id, 'intercepted')); }
  function lose(why, cause) { if (S.over) return; S.over = true; S.lossCause = cause; wind.reset(); ctx.stopSfx?.('assault_warn'); setWarn(false); ctx.end(false, why, S); }
  function win() { if (S.over) return; S.over = true; ctx.stopSfx?.('assault_warn'); setWarn(false); ctx.end(true, `${S.totalNights}번째 밤까지 풍향탑을 지켰습니다`, S); }

  // 작업대·풍향탑 상호작용 (ground.js onInteract 훅)
  function onInteract(kind) {
    if (S.phase !== 'day') { if (kind === 'bench' || kind === 'tower') { ctx.banner('밤에는 만들 수 없습니다', '', 1); return true; } return false; }
    if (kind === 'bench' || kind === 'sera') { openShop(kind); return true; }
    if (kind === 'tower') { openCraft(); return true; }
    return false;
  }
  function promptFor(kind) { if (S.phase !== 'day') return null; if (kind === 'bench') return 'E — 용술사 이란 · 용 강화'; if (kind === 'sera') return 'E — 마을 상인 세라 · 일감과 거래'; if (kind === 'tower') return `E — 풍향탑 (수리 · 밤을 맞이한다) ${Math.ceil(S.towerHp)}/${TOWER_MAX}`; return null; }
  // 제작 메뉴 (간단한 버튼 패널)
  const menu = document.createElement('div'); menu.id = 'craftmenu'; menu.hidden = true; document.body.appendChild(menu);
  menu.tabIndex = -1;
  menu.setAttribute('role', 'dialog');
  function showMenu(label) {
    menu.setAttribute('aria-label', label);
    menu.hidden = false;
    ctx.clearInput?.();
    menu.focus({preventScroll: true});
  }
  function upgradeStatus(item) {
    if (S.upgrades[item.id]) return '습득 완료';
    const day = unlockDay(S.campaign, item.night);
    if (S.night < day) return `${day}번째 낮 해금`;
    if (item.requires && !S.upgrades[item.requires]) return DRAGON_SHOP.find(node => node.id === item.requires).name + ' 필요';
    if (S.coins < item.cost) return `금화 ${item.cost} · 부족`;
    return '';
  }
  let viewingTactics = false;
  function renderSkillTree() {
    const branches = DRAGON_BRANCHES.filter(branch => TACTICS.includes(branch) === viewingTactics);
    return '<div class="tree-title"><b>용술사 이란</b><span>금화 ' + S.coins + '</span></div>' +
      `<div class="tree-tabs"><button type="button" data-book="growth" aria-pressed="${!viewingTactics}">진화와 기본기</button><button type="button" data-book="tactics" aria-pressed="${viewingTactics}">전술 교본</button></div>` +
      '<div class="dragon-tree">' + branches.map(branch => `<section class="tree-branch"><h3><i aria-hidden="true">${branch.icon}</i>${branch.name}</h3>` +
        branch.nodes.map(item => {
          const reason = upgradeStatus(item);
          return `<button data-upgrade="${item.id}" data-owned="${!!S.upgrades[item.id]}" ${reason ? 'disabled' : ''}><strong>${item.name}</strong><small>${item.desc}</small><em>${reason || '금화 ' + item.cost}</em></button>`;
        }).join('') + '</section>').join('') + '</div>';
  }
  function openShop(kind) {
    const merchant = kind === 'sera';
    const priorSkill = document.activeElement?.dataset.upgrade;
    menu.classList.toggle('skill-tree', !merchant);
    const bag = gnd.world.bag;
    const sale = Object.entries(SALE_PRICE).reduce((total, [item, price]) => total + bag[item] * price, 0);
    menu.innerHTML = merchant
      ? `<b>마을 상인 세라 · 금화 ${S.coins}</b><p>원목 1 → 금화 2 · 돌 1 → 금화 1 · 파편 1 → 금화 3</p><button data-sell ${sale ? '' : 'disabled'}>재료 모두 팔기 · 금화 +${sale}</button><p>성문과 막사는 마을의 건설 자리에서 지으세요. 집의 주민은 막사가 있으면 창병이 됩니다.</p>`
      : renderSkillTree();
    menu.insertAdjacentHTML('beforeend', '<button data-x>닫기</button>');
    if (!merchant) menu.querySelector('.tree-title').append(menu.querySelector('[data-x]'));
    for (const book of menu.querySelectorAll('[data-book]')) book.onclick = () => {
      viewingTactics = book.dataset.book === 'tactics';
      openShop(kind);
      menu.querySelector('[data-book][aria-pressed="true"]').focus({preventScroll:true});
    };
    if (merchant) {
      const groundDir = S.dirs.find(d => {
        const threat = forecastTotals(S.plan)[d.id];
        return threat && threat.knight + threat.siege > 0;
      });
      const orders = [base.pad('barracks'), groundDir && base.pad('gate_' + groundDir.id)].filter(Boolean);
      for (const pad of orders) {
        const next = base.next(pad);
        if (!next) continue;
        const price = BUILD_COINS[pad.type][pad.level];
        const order = document.createElement('button');
        order.type = 'button';
        order.dataset.order = pad.id;
        order.disabled = !!pad.busy || S.coins < price;
        const name = BUILD[pad.type].name + (pad.dir ? ' · ' + pad.dir.name : '');
        order.textContent = `${name} ${pad.level ? '강화' : '건설'} 주문 · 금화 ${price}`;
        order.onclick = () => { if (gnd.mode === 'human' && tryBuild(pad)) menu.hidden = true; };
        menu.querySelector('[data-x]').before(order);
      }
      if (S.soldierCap) {
        const price = archerCount < archerTrained ? 0 : ARCHER_COST;
        const count = army.soldiers.length + archerCount;
        const recruit = document.createElement('button');
        recruit.type = 'button'; recruit.dataset.archer = 'hire';
        recruit.textContent = `대공 궁수 편성 · ${price ? `금화 ${price}` : '무료'}`;
        const detail = document.createElement('small');
        const warning = army.soldiers.length <= 2 && groundDir ? ` · ${groundDir.name}쪽 기사에 대비해 성문이나 용의 지원을 남겨 두세요` : '';
        detail.textContent = `창병 ${army.soldiers.length}명 / 궁수 ${archerCount}명 · 창병 한 명이 공중 요격으로 전환${warning}`;
        recruit.append(detail);
        recruit.disabled = archerCount >= Math.floor(count / 2) || S.coins < price;
        recruit.onclick = () => {
          if (S.phase !== 'day' || gnd.mode !== 'human' || recruit.disabled) return;
          S.coins -= price; archerCount++; archerTrained = Math.max(archerCount, archerTrained);
          refreshPeople(); setBar(); ctx.sfx?.('levelup'); openShop(kind);
        };
        menu.querySelector('[data-x]').before(recruit);
        if (archerCount) {
          const returnToSpear = document.createElement('button');
          returnToSpear.type = 'button'; returnToSpear.dataset.archer = 'return'; returnToSpear.textContent = '궁수 한 명을 창병으로 복귀';
          returnToSpear.onclick = () => {
            if (S.phase !== 'day' || gnd.mode !== 'human') return;
            archerCount--; refreshPeople(); setBar(); ctx.sfx?.('ui_click'); openShop(kind);
          };
          menu.querySelector('[data-x]').before(returnToSpear);
          const orders = document.createElement('fieldset');
          orders.className = 'archer-orders';
          const legend = document.createElement('legend');
          legend.textContent = '궁수 배치 · 집중하면 그 길로 28m 전진';
          orders.append(legend);
          const totals = forecastTotals(S.plan);
          for (const dir of [null,...S.dirs]) {
            const button = document.createElement('button'), id = dir?.id || '';
            button.type = 'button'; button.dataset.front = id;
            button.textContent = dir ? `${dir.name} · 공중 ${(totals[id]?.moth || 0) + (totals[id]?.rider || 0)}` : '자동 배치';
            button.setAttribute('aria-pressed', String((S.archerFront || '') === id));
            button.onclick = () => {
              if (S.phase !== 'day') return;
              S.archerFront = id;
              for (const choice of orders.querySelectorAll('button')) choice.setAttribute('aria-pressed', String(choice === button));
              ctx.sfx?.('ui_click');
            };
            orders.append(button);
          }
          menu.querySelector('[data-x]').before(orders);
        }
      }
    }
    if (merchant) showDispatchOrders(menu, S.dispatch, id => {
      if (S.phase !== 'day' || gnd.mode !== 'human' || !orderDispatch(S.dispatch,id)) return;
      menu.hidden = true; dispatchScene.sync(S.dispatch,S.phase);
      const instructions = id === 'convoy' ? '기사가 적은 길의 초록 신호등에서 수레를 보내세요' : '기사가 오는 길의 주황 신호등에서 줄을 설치하세요';
      ctx.banner(id === 'convoy' ? '수레 출발 대기' : '공병대 출발',instructions,3);
      if (TU.step === 1 || TU.step === 2) tutor(instructions);
    });
    showMenu(merchant ? '마을 상인 세라' : '용술사 이란');
    menu.querySelector('[data-x]').onclick = () => { menu.hidden = true; };
    const sell = menu.querySelector('[data-sell]');
    if (sell) sell.onclick = () => {
      if (S.phase !== 'day' || gnd.mode !== 'human') return;
      const total = Object.entries(SALE_PRICE).reduce((sum, [item, price]) => sum + bag[item] * price, 0);
      if (!total) return;
      for (const item of Object.keys(SALE_PRICE)) bag[item] = 0;
      S.coins += total;
      setBar(); ctx.sfx?.('levelup'); openShop(kind);
    };
    for (const button of menu.querySelectorAll('[data-upgrade]')) button.onclick = () => {
      const item = DRAGON_SHOP.find(u => u.id === button.dataset.upgrade);
      if (!item || S.phase !== 'day' || gnd.mode !== 'human' || upgradeStatus(item)) return;
      S.coins -= item.cost;
      S.upgrades[item.id] = true;
      if (item.stage) ctx.evolveAtSage(item.stage);
      if (item.id === 'storm') ctx.evolveStorm();
      setBar(); ctx.sfx?.('levelup'); openShop(kind);
    };
    if (priorSkill && !merchant) {
      const next = menu.querySelector(`[data-upgrade][data-owned="false"]:not(:disabled)`);
      (next || menu.querySelector('[data-x]')).focus({preventScroll: true});
    }
  }
  function openCraft() {
    menu.classList.remove('skill-tree');
    const repairPrice = 2;
    menu.innerHTML = '<b>풍향탑</b>' +
      `<button data-i="0" ${S.coins < repairPrice || S.towerHp >= TOWER_MAX ? 'disabled' : ''}>탑 수리 · 금화 ${repairPrice}<small>체력 ${Math.ceil(S.towerHp)}/${TOWER_MAX} · 수리 시 ${Math.min(TOWER_MAX, Math.ceil(S.towerHp + 25))}/${TOWER_MAX}</small></button>` +
      '<button data-night class="go"><span>밤을 맞이한다</span><small></small></button><button data-x>닫기</button>';
    showMenu('풍향탑');
    menu.querySelector('[data-i]').onclick = () => {
      if (S.phase !== 'day' || gnd.mode !== 'human' || S.coins < repairPrice || S.towerHp >= TOWER_MAX) return;
      S.coins -= repairPrice;
      S.towerHp = Math.min(TOWER_MAX, S.towerHp + 25);
      setBar();
      if (!fort.scaffold) fort.repair();
      ctx.sfx?.('ui_click');
      S.crafted++; S.stats.crafted.push(`${S.night}:수리`); tutorCrafted('repair');
      openCraft();
      const repair = menu.querySelector('[data-i]');
      (repair.disabled ? menu.querySelector('[data-night]') : repair).focus({preventScroll: true});
    };
    menu.querySelector('[data-x]').onclick = () => { menu.hidden = true; };
    const launch = menu.querySelector('[data-night]');
    if (S.dispatch.order && !S.dispatch.destination) {
      const notice = document.createElement('p');
      notice.className = 'tower-prep-warning';
      notice.textContent = '세라의 일감이 남았습니다. 지금 밤을 시작하면 오늘의 의뢰비를 받을 수 없습니다.';
      launch.before(notice);
    }
    const groundThreats = groundFronts();
    const exposed = groundThreats.filter(dir => !(S.gates[dir.id]?.hp > 0)).map(dir => dir.name);
    launch.querySelector('small').textContent = groundThreats.length && !army.soldiers.length
      ? '지상 기사가 오지만 배치된 창병이 없습니다 · 막사에서 모집할 수 있습니다'
      : exposed.length
      ? `${exposed.join('·')}에 성문이 없습니다 · 지금 출전할 수 있습니다`
      : '해질녘에 용으로 변신해 이륙합니다';
    const briefing = document.createElement('p');
    const chapter = S.campaign === 'long' ? EXPEDITION[S.night - 1] : null;
    const [title, lesson] = chapter ? [chapter.title, chapter.lesson] : NIGHT_LESSON[S.night - 1];
    briefing.textContent = title + ' · ' + lesson;
    launch.before(briefing);
    if (S.night === 1) {
      const support = document.createElement('p');
      support.textContent = '기사는 브레스로도 공격할 수 있습니다. 무리가 몰리면 외곽의 바람 고리를 통과한 뒤 기사 위에서 X 또는 바람 강타를 누르세요.';
      launch.before(support);
    }
    if (groundThreats.length && army.soldiers.length) {
      const deployment = document.createElement('p');
      const [primary, secondary] = groundThreats;
      const count = army.soldiers.length;
      const first = primaryGuardCount(count, secondary);
      const positions = [`${primary.name} ${first}명`];
      if (secondary) positions.push(`${secondary.name} ${count - first}명`);
      deployment.textContent = `창병 배치 ${positions.join(' · ')}. 성문이 있는 길에서는 뒤에서 창으로 지원합니다.`;
      launch.before(deployment);
      const barracks = base.pad('barracks');
      const next = base.next(barracks);
      const unassigned = S.residents - count - archerCount;
      if (barracks.level && next && unassigned > 0) {
        const hint = document.createElement('p');
        const recruits = Math.min(unassigned, next.cap - S.soldierCap);
        const cost = BUILD_COINS.barracks[barracks.level];
        hint.textContent = `막사 정원 ${count + archerCount}/${S.soldierCap}명. 막사를 강화하면 금화 ${cost}로 창병 ${recruits}명을 더 배치할 수 있습니다.`;
        hint.className = 'tower-prep-warning';
        launch.before(hint);
      }
    }
    if (S.towerHp < 60) {
      const repairHint = document.createElement('p');
      repairHint.className = 'tower-prep-warning';
      repairHint.textContent = S.coins < repairPrice ? '탑이 크게 손상됐습니다. 세라에게 재료를 팔면 수리비를 마련할 수 있습니다.' : '탑이 크게 손상됐습니다. 밤이 오기 전에 수리할 수 있습니다.';
      launch.before(repairHint);
    }
    const nextEvolution = !S.upgrades.drake ? 'drake' : !S.upgrades.wyrm ? 'wyrm' : null;
    if (nextEvolution && S.night >= unlockDay(S.campaign, nextEvolution === 'drake' ? 2 : 3)) {
      const evolution = document.createElement('p');
      evolution.textContent = `이번 낮에 용술사 이란에게서 ${nextEvolution === 'drake' ? '드레이크' : '웜'} 진화를 해금할 수 있습니다.`;
      launch.before(evolution);
    }
    launch.onclick = () => { menu.hidden = true; if (S.phase === 'day') startNight(); };
  }

  // ── 건설 자리: 걸어가서 E로 짓기 / 올리기 ──
  for (const p of base.pads) gnd.addInteract({id: 'pad_' + p.id, pos: p.pos,
    get label() { if (S.phase !== 'day') return BUILD[p.type].name;
      const route = pendingRoute(p);
      if (route) return `E — ${route.name} · ${S.dispatch.order === 'convoy' ? '수레 출발 신호' : '발목줄 설치'} · 금화 +${routeFee(S.dispatch, route)}`;
      const nx = base.next(p), nm = BUILD[p.type].name + (p.dir ? ' · ' + p.dir.name : '');
      if (!nx) return nm + ' (최고 단계)'; return `E — ${nm} ${p.level ? '강화' : '짓기'} (금화 ${BUILD_COINS[p.type][p.level]}) · ${nx.desc}`; },
    onUse() { if (!dispatchAt(p)) tryBuild(p); }});
  function pendingRoute(p) {
    const d = S.dispatch;
    return p.type === 'gate' && d?.order && !d.destination && d.routes.find(route => route.id === p.dir.id);
  }
  function dispatchAt(p) {
    if (S.phase !== 'day' || gnd.mode !== 'human' || !pendingRoute(p) || !finishDispatch(S.dispatch,p.dir.id)) return false;
    const d = S.dispatch;
    S.coins += d.coins; setBar();
    dispatchScene.sync(d,S.phase); dispatchScene.resolved(d,p);
    ctx.sfx?.(d.order === 'convoy' ? 'day_start' : 'hammer', p.pos);
    ctx.banner(d.order === 'convoy' ? '피란 수레 출발' : '공병 작업 완료', `${p.dir.name} · 금화 +${d.coins}`, 2.4);
    if (S.night === 1 && TU.step <= 2) tutorStep(3);
    return true;
  }
  function tryBuild(p) {
    if (S.phase !== 'day') { ctx.banner('밤에는 지을 수 없습니다', '', 1); return; }
    if (p.busy) return; const nx = base.next(p), nm = BUILD[p.type].name + (p.dir ? ' · ' + p.dir.name : '');
    if (!nx) { ctx.banner(nm, '이미 최고 단계입니다', 1.2); return; }
    const price = BUILD_COINS[p.type][p.level];
    if (S.coins < price) { ctx.banner('금화가 부족합니다', S.dispatch.destination ? '세라에게 남은 재료를 팔 수 있습니다' : '세라에게 마을 일감을 받거나 재료를 팔아 보세요', 1.8); return; }
    S.coins -= price;
    setBar();
    p.busy = true;
    ctx.sfx?.('ui_click');
    const from = gnd.human?.pos.clone() || towerPos.clone();
    fort.carry(from, p.pos.clone().add(new T.Vector3(0, 1.5, 0)), {coin: 1}, () => {
      base.build(p.id); p.busy = false; S.crafted++; S.stats.crafted.push(`${S.night}:${p.id}:${p.level}`);
      if (p.type === 'gate') { const m = base.info(p).hp; S.gates[p.dir.id] = {hp: m, max: m}; fort.buildWall(p.dir, .2, 6); base.gateState(p.dir.id, 1); }
      if (p.type === 'house' || p.type === 'barracks') refreshPeople();
      setBar();
      ctx.banner(`${nm} ${p.level > 1 ? p.level + '단계' : '완성'}`, base.info(p).desc, 1.8); ctx.sfx?.('levelup'); tutorBuilt(); gnd.save(); });
    return true;
  }

  // ── 첫 낮·밤 안내 (docs/NIGHTS_ONBOARDING.md, Codex 설계) — 실제 행동으로만 진행, 시간은 멈추지 않음. 1번째 낮·밤에만 ──
  const TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  const K = TOUCH ? {move: '왼쪽 조이스틱 이동', look: '오른쪽 화면 드래그 시점', use: '상호작용 버튼', breath: 'FIRE(브레스) 버튼'} : {move: 'WASD 이동', look: '마우스 오른쪽 드래그 시점', use: 'E', breath: '클릭/F 브레스'};
  const tutorEl = document.createElement('div'); tutorEl.id = 'tutor'; tutorEl.hidden = true; document.getElementById('hud').appendChild(tutorEl);
  const TU = {step: 0, hide: 0, bag0: 0, hit: false, block: false};
  const bagSum = () => Object.values(gnd.world.bag || {}).reduce((a, n) => a + (n || 0), 0);
  const canCraft = () => S.coins >= BUILD_COINS.gate[0];
  function tutor(html, sec = 0) { tutorEl.innerHTML = html; tutorEl.hidden = false; TU.hide = sec; }
  function tutorOff() { tutorEl.hidden = true; TU.hide = 0; }
  function tutorStep(step) {
    if (S.night !== 1) { TU.step = 99; tutorOff(); return; }
    TU.step = step;
    if (step === 1) tutor(`<b>세라에게 오늘 마을의 일을 물어보세요</b>${K.move} · ‘상인 세라’ 명패 앞에서 <kbd>${K.use}</kbd> · 나무를 베어 팔아도 됩니다`);
    else if (step === 2) tutor(`<b>원목을 세라에게 팔아 금화를 받으세요</b>성문 금화 5 · 막사 금화 6`);
    else if (step === 3) tutor(`<b>탑 둘레 금빛 원으로 가서 <kbd>${K.use}</kbd></b>빨간 깃발 집(주민) · 초록 깃발 막사(주민→병사) · 노란 깃발 성문 · 파란 깃발 망루`);
    else if (step === 4) tutor(`<b>더 지어도 되고, 준비되면</b>풍향탑에서 <kbd>${K.use}</kbd> → 밤을 맞이한다 (낮은 시간 제한 없음)`);
    else if (step === 6) tutor('<b>밤이 온다</b>용이 되어 이륙합니다 — 망루는 하늘, 성문과 창병은 지상을 지킵니다', 5);
    else if (step === 7) tutor(`<b>날아오는 등불은 용과 망루가, 걸어오는 기사는 성문과 병사가 막습니다</b>${K.look} · ${K.breath}`, 8);
  }
  function tutorUpdate(dt) {
    if (TU.hide > 0 && (TU.hide -= dt) <= 0) tutorOff();
    if (S.phase !== 'day' || S.night !== 1) return;
    if (TU.step === 1 && bagSum() > TU.bag0) tutorStep(canCraft() ? 3 : 2);
    else if (TU.step === 2 && canCraft()) tutorStep(3);
  }
  const tutorBuilt = () => { if (S.night === 1 && TU.step >= 1 && TU.step <= 3) tutorStep(4); };
  const tutorCrafted = (id, d) => { if (TU.step > 5 || S.night !== 1) return; TU.step = 5; tutor(id === 'repair' ? '<b>풍향탑 수리 완료</b>' : `<b>${d.name} 목책 방벽 완성</b>남은 방향을 먼저 지키세요`, 4); };
  const tutorKill = () => { if (TU.step === 7) tutorOff(); };
  const tutorTower = blocked => { if (S.night !== 1) return;
    if (blocked && !TU.block) { TU.block = true; tutor('<b>목책이 막았습니다</b>남은 횟수는 위 풍향탑 표시', 4); }
    if (!blocked && !TU.hit) { TU.hit = true; tutor('<b>풍향탑이 공격받고 있어요!</b>붉은 등불을 막으세요', 4); } };

  function update(dt) {
    dispatchScene.update(dt);
    if (!dawn.hidden && (dawnTime -= dt) <= 0) dawn.hidden = true;
    signal.hidden = S.phase !== 'night' || S.over || S.rallyUsed || !army.soldiers.length || (!hasBreach() && !army.soldiers.some(s => s.state === 'down'));
    if (S.over) { marks.hidden = true; strikeButton.hidden = true; fieldReport.hidden = true; tutorOff(); return; }
    const battle = S.phase === 'night' || S.phase === 'boss';
    reportArmy(battle);
    const raiders = battle ? ctx.raiders() : [];
    wind.update(S.phase === 'night' && gnd.mode === 'air', raiders);
    strikeButton.hidden = S.phase !== 'night';
    const charge = String(wind.charged), command = wind.charged ? `X · 바람 강타 · ${wind.aimHint}` : wind.remaining ? 'X · 고리에서 충전' : '바람 고리 소진';
    if (strikeButton.dataset.charged !== charge) strikeButton.dataset.charged = charge;
    if (strikeButton.textContent !== command) strikeButton.textContent = command;
    tutorUpdate(dt);
    if (S.dayCue && S.phase === 'day') {
      S.dayCue = false; ctx.sfx?.('day_start');
      if (S.night === 1 && !ctx.checkpoint) saveDawn();
    }
    updateMarks();
    fort.update(dt);
    army.update(dt, {ground: raiders.filter(e => e.userData.raid?.ground), night: battle, gates: S.gates}); army.updateFolk(dt, S.phase === 'day');
    army.updateArchers(dt, raiders.filter(e => !e.userData.raid?.ground), battle);
    base.update(dt, {raiders, active: battle, day: S.phase === 'day'});
    if (S.phase === 'day') {
      S.t += dt; // 낮은 제한 시간 없음 (경과만 기록) — 풍향탑에서 밤 시작
    } else if (S.phase === 'dusk') {
      S.t -= dt; S.retry -= dt;
      if (S.retry <= 0 && !gnd.busy) { // 1초마다: 인간형이면 착륙장으로 옮겨 변신, 착륙한 용이면 이륙
        S.retry = 1;
        if (gnd.mode === 'human') { const h = gnd.human.pos; h.x = PAD.x; h.z = PAD.z; h.y = ctx.groundAt(PAD.x, PAD.z); gnd.toDragon(); }
        else if (gnd.mode === 'landed') gnd.takeoff();
      }
      if (S.t <= 0 && gnd.mode === 'air') beginWaves();
    }
    else if (S.phase === 'night') {
      const plan = NIGHT_PLAN(rank());
      if (S.waveI < S.plan.waves.length) { S.waveT -= dt; if (S.waveT <= 0) { spawnWave(); S.waveT = plan.interval; } }
      else if (ctx.nightEnemies() === 0) { // 밤 끝 → 아침
        base.clearShots(); setBar();
        if (S.night >= S.totalNights) { startFinale(); return; }
        S.phase = 'morning'; S.t = 3; tod.setHour(6.5); ctx.morning(S.night); S.night++;
      }
    } else if (S.phase === 'morning') { S.t -= dt; if (S.t <= 0) { S.phase = 'await'; ctx.banner('아침', '공터에 착륙해 인간형으로 낮 준비를 하세요 (금빛 기둥)', 3); } }
    else if (S.phase === 'await') { if (gnd.mode === 'human') startDay(); }
    else if (S.phase === 'crown') { if (!ctx.coronationActive()) { S.phase = 'boss'; S.bossSpawned = true; ctx.spawnFinaleBoss(FINALE.bossHp); S.assault = createAssault(); S.bossPhase = 1; } }
    else if (S.phase === 'boss') {
      if (S.bossSpawned && !ctx.bossAlive()) { setWarn(false); return win(); }
      if (S.bossPhase === 1 && ctx.bossHealthFraction?.() <= .45) {
        S.bossPhase = 2;
        S.assault.cfg = {...S.assault.cfg, cooldown: 12};
        if (S.assault.state === 'idle') S.assault.t = Math.min(S.assault.t, S.assault.cfg.cooldown);
        ctx.banner('루세르나 · 꺼지지 않는 심장', '풍향탑을 더 자주 노립니다 · 주황 등불을 요격하세요', 3);
        ctx.sfx?.('boss_roar');
      }
      if (!ctx.coronationActive()) for (const ev of assaultStep(S.assault, dt)) onAssaultEvent(ev);
      if (warnRing.visible) { const p = 1 + Math.sin(performance.now() / 120) * .06; warnRing.scale.setScalar(p); warnBeam.material.opacity = .1 + .12 * Math.abs(Math.sin(performance.now() / 160)); }
    }
  }
  function objective() {
    const ds = S.dirs.map(d => d.name).join('·');
    if (S.phase === 'day') {
      const d = S.dispatch;
      if (d?.order && !d.destination) return `${d.order === 'convoy' ? '수레 출발 신호' : '발목줄 설치'} · ${ds} 성문 중 한 곳에서 E`;
      return `${S.night}번째 낮 · ${d?.destination ? '준비되면 풍향탑에서 밤 시작' : '세라에게 현장 일감을 받거나, 풍향탑에서 밤 시작'}`;
    }
    if (S.phase === 'dusk') return '해질녘 · 용으로 이륙';
    if (S.phase === 'night') {
      const n = S.plan.waves.length, living = ctx.raiders();
      const ground = living.filter(e => e.userData.raid?.ground).length;
      return `${S.night}번째 밤 · 습격 ${Math.min(S.waveI, n)}/${n} · 공중 ${living.length - ground} / 지상 ${ground}`;
    }
    if (S.phase === 'morning' || S.phase === 'await') {
      if (gnd.mode === 'landed') return '아침 · 인간형으로 변신해 다음 밤을 준비하세요';
      const pos = ctx.playerPosition?.();
      const distance = pos ? Math.round(Math.hypot(pos.x - PAD.x, pos.z - PAD.z)) : null;
      return '아침 · 금빛 착륙장' + (distance === null ? '' : ` ${distance}m`) + ' · 착륙 후 인간형으로 변신';
    }
    if (S.phase === 'crown') return '드래곤 엠페러 대관 — 하늘이 응답한다';
    if (S.phase === 'boss') {
      if (S.assault?.state === 'telegraph') return `등불 발사 ${Math.ceil(S.assault.t)}초 전 · 루세르나와 탑 사이로 이동하세요`;
      if (S.assault?.state === 'travel') return '주황 등불을 먼저 요격하세요!';
      return '풍향탑을 지키며 등불의 여왕 루세르나를 쓰러뜨리세요';
    }
    return '';
  }
  const dawnSave = ctx.checkpoint;
  if (dawnSave && S.campaign === 'long' && dawnSave.seed === runSeed) {
    Object.assign(S, {night:dawnSave.night, coins:dawnSave.coins, towerHp:dawnSave.towerHp,
      upgrades:{...dawnSave.upgrades}, stats:{...S.stats,...dawnSave.stats}});
    Object.assign(gnd.world.bag,dawnSave.bag);
    gnd.world.collected = [...dawnSave.collected];
    for (const p of base.pads) {
      const level = Math.min(dawnSave.pads[p.id] || 0, BUILD[p.type].levels.length);
      while (p.level < level) base.build(p.id,true);
    }
    const recruits = Math.min(base.residents(),base.barracks()?.cap || 0);
    archerTrained = Math.min(dawnSave.archerTrained,Math.floor(recruits / 2));
    archerCount = Math.min(dawnSave.archerCount,archerTrained);
  }
  startDay(!!dawnSave);
  const canLand = () => !(S.phase === 'night' || S.phase === 'dusk' || S.phase === 'crown' || S.phase === 'boss');
  const bossQuiet = () => S.phase === 'boss' && !!S.assault && S.assault.state === 'telegraph'; // 예고 중엔 새 탄막·소환 금지
  return {update, raidStep, canLand, bossQuiet, fort, base, army, rally, windStrike, selectCampaign, onKill, onInteract, promptFor, objective, get state() { return S; }, towerPos, debug: {startNight, win, lose, startFinale, get tutorial() { return {step: TU.step, shown: !tutorEl.hidden, text: tutorEl.textContent}; }}};
}
