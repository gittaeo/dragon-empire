// 이란의 전술 교본. 진화·혈통과 독립적으로 마을의 주력 병종에 맞춰 배운다.
export const TACTICS = [
  {name:'표적 사냥', icon:'◎', nodes:[
    {id:'beacon', cost:4, name:'등불 사냥꾼', desc:'궁수가 맞힌 표적에 4초간 브레스 직격 피해 +50%'},
    {id:'pursuit', requires:'beacon', night:2, cost:6, name:'추격 사격', desc:'조명 표적을 맞힌 브레스가 뒤의 적 하나를 추가 관통'},
  ]},
  {name:'저공 제압', icon:'▽', nodes:[
    {id:'downburst', cost:4, name:'퍼지는 돌풍', desc:'바람 강타의 반경 32 → 44m. 두 대열을 한꺼번에 공격'},
    {id:'crosswind', requires:'downburst', night:2, cost:6, name:'잔류 돌풍', desc:'강타 경직 1.8 → 4초. 경직 중 창병의 찌르기 피해 +50%'},
  ]},
  {name:'부대 지휘', icon:'⚑', nodes:[
    {id:'standard', cost:4, name:'수호의 군기', desc:'용과 90m 안에 있는 창병이 받는 피해 40% 감소'},
    {id:'volley', requires:'standard', night:2, cost:6, name:'날갯짓 신호', desc:'용과 90m 안에 있는 궁수의 사격 간격 1.6 → 1초'},
  ]},
];

export function commandsReach(upgrades, dragon, unit) {
  return !!upgrades?.standard && !!dragon && dragon.distanceToSquared(unit) <= 90 * 90;
}

export function applyHunt(bolt, enemy, upgrades) {
  if (!upgrades?.beacon || !(enemy.userData.lit > 0)) return bolt.dmg;
  if (upgrades.pursuit && !bolt.pursuitUsed) {
    bolt.pierce++;
    bolt.pursuitUsed = true;
  }
  return 1.5 * bolt.dmg;
}
