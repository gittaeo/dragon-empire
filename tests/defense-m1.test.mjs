import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.js';
import {createArmy, SOLDIER} from '../army.js';
import {BUILD, padLayout} from '../base.js';
import {DIRS} from '../nights.js';

test('M1 layout and construction tables match director starting contract', () => {
  const pads=padLayout(DIRS);
  assert.equal(pads.length,12);
  assert.equal(new Set(pads.map(p=>p.id)).size,12);
  assert.deepEqual(pads.filter(p=>p.type==='gate').map(p=>p.id),['gate_n','gate_e','gate_s','gate_w']);
  assert.deepEqual(BUILD.barracks.levels.map(l=>l.cap),[4,6]);
  assert.deepEqual(BUILD.gate.levels.map(l=>l.hp),[300,700]);
  assert.deepEqual(BUILD.house.levels.map(l=>l.pop),[2,3]);
});

test('injured soldiers stay down during night and return once next morning', () => {
  const scene=new T.Scene(), army=createArmy({scene,groundAt:()=>0,towerPos:new T.Vector3(),hitEnemy:()=>{},burst:()=>{},sfx:()=>{}});
  const origin=new T.Vector3(); army.setSoldiers(2,SOLDIER.hp,origin);
  const before=[...army.soldiers]; army.hurt(before[0],SOLDIER.hp);
  assert.equal(before[0].state,'down'); assert.equal(army.alive,1);
  army.update(5,{ground:[],night:true}); assert.equal(before[0].state,'down');
  army.morning(); army.morning();
  assert.equal(army.soldiers.length,2); assert.equal(army.alive,2);
  assert.equal(army.soldiers[0],before[0]); assert.equal(army.soldiers[0].hp,SOLDIER.hp);
});

test('regroup recalls fallen soldiers behind the gate without healing active soldiers', () => {
  const tower = new T.Vector3(8, 2, 4);
  const army = createArmy({scene:new T.Scene(), groundAt:() => 2, towerPos:tower});
  army.setSoldiers(2, 80, tower);
  army.deploy(DIRS[0], null);
  const [fallen, active] = army.soldiers;
  const deployed = fallen.slot.clone();
  army.hurt(fallen, 80);
  army.hurt(active, 20);
  assert.equal(army.regroup(), 1);
  assert.equal(army.regroup(), 0);
  assert.equal(fallen.hp, 48);
  assert.equal(active.hp, 60);
  assert.deepEqual(fallen.mesh.position.toArray(), deployed.lerp(tower, .5).toArray());
  const foe = new T.Object3D();
  foe.position.copy(tower).add(new T.Vector3(0, 0, 17));
  fallen.mesh.parent.add(foe);
  army.update(.016, {ground: [foe], night: true});
  assert.equal(fallen.target, foe, 'a recalled north guard defends the tower from a southern breach');
  assert.equal(active.target, null, 'a healthy guard still covers the original gate');
});

test('two guards cover both assault routes and a guard holds position until the gate breaks', () => {
  const scene = new T.Scene(), tower = new T.Vector3();
  let spearHits = 0;
  const army = createArmy({scene, groundAt:() => 0, towerPos:tower, hitEnemy:() => spearHits++});
  const gates = {n:{hp:300}, e:{hp:300}};
  army.setSoldiers(2, SOLDIER.hp, tower);
  army.deploy(DIRS[0], DIRS[1], gates);
  const [north, east] = army.soldiers;
  assert.deepEqual([north.dir.id, east.dir.id], ['n', 'e']);
  assert.equal(army.isCovered(north, gates), true);
  north.mesh.position.copy(north.slot);
  const knight = new T.Object3D();
  knight.position.set(0, 0, -38);
  scene.add(knight);
  army.update(.2, {ground:[knight], night:true, gates});
  assert.equal(spearHits, 1);
  assert.ok(north.mesh.position.equals(north.slot));
  gates.n.hp = 0;
  assert.equal(army.isCovered(north, gates), false);
  army.update(.2, {ground:[knight], night:true, gates});
  assert.ok(north.mesh.position.z < north.slot.z);
  knight.position.set(0, 0, -9);
  army.update(.2, {ground:[knight], night:true, gates});
  assert.equal(east.target, knight, 'a guard on a quiet lane responds to attacks at the tower');
  assert.equal(army.isCovered(east, gates), false);
  knight.removeFromParent();
  army.update(.2, {ground:[], night:true, gates});
  assert.equal(army.isCovered(east, gates), true, 'the guard returns to cover after the tower is clear');
  army.hurt(east, 20);
  const eastPosition = east.mesh.position.clone();
  assert.equal(army.fallBack(), 2);
  assert.equal(east.hp, 60, 'a living guard receives orders without healing');
  assert.ok(east.mesh.position.equals(eastPosition), 'the living guard marches to the new post');
  assert.equal(army.isCovered(east, gates), false);
  assert.equal(east.regrouped, true);
  assert.equal(army.fallBack(), 0);
});
