import assert from 'node:assert/strict';
import test from 'node:test';
import {createDispatch, orderDispatch, finishDispatch, routeFee, snagKnight} from '../village-dispatch.js';

const dirs = [{id:'w',name:'서쪽'}, {id:'e',name:'동쪽'}];
const totals = {w:{knight:1,siege:1}, e:{knight:1}};

test('현장에 가기 전까지 지급하지 않고 예보 경로 한 곳만 정산한다', () => {
  const d = createDispatch(1,dirs,totals);
  assert.equal(finishDispatch(d,'e'), false);
  assert.equal(orderDispatch(d,'convoy'), true);
  assert.equal(finishDispatch(d,'n'), false);
  assert.equal(d.coins,0);
  assert.equal(routeFee(d,d.routes[0]),6);
  assert.equal(finishDispatch(d,'e'), true);
  assert.equal(d.coins,9);
  assert.equal(orderDispatch(d,'engineers'),false);
  assert.equal(finishDispatch(d,'w'),false);
  assert.equal(d.coins,9);
  const tie = createDispatch(2,dirs,{});
  orderDispatch(tie,'convoy');
  assert.deepEqual(tie.routes.map(r => routeFee(tie,r)),[6,6]);
});

test('공병 줄은 정한 길에서 서로 다른 선두 기사 두 명만 멈춘다', () => {
  const d = createDispatch(4,dirs,totals);
  orderDispatch(d,'convoy'); orderDispatch(d,'engineers'); finishDispatch(d,'w');
  assert.equal(d.coins,4);
  const knight = {ground:true,dir:dirs[0]};
  assert.equal(snagKnight(d,{...knight,ground:false},38),false);
  assert.equal(snagKnight(d,{...knight,dir:dirs[1]},38),false);
  assert.equal(snagKnight(d,knight,45),false);
  assert.equal(snagKnight(d,knight,38),true);
  assert.equal(knight.stagger,3);
  assert.equal(snagKnight(d,knight,37),false);
  const second = {ground:true,dir:dirs[0],stagger:4};
  assert.equal(snagKnight(d,second,36),true);
  assert.equal(second.stagger,4);
  assert.equal(snagKnight(d,{ground:true,dir:dirs[0]},35),false);
  assert.equal(d.cords,0);
});
