// The expedition resumes at dawn, after its income and free gate repairs.
const KEY = 'dragonEmpireExpeditionDawn.v1';
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const integer = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;

export function readCampaignCheckpoint(store) {
  try {
    const data = JSON.parse(store.get(KEY));
    if (!record(data) || data.version !== 1 || !integer(data.night,1,7) ||
        !integer(data.seed,0,0xffffffff) || !integer(data.coins,0,1000000) ||
        !Number.isFinite(data.towerHp) || data.towerHp <= 0 || data.towerHp > 100 ||
        !record(data.pads) || !record(data.upgrades) || !record(data.bag) || !record(data.stats) ||
        !Array.isArray(data.stats.crafted) || !Array.isArray(data.collected) ||
        !integer(data.archerCount,0,8) || !integer(data.archerTrained,data.archerCount,8)) return null;
    if (Object.values(data.pads).some(n => !integer(n,0,2)) ||
        Object.values(data.bag).some(n => !integer(n,0,1000000)) ||
        Object.values(data.upgrades).some(value => value !== true)) return null;
    const h = data.hero;
    if (!record(h) || !integer(h.level,1,29) || !['flame','storm'].includes(h.path) ||
        ![h.xp,h.kills,h.time].every(n => Number.isFinite(n) && n >= 0)) return null;
    return data;
  } catch { return null; }
}

export function saveCampaignDawn(store, dawn) {
  try {
    const serialized = JSON.stringify({...dawn,version:1});
    store.set(KEY, serialized);
    return store.get(KEY) === serialized;
  } catch { return false; }
}

export function finishCampaignSave(store, seed) {
  if (readCampaignCheckpoint(store)?.seed === seed) store.set(KEY, '');
}
