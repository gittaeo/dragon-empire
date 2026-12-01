import test from 'node:test';
import assert from 'node:assert/strict';
import {readCampaignCheckpoint,saveCampaignDawn,finishCampaignSave} from '../campaign-checkpoint.js';

test('원정 아침을 복원하고 다른 시드의 승리는 저장을 지우지 않는다', () => {
  const store = new Map();
  const dawn = {night:4,seed:1234,towerHp:42,coins:11,pads:{house_1:1,barracks:1},
    archerCount:1,archerTrained:1,upgrades:{drake:true},stats:{crafted:[]},bag:{branch:0},
    collected:[],hero:{level:10,path:'flame',xp:2,kills:30,time:218}};
  assert.equal(saveCampaignDawn(store,dawn),true);
  finishCampaignSave(store,1);
  assert.deepEqual(readCampaignCheckpoint(store),{...dawn,version:1});
  finishCampaignSave(store,dawn.seed);
  assert.equal(readCampaignCheckpoint(store),null);
});

test('깨진 데이터와 저장 불가능한 환경을 식별한다', () => {
  for(const raw of ['broken','null','{"version":1,"night":9}']) {
    assert.equal(readCampaignCheckpoint({get:()=>raw}),null);
  }
  assert.equal(saveCampaignDawn({set(){},get:()=>null},{night:2}),false);
});
