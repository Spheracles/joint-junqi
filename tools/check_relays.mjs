// 檢查公共中繼站是否正常：node tools/check_relays.mjs [秒數]
// 每一站都開兩條連線互送訊息，量測送達數量與時間。需要能直接連上網路的電腦。
import { Mqtt } from '../js/net/mqtt.js';
import { RELAYS } from '../js/net/relays.js';

const SECONDS = Number(process.argv[2] || 10);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const connect = (relay, message) => new Promise((ok, no) => {
  const m = new Mqtt(relay, { open: () => ok(m), message, close: () => no(new Error('連不上')) });
});

async function check(relay) {
  const topic = `jq/${Math.random().toString(36).slice(2, 14)}`;
  const sent = [];
  const lag = [];
  try {
    const a = await connect(relay, () => {});
    const b = await connect(relay, (_, x) => lag.push(Date.now() - sent[x[0]]));
    b.subscribe(topic);
    await wait(1000);
    for (let i = 0; i < SECONDS; i++) {
      sent.push(Date.now());
      a.publish(topic, new Uint8Array(3000).fill(i));
      await wait(1000);
    }
    lag.sort((x, y) => x - y);
    return lag.length ? `正常，送達 ${lag.length}／${SECONDS}，通常 ${lag[lag.length >> 1]} 毫秒` : '連得上，但收不到訊息';
  } catch (e) {
    return e.message;
  }
}
const out = await Promise.all(RELAYS.map(check));
RELAYS.forEach((r, i) => console.log(`${r.url}　${out[i]}`));
process.exit(0);
