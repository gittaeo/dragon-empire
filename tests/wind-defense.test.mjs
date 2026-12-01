import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../vendor/three.module.js';
import {createWindDefense, WIND_STRIKE} from '../wind-defense.js';

test('각 고리는 밤마다 한 번 충전되고 사정권 안의 지상 적만 함께 맞는다', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  globalThis.document = {createElement: () => ({style:{}}), body:{appendChild(){}}};
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else delete globalThis.document;
  });
  const player = new T.Vector3();
  const raiders = [];
  const hit = [];
  const upgrades = {};
  const wind = createWindDefense({
    scene:new T.Scene(), camera:new T.PerspectiveCamera(), towerPos:new T.Vector3(),
    groundAt:() => 0, playerPosition:() => player, targets:() => raiders, upgrades:()=>upgrades,
    damage:(enemy, damage) => hit.push([enemy,damage]), banner(){}
  });
  const dirs = [{name:'북',a:0},{name:'동',a:Math.PI/2}];
  const north = () => player.set(0,31,-125);
  const east = () => player.set(205,31,0);
  wind.deploy(dirs);
  north(); wind.update(true,raiders);
  assert.equal(wind.charged,true);
  east(); wind.update(true,raiders);
  assert.equal(wind.remaining,1,'cannot stack charges');
  function enemy(x,ground) {
    return {position:new T.Vector3(x,2,-125),userData:{raid:{ground}}};
  }
  const center = enemy(0,true), edge = enemy(WIND_STRIKE.radius,true);
  raiders.push(center,edge,enemy(WIND_STRIKE.radius+.1,true),enemy(0,false));
  north();
  assert.equal(wind.strike(),true);
  assert.deepEqual(hit,[[center,65],[edge,65]]);
  assert.equal(edge.userData.raid.stagger,WIND_STRIKE.stagger);
  wind.update(true,raiders);
  assert.equal(wind.charged,false,'used north ring does not recharge');
  east(); wind.update(true,raiders);
  assert.equal(wind.remaining,0);
  assert.equal(wind.strike(),false,'no targets beneath east ring');
  north(); assert.equal(wind.strike(),true);
  wind.deploy(dirs);
  assert.equal(wind.remaining,2);
  assert.equal(wind.charged,false);
  Object.assign(upgrades,{downburst:true,crosswind:true});
  north(); wind.update(true,raiders);
  hit.length = 0;
  assert.equal(wind.strike(),true);
  assert.equal(hit.length,3,'44m 훈련으로 기존 범위 밖 기사도 피격');
  assert.equal(raiders[2].userData.raid.stagger,4);
});
