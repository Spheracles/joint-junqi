// 瀏覽器本機的便利資料：設定、自訂陣形、最近的對局。讀寫失敗時安靜略過，不影響遊玩。

const KEY = 'junqi.v1.';

export function load(name, fallback) {
  try {
    const raw = localStorage.getItem(KEY + name);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
export function save(name, value) {
  try {
    localStorage.setItem(KEY + name, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function drop(name) {
  try {
    localStorage.removeItem(KEY + name);
  } catch { /* 無妨 */ }
}

/**
 * 每個分頁各自一份的資料（同一台裝置開兩個分頁對弈時不會互相覆蓋）。
 * 分頁關閉後改讀共用的備份；shared 為 false 時不留備份，只在重新整理後有效。
 */
export function loadTab(name, shared = true) {
  try {
    const raw = sessionStorage.getItem(KEY + name);
    if (raw) return JSON.parse(raw);
  } catch { /* 改讀備份 */ }
  return shared ? load(name, null) : null;
}
export function saveTab(name, value, shared = true) {
  try {
    sessionStorage.setItem(KEY + name, JSON.stringify(value));
  } catch { /* 仍有備份 */ }
  if (shared) save(name, value);
}
export function dropTab(name) {
  try {
    sessionStorage.removeItem(KEY + name);
  } catch { /* 無妨 */ }
  drop(name);
}

export const settings = {
  sound: true,
  split: null, // 手機直向時棋盤佔視窗高度的比例；null 為預設
  ...load('settings', {}),
};
export const setSetting = (k, v) => {
  settings[k] = v;
  save('settings', settings);
};

const MAX_RECORDS = 12;
export const records = () => load('records', []);
export function addRecord(r) {
  const list = [r, ...records().filter((x) => x.id !== r.id)].slice(0, MAX_RECORDS);
  save('records', list);
}
export const removeRecord = (id) => save('records', records().filter((x) => x.id !== id));
