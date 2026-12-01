import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../vendor/three.module.js';
import {createArmy, SOLDIER} from '../army.js';
import {applyHunt} from '../defense-tactics.js';

test('표적 사냥은 조명 표적에만 발동하고 추가 관통은 한 발당 한 번이다', () => {
  const bolt = {dmg:12,pierce:0}, enemy = {userData:{lit:4}};
  assert.equal(applyHunt(bolt,enemy,null),12);
  const upgrades = {beacon:true,pursuit:true};
  assert.equal(applyHunt(bolt,enemy,upgrades),18);
  assert.equal(applyHunt(bolt,enemy,upgrades),18);
  assert.equal(bolt.pierce,1);
  enemy.userData.lit = 0;
  assert.equal(applyHunt(bolt,enemy,upgrades),12);
});

test('군기 범위 안에서만 창병이 버티고 궁수의 연사 간격이 짧아진다', () => {
  const scene = new T.Scene(), origin = new T.Vector3(), dragon = new T.Vector3();
  let shots = 0;
  const army = createArmy({scene,towerPos:origin,groundAt:()=>0,dragon:()=>dragon,
    upgrades:()=>({standard:true,volley:true}),launchArrow:()=>shots++});
  army.setSoldiers(1,80,origin);
  army.setArchers(1,origin);
  const spear = army.soldiers[0], air = new T.Object3D();
  scene.add(air); air.position.set(0,20,-35);
  dragon.copy(spear.mesh.position);
  army.hurt(spear,20); assert.equal(spear.hp,68);
  army.updateArchers(.1,[air],true);
  army.updateArchers(1.01,[air],true);
  assert.equal(shots,2);
  dragon.y = 200;
  army.hurt(spear,20); assert.equal(spear.hp,48);
  army.updateArchers(1.01,[air],true); assert.equal(shots,3);
  army.updateArchers(1.01,[air],true); assert.equal(shots,3);
  army.updateArchers(.61,[air],true); assert.equal(shots,4);
});

test('창병의 저지가 긴 경직을 지우지 않고 잔류 돌풍과 협공한다', () => {
  const scene = new T.Scene(), origin = new T.Vector3(), hits = [];
  const army = createArmy({scene,towerPos:origin,groundAt:()=>0,
    upgrades:()=>({crosswind:true}),hitEnemy:(enemy,amount)=>hits.push(amount)});
  army.setSoldiers(1,80,origin); army.deploy({a:0,id:'n'},null);
  const soldier = army.soldiers[0], knight = new T.Object3D();
  knight.userData.raid = {ground:true,stagger:4}; scene.add(knight);
  knight.position.copy(soldier.slot); soldier.mesh.position.copy(soldier.slot);
  army.update(.1,{ground:[knight],night:true});
  assert.deepEqual(hits,[SOLDIER.dmg*1.5]);
  assert.equal(knight.userData.raid.stagger,4);
  assert.equal(army.tally.braces,0);
  knight.userData.raid.stagger = 0;
  army.update(1,{ground:[knight],night:true});
  assert.equal(army.tally.braces,1);
  assert.equal(knight.userData.raid.stagger,.45);
  army.update(1,{ground:[knight],night:true});
  assert.equal(army.tally.braces,1);
});

test('예보 한 길에 집중 배치하면 사격선이 전진하고 다음 분산 명령에서 돌아온다', () => {
  const army = createArmy({scene:new T.Scene(),towerPos:new T.Vector3(),groundAt:()=>0});
  const fronts = [{id:'n',a:0},{id:'e',a:Math.PI/2}];
  army.setArchers(2,new T.Vector3());
  army.deployArchers(fronts,'e');
  assert.deepEqual(army.archers.map(a=>a.post.x),[52,52]);
  assert.ok(army.archers[0].post.distanceTo(army.archers[1].post)>2);
  army.deployArchers(fronts,'w');
  assert.equal(army.archers[0].post.z,-24);
  assert.equal(army.archers[1].post.x,24);
});
