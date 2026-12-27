// 公開網站版的連線：在記憶體裡模擬中繼站，檢查名單同步、隱私、冒名、掉訊息與斷線重連。
import assert from 'node:assert/strict';

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (ok, what) => {
  for (let i = 0; i < 300; i++) {
    if (ok()) return;
    await wait(20);
  }
  assert.fail(`等不到：${what}`);
};

// ── 模擬中繼站：只認得本遊戲會用到的四種封包 ──
const hubs = new Map(); // 網址 → {on, lines}
const hub = (url) => hubs.get(url) || hubs.set(url, { on: true, lines: new Set(), seen: [], drop: 0 }).get(url);
globalThis.WebSocket = class {
  constructor(url, proto) {
    assert.equal(proto, 'mqtt');
    this.hub = hub(url);
    this.topics = new Set();
    this.readyState = 0;
    setTimeout(() => {
      if (!this.hub.on) { this.close(); return; }
      this.readyState = 1;
      this.hub.lines.add(this);
      this.onopen();
    }, 2);
  }

  send(b) {
    const kind = b[0] >> 4;
    let i = 1;
    while (b[i++] & 128);
    const text = (at) => new TextDecoder().decode(b.subarray(at + 2, at + 2 + ((b[at] << 8) | b[at + 1])));
    if (kind === 1) this.push([0x20, 2, 0, 0]);
    else if (kind === 8) this.topics.add(text(i + 2));
    else if (kind === 10) this.topics.delete(text(i + 2));
    else if (kind === 12) this.push([0xd0, 0]);
    else if (kind === 3) {
      const topic = text(i);
      this.hub.seen.push([topic, b.slice(i + 2 + topic.length)]);
      if (this.hub.drop-- > 0) return;
      for (const l of this.hub.lines) if (l.topics.has(topic)) l.push(b);
    }
  }

  push(bytes) { setTimeout(() => { if (this.readyState === 1) this.onmessage({ data: Uint8Array.from(bytes).buffer }); }, 3); }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.hub.lines.delete(this);
    setTimeout(() => this.onclose?.(), 1);
  }
};
const cut = (url) => { hub(url).on = false; for (const l of [...hub(url).lines]) l.close(); };

// ── 瀏覽器才有的東西 ──
globalThis.document = { hidden: false, addEventListener() {} };
globalThis.addEventListener = () => {};
const { openRelay } = await import('../js/net/relay.js');

const A = 'wss://a/mqtt';
const B = 'wss://b/mqtt';
const open = async () => {
  const r = await openRelay([{ url: A }, { url: B }]);
  r.onPeers(({ peers }) => { r.list = peers.filter((p) => !p.sameTab).map((p) => p.presence.t); });
  await until(() => r.list, '連線');
  return r;
};
const [host, guest, crowd] = await Promise.all([open(), open(), open()]);
const at = (r, role) => r.list.find((t) => t.role === role);
const info = (a, b, x = {}) => ({ id: 'table00001', toks: [a, b], names: ['甲', '乙'], cfg: {}, ...x });
const SECRET = 'DEPLOYMENT-SECRET';

// 1. 開房：大廳看得到基本資料
const h = await host.seat();
await host.presence({ t: { id: 'table00001', role: 'host', nick: '甲', tok: h.tok, cfg: { game: 'army' }, side: 0 } });
await until(() => at(crowd, 'host'), '大廳出現房間');
assert.deepEqual(at(crowd, 'host'), { id: 'table00001', role: 'host', nick: '甲', cfg: { game: 'army' }, side: 0 });

// 2. 入座：同桌的人看得到完整狀態，大廳只看得到對局資料，不含佈陣
const g = await guest.seat();
await guest.presence({ t: { id: 'table00001', role: 'join', nick: '乙', tok: g.tok } });
await until(() => at(host, 'join')?.tok === g.tok, '房主看到對手');
const play = { id: 'table00001', role: 'play', tok: h.tok, info: info(h.tok, g.tok), dep: SECRET, log: 'x', ply: 3 };
await host.presence({ t: play });
await until(() => at(guest, 'play')?.dep === SECRET, '對手收到佈陣');
await until(() => at(crowd, 'play'), '大廳出現對局');
assert.equal(at(crowd, 'play').dep, undefined);
assert.equal(at(crowd, 'join'), undefined);

// 3. 中繼站經手的內容全部加密
const wire = [A, B].flatMap((u) => hub(u).seen).map(([t, b]) => t + new TextDecoder('latin1').decode(b)).join('\n');
assert.ok(wire.length > 1000 && !wire.includes(SECRET) && !wire.includes('table00001'));

// 4. 冒用座位代號的狀態一律不採信
crowd.sit('table00001');
await crowd.presence({ t: { ...play, resign: true } });
await wait(400); // 也等大家回應完剛才的招呼，下一項才不會被那些訊息補上
assert.ok(![...host.list, ...guest.list].some((t) => t.resign));

// 5. 漏掉一則更新，下一次報平安時會補齊
hub(A).drop = 1;
hub(B).drop = 1;
await host.presence({ t: { ...play, log: 'xy' } });
await wait(120);
assert.equal(at(guest, 'play').log, 'x');
await host.say(host.table);
await until(() => at(guest, 'play').log === 'xy', '補齊漏掉的行動');

// 6. 一個中繼站掛掉不影響；全部掛掉再恢復也接得回來
cut(A);
await host.presence({ t: { ...play, log: 'xyz' } });
await until(() => at(guest, 'play')?.log === 'xyz', '只剩一個中繼站');
let line = true;
guest.onConnection((ok) => { line = ok; });
cut(B);
await until(() => !line, '發現斷線');
await host.presence({ t: { ...play, log: 'xyzw' } });
hub(A).on = true;
await until(() => line && at(guest, 'play')?.log === 'xyzw', '恢復連線');

// 7. 用保存的金鑰可以回到原來的座位；離開時大家立刻知道
const back = await open();
assert.equal((await back.seat(h.key)).tok, h.tok);
host.leave();
await until(() => !at(guest, 'play'), '離開');
await back.presence({ t: { ...play, log: 'again' } });
await until(() => at(guest, 'play')?.log === 'again', '回到座位');

// 8. 私人房間不會出現在大廳
back.leave();
await back.seat();
await back.presence({ t: { id: 'secret0001', role: 'host', nick: '甲', tok: back.me.tok, priv: 1 } });
await wait(150);
assert.ok(!crowd.list.some((t) => t.id === 'secret0001'));
console.log('公開網站版的連線：8 項檢查全部通過');
process.exit(0);
