export const CAMPAIGNS = {
  quick: {id: 'quick', title: '풍향탑의 세 밤', nights: 3, unlockDays: [1, 2, 3], bestKey: 'dragonEmpireNightsBest'},
  long: {id: 'long', title: '풍향탑 원정', nights: 7, unlockDays: [1, 3, 6], bestKey: 'dragonEmpireExpeditionBest'},
};

export const campaignFor = id => id === 'long' ? CAMPAIGNS.long : CAMPAIGNS.quick;
export const unlockDay = (campaign, tier = 1) => campaignFor(campaign).unlockDays[tier - 1];

// Enemy rank stays within the three existing HP / model tables. New nights change
// which front is vulnerable and when, independently of the dragon's purchases.
export const EXPEDITION = [
  {rank: 1, title: '등불의 선발대', lesson: '기사 예보가 뜬 한 길에 창병을 배치하고, 용은 반대편 나방을 요격하세요.'},
  {rank: 1, title: '두 갈래 행군', lesson: '기사들이 두 길로 나뉩니다. 한 길을 창병에게 맡기고 다른 길에 바람 강타를 남기세요.',
    waves: [['A', 3, 2, 0, 0], ['B', 4, 1, 0, 0], ['A', 3, 2, 0, 0], ['B', 4, 2, 0, 0]]},
  {rank: 2, title: '사냥꾼의 미끼', lesson: '비행 기수는 용을 쫓습니다. 유인당하기 전에 탑으로 직행하는 나방을 줄이세요.',
    waves: [['A', 4, 0, 1, 0], ['B', 5, 2, 0, 0], ['A', 4, 0, 1, 0], ['B', 4, 3, 0, 0], ['A', 5, 0, 1, 0]]},
  {rank: 2, title: '끊어진 하늘길', lesson: '같은 하늘길로 나방 떼가 연달아 옵니다. 궁수에게 첫 무리를 맡기고 다음 무리를 앞에서 끊으세요.',
    waves: [['A', 6, 0, 0, 0], ['A', 7, 0, 0, 0], ['B', 3, 3, 1, 0], ['A', 7, 0, 0, 0, 'rush'], ['B', 4, 3, 0, 0]]},
  {rank: 2, title: '성문을 두드리는 망치', lesson: '공성꾼이 같은 길을 두 번 칩니다. 그 길에 성문을 세우고 용은 반대쪽 하늘을 비워 두지 마세요.',
    waves: [['A', 3, 2, 0, 1], ['B', 5, 0, 1, 0], ['A', 3, 3, 0, 0], ['B', 6, 0, 0, 0], ['A', 4, 2, 0, 1]]},
  {rank: 3, title: '교대하는 전선', lesson: '공성꾼이 길을 바꿉니다. 첫 공성 뒤 남은 병력을 확인하고 다음 길로 날아가세요.',
    waves: [['A', 4, 2, 0, 1], ['B', 5, 2, 1, 0], ['A', 7, 0, 0, 0], ['B', 3, 3, 0, 1], ['A', 6, 2, 1, 0, 'rush']]},
  {rank: 3, title: '등불 여왕의 문장', lesson: '두 전선의 마지막 공세입니다. 보스가 보낼 등불을 요격할 궁수와 탑 체력을 남겨 두세요.'},
];
