import * as T from './vendor/three.module.js';

export const WIND_STRIKE = {radius:32, altitude:75, damage:65, stagger:1.8};
const RING_SIZE = 13;

export function createWindDefense({scene, camera, towerPos, groundAt, playerPosition, targets, upgrades = () => ({}), damage, banner, sfx, burst, pulse, shake}) {
  const ringGeo = new T.TorusGeometry(RING_SIZE, .37, 8, 42);
  const ringMat = new T.MeshBasicMaterial({color:0x7de8eb, transparent:true, opacity:.82});
  const label = document.createElement('div');
  label.id = 'wind-waypoint'; label.hidden = true;
  document.body.appendChild(label);
  const group = new T.Group(); scene.add(group);
  const outlinePoints = new Float32Array(48 * 3);
  const outlineGeometry = new T.BufferGeometry();
  outlineGeometry.setAttribute('position', new T.BufferAttribute(outlinePoints, 3));
  const outline = new T.LineLoop(outlineGeometry, new T.LineBasicMaterial({color:0x84eff0}));
  outline.visible = false; outline.frustumCulled = false; scene.add(outline);
  let outlineX = Infinity, outlineZ = Infinity, aimHint = '';
  const projected = new T.Vector3(), direction = new T.Vector3(), relative = new T.Vector3();
  const rings = [];
  let charged = false;

  function reset() {
    group.clear(); rings.length = 0; charged = false; label.hidden = true; outline.visible = false;
  }
  function deploy(dirs) {
    reset();
    dirs.forEach((dir, i) => {
      const distance = i === 0 ? 125 : 205;
      const x = towerPos.x + Math.sin(dir.a) * distance, z = towerPos.z - Math.cos(dir.a) * distance;
      const ring = new T.Mesh(ringGeo, ringMat);
      ring.position.set(x, groundAt(x, z) + 31, z);
      ring.rotation.y = dir.a;
      group.add(ring); rings.push({dir, ring});
    });
  }
  const radius = () => upgrades().downburst ? 44 : WIND_STRIKE.radius;
  const inRange = (enemy, pos) => enemy.userData.raid?.ground && Math.hypot(enemy.position.x-pos.x, enemy.position.z-pos.z) <= radius();

  function preview(pos, raiders) {
    const height = pos.y - groundAt(pos.x, pos.z);
    outline.visible = height <= WIND_STRIKE.altitude;
    if (!outline.visible) { aimHint = '지면 75m 이내로 하강'; return; }
    if (Math.hypot(pos.x-outlineX, pos.z-outlineZ) >= 1) {
      outlineX = pos.x; outlineZ = pos.z;
      const points = outlineGeometry.attributes.position;
      for (let i = 0; i < points.count; i++) {
        const angle = i * Math.PI * 2 / points.count;
        const x = pos.x + Math.cos(angle) * radius(), z = pos.z + Math.sin(angle) * radius();
        points.setXYZ(i, x, groundAt(x,z) + .7, z);
      }
      points.needsUpdate = true;
    }
    const count = raiders.reduce((total, enemy) => total + (inRange(enemy, pos) ? 1 : 0), 0);
    aimHint = count ? `지상 적 ${count}명` : '기사 위로 이동';
    outline.material.color.setHex(count ? 0xffcc79 : 0x84eff0);
  }
  function update(active, raiders) {
    outline.visible = false;
    if (active && charged) preview(playerPosition(), raiders);
    group.visible = active && !charged;
    if (!active || charged || !rings.length) { label.hidden = true; return; }
    const pos = playerPosition();
    let nearest = rings[0];
    for (const entry of rings) if (pos.distanceToSquared(entry.ring.position) < pos.distanceToSquared(nearest.ring.position)) nearest = entry;
    const distance = pos.distanceTo(nearest.ring.position);
    if (distance <= RING_SIZE) {
      charged = true; preview(pos, raiders);
      group.remove(nearest.ring); rings.splice(rings.indexOf(nearest), 1);
      group.visible = false; label.hidden = true;
      banner('바람 충전', '지상 적 위에서 X · 바람 강타', 2);
      sfx?.('levelup'); burst?.(pos, 0x8debec, 22, 14, .75);
      return;
    }
    const point = nearest.ring.position;
    projected.copy(point).project(camera);
    const behind = camera.getWorldDirection(direction).dot(relative.subVectors(point, camera.position)) < 0;
    const edge = behind || Math.abs(projected.x) > .78 || Math.abs(projected.y) > .63;
    const x = T.MathUtils.clamp((behind ? -projected.x : projected.x) || 0, -.76, .76);
    const y = T.MathUtils.clamp((behind ? -projected.y : projected.y) || 0, -.60, .60);
    label.style.left = `${50 + x * 50}%`; label.style.top = `${50 - y * 50}%`;
    const text = `${edge ? '◇ ' : ''}${nearest.dir.name} 바람 고리 · ${Math.ceil(distance)}m`;
    if (label.textContent !== text) label.textContent = text;
    label.hidden = false;
  }
  function strike() {
    if (!charged) { banner('바람이 필요합니다', '바람 고리를 통과해 충전하세요', 1.4); return false; }
    const pos = playerPosition();
    const ground = groundAt(pos.x, pos.z);
    if (pos.y - ground > WIND_STRIKE.altitude) { banner('고도가 너무 높습니다', `지면 ${WIND_STRIKE.altitude}m 이내로 내려가세요`, 1.4); return false; }
    const hit = targets().filter(enemy => inRange(enemy, pos));
    if (!hit.length) { banner('아래에 지상 적이 없습니다', '기사 머리 위로 이동하세요', 1.4); return false; }
    charged = false; outline.visible = false;
    const impact = new T.Vector3(pos.x, ground + .7, pos.z);
    for (const enemy of hit) {
      enemy.userData.raid.stagger = Math.max(enemy.userData.raid.stagger || 0, upgrades().crosswind ? 4 : WIND_STRIKE.stagger);
      damage(enemy, WIND_STRIKE.damage);
    }
    pulse?.(impact, radius(), 0x8debec, .6); burst?.(impact, 0x8debec, 45, 24, 1.3);
    shake?.(.55); sfx?.('dive_shockwave'); banner('바람 강타', `지상 적 ${hit.length}마리 타격`, 1.2);
    return true;
  }
  return {deploy, reset, update, strike, get charged() { return charged; }, get aimHint() { return aimHint; }, get remaining() { return rings.length; }};
}
