import test from 'node:test';
import assert from 'node:assert/strict';
import {CAMPAIGNS, EXPEDITION, campaignFor, unlockDay} from '../campaign.js';
import {AIR_GROWTH, DIRS, ENEMY_HP, buildWaves, forecastTotals} from '../nights.js';

test('훈련과 원정의 진화 날짜와 최고 기록을 구분한다', () => {
  assert.equal(campaignFor('unknown'), CAMPAIGNS.quick);
  assert.notEqual(CAMPAIGNS.quick.bestKey, CAMPAIGNS.long.bestKey);
  assert.equal(EXPEDITION.length, CAMPAIGNS.long.nights);
  assert.deepEqual([1,2,3].map(tier => unlockDay('long',tier)), [1,3,6]);
  assert.deepEqual([1,2,3].map(tier => unlockDay('quick',tier)), [1,2,3]);
});

test('원정 7밤은 서로 다른 편성이며 등장 크기·체력·방향 예보가 유효하다', () => {
  const formations = new Set();
  const dirs = DIRS.slice(0,2);
  for (const [i, chapter] of EXPEDITION.entries()) {
    const plan = buildWaves({campaign:'long', night:i+1, runSeed:22, dirs});
    for (const byRank of [...Object.values(AIR_GROWTH),...Object.values(ENEMY_HP)]) assert.ok(byRank[chapter.rank-1] > 0);
    const forecast = forecastTotals(plan);
    assert.deepEqual(Object.keys(forecast).sort(), dirs.map(d=>d.id).sort());
    const roster = plan.waves.map(wave => {
      const counts = [wave.moth,wave.knight,wave.rider,wave.siege];
      assert.ok(counts.every(n => Number.isInteger(n) && n>=0));
      assert.equal(counts.reduce((a,b)=>a+b),wave.count);
      return counts;
    });
    formations.add(JSON.stringify(roster));
  }
  assert.equal(formations.size,7);
});
