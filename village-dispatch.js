import * as T from './vendor/three.module.js';

// The fee is paid at the road, after the player signals the cart or sets the cords.
export function createDispatch(night, directions, totals) {
  const routes = directions.map(({id, name}) => {
    const {knight = 0, siege = 0} = totals[id] || {};
    return {id, name, ground: knight + siege};
  });
  return {night, routes, order: null, destination: null, coins: 0, cords: 0};
}

export function orderDispatch(state, order) {
  if (state.destination || !['convoy', 'engineers'].includes(order)) return false;
  state.order = order;
  return true;
}

export function routeFee(state, route, order = state.order) {
  if (order === 'engineers') return state.night === 1 ? 6 : 4;
  const quietest = Math.min(...state.routes.map(r => r.ground));
  return (state.night === 1 ? 9 : 6) - (route.ground > quietest ? 3 : 0);
}

export function finishDispatch(state, dir) {
  const route = state.routes.find(r => r.id === dir);
  if (!route || !state.order || state.destination) return false;
  state.coins = routeFee(state, route);
  state.destination = dir;
  state.cords = state.order === 'engineers' ? 2 : 0;
  return true;
}

export function snagKnight(state, raid, radius) {
  if (!state?.cords || !raid.ground || raid.caughtCord || raid.dir.id !== state.destination || radius > 39 || radius < 31) return false;
  state.cords--;
  raid.caughtCord = true;
  raid.stagger = Math.max(raid.stagger || 0, 3);
  return true;
}

export function createDispatchScene(scene, base, groundAt) {
  const mint = new T.MeshBasicMaterial({color:0x73ecbb});
  const amber = new T.MeshBasicMaterial({color:0xffb267});
  const wood = new T.MeshStandardMaterial({color:0x806043, roughness:.9});
  const dusk = new T.MeshStandardMaterial({color:0x40382f, roughness:.85});
  const canvas = new T.MeshStandardMaterial({color:0xced5b7, roughness:.9});
  const signs = new Map();
  const post = new T.CylinderGeometry(.1,.17,5,7);
  const lantern = new T.OctahedronGeometry(.7);
  const hoop = new T.TorusGeometry(2.4,.065,5,32);
  function piece(group, geometry, material, x, y, z) {
    const obj = new T.Mesh(geometry, material);
    obj.position.set(x,y,z); group.add(obj); return obj;
  }
  for (const pad of base.pads.filter(p => p.type === 'gate')) {
    const marker = new T.Group();
    marker.position.copy(pad.pos);
    piece(marker,post,wood,0,2.5,0);
    const light = piece(marker,lantern,mint,0,5.2,0);
    const ring = piece(marker,hoop,mint,0,.45,0); ring.rotation.x = Math.PI / 2;
    const board = document.createElement('canvas'); board.width = 256; board.height = 64;
    const ink = board.getContext('2d');
    ink.fillStyle = '#20251f'; ink.fillRect(0,0,256,64);
    ink.fillStyle = '#fff3d1'; ink.font = 'bold 35px sans-serif'; ink.textAlign = 'center';
    ink.fillText(pad.dir.name+' 길',128,44);
    const map = new T.CanvasTexture(board); map.colorSpace = T.SRGBColorSpace;
    const nameplate = new T.Sprite(new T.SpriteMaterial({map,depthWrite:false}));
    nameplate.scale.set(6.4,1.6,1); nameplate.position.y = 6.9; marker.add(nameplate);
    marker.visible = false; scene.add(marker);
    signs.set(pad.dir.id, {marker,light,ring});
  }
  const cart = new T.Group();
  piece(cart,new T.BoxGeometry(1.65,.45,2.7),wood,0,1,0);
  const cover = piece(cart,new T.CylinderGeometry(.86,.86,2.1,12,1,false,Math.PI/2,Math.PI),canvas,0,1.32,0);
  cover.rotation.x = Math.PI / 2;
  const wheel = new T.CylinderGeometry(.47,.47,.16,10);
  for (const x of [-.95,.95]) for (const z of [-.8,.8]) piece(cart,wheel,dusk,x,.49,z).rotation.z = Math.PI / 2;
  cart.visible = false; scene.add(cart);
  const cordGroup = new T.Group(), spike = new T.ConeGeometry(.17,1.8,6);
  for (const x of [-3.5,3.5]) piece(cordGroup,spike,wood,x,.85,0);
  const line = new T.BoxGeometry(7,.08,.08);
  const cords = [.45,.85].map(y => piece(cordGroup,line,amber,0,y,0));
  cordGroup.visible = false; scene.add(cordGroup);
  let travel = 0;

  function sync(state, phase) {
    for (const [id, {marker,light,ring}] of signs) {
      marker.visible = phase === 'day' && !!state.order && !state.destination && state.routes.some(route => route.id === id);
      light.material = ring.material = state.order === 'engineers' ? amber : mint;
    }
  }
  function reset() { cart.visible = cordGroup.visible = false; travel = 0; }
  function resolved(state, pad) {
    if (state.order === 'convoy') {
      travel = 0; cart.visible = true; cart.position.copy(pad.pos); cart.rotation.y = -pad.dir.a;
    } else {
      cordGroup.position.copy(pad.pos).addScaledVector(new T.Vector3(Math.sin(pad.dir.a),0,-Math.cos(pad.dir.a)),8);
      cordGroup.position.y = groundAt(cordGroup.position.x,cordGroup.position.z);
      cordGroup.rotation.y = -pad.dir.a; cordGroup.visible = true;
      cords.forEach(c => { c.visible = true; });
    }
  }
  function update(dt) {
    if (!cart.visible) return;
    travel += dt;
    cart.translateZ(-7*dt);
    cart.position.y = groundAt(cart.position.x,cart.position.z) + .035*Math.sin(travel*13);
    if (travel >= 3.5) cart.visible = false;
  }
  function used(remaining) { cords[remaining].visible = false; if (!remaining) cordGroup.visible = false; }
  return {sync, reset, resolved, update, used};
}

// Reuse the merchant dialog, including its existing keyboard/touch behavior.
export function showDispatchOrders(menu, state, onOrder) {
  const before = menu.querySelector('[data-sell]');
  if (!before) return;
  const heading = document.createElement('p');
  if (state.destination) {
    heading.textContent = `현장 일감 완료 · ${state.routes.find(r => r.id === state.destination).name} · 금화 +${state.coins}`;
    before.before(heading); return;
  }
  heading.textContent = `오늘 마을에서 맡을 일 하나 · ${state.routes.map(r => r.name+' 지상 '+r.ground+'명').join(' / ')}`;
  before.before(heading);
  const fares = state.routes.map(r => routeFee(state,r,'convoy'));
  const fareText = Math.max(...fares) === Math.min(...fares)
    ? `두 길의 기사 수가 같아 어느 쪽이든 금화 ${fares[0]}.`
    : `기사가 적은 길은 금화 ${Math.max(...fares)}, 많은 길은 ${Math.min(...fares)}.`;
  const cards = [
    ['convoy', '피란 수레의 길잡이', '성문에서 출발 신호. ' + fareText],
    ['engineers', '공병의 발목줄', `성문 밖에 줄 두 가닥 설치. 선두 기사 두 명을 각각 3초 지연 · 금화 ${routeFee(state,state.routes[0],'engineers')}.`]
  ];
  for (const [id,title,description] of cards) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.dispatch = id;
    b.textContent = title + (state.order === id ? ' · 맡은 일' : '');
    const detail = document.createElement('small'); detail.textContent = description;
    b.append(detail); b.onclick = () => onOrder(id); before.before(b);
  }
}
