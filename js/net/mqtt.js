// 最小的 MQTT 3.1.1 用戶端：走 WebSocket，只用 QoS 0，也就是「發布」與「訂閱」兩件事。
const enc = new TextEncoder();
const dec = new TextDecoder();
const KEEP = 60; // 告訴中繼站：超過這個秒數（再加一半）沒有消息，就當作離線
const PING = 20000;
const DEAD = 45000;
const PATIENCE = 12000; // 連線與登入最多等多久

const text = (s) => {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};

function packet(head, ...parts) {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const len = [];
  let n = size;
  do {
    len.push((n % 128) | (n > 127 ? 128 : 0));
    n = Math.floor(n / 128);
  } while (n);
  const out = new Uint8Array(1 + len.length + size);
  out[0] = head;
  out.set(len, 1);
  let at = 1 + len.length;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export class Mqtt {
  /**
   * @param {{url:string, user?:string, pass?:string}} relay
   * @param {{open:Function, message:Function, close:Function}} on close 一定會呼叫，而且只呼叫一次
   */
  constructor({ url, user, pass }, on) {
    this.on = on;
    this.ready = false;
    this.id = 0;
    this.buf = new Uint8Array(0);
    this.heard = this.pinged = Date.now();
    this.timer = setTimeout(() => this.end(), PATIENCE);
    const ws = new WebSocket(url, 'mqtt');
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      const flags = 2 | (user ? 128 : 0) | (pass ? 64 : 0); // 2：不保留上次的連線狀態
      const name = `jq${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 8)}`;
      ws.send(packet(0x10, text('MQTT'), [4, flags, 0, KEEP], text(name), user ? text(user) : [], pass ? text(pass) : []));
    };
    ws.onmessage = (e) => this.feed(new Uint8Array(e.data));
    ws.onclose = () => this.end();
    ws.onerror = () => this.end();
  }

  /** 一則 WebSocket 訊息可能只含半個封包，也可能含好幾個。 */
  feed(bytes) {
    if (this.over) return;
    this.heard = Date.now();
    let b = bytes;
    if (this.buf.length) {
      b = new Uint8Array(this.buf.length + bytes.length);
      b.set(this.buf);
      b.set(bytes, this.buf.length);
    }
    let at = 0;
    while (at < b.length && !this.over) {
      let size = 0;
      let i = at + 1;
      let more = true;
      for (let k = 1; more; k *= 128) {
        if (i >= b.length || i - at > 4) break;
        size += (b[i] & 127) * k;
        more = (b[i++] & 128) !== 0;
      }
      if (more) {
        if (i - at > 4) this.end();
        break;
      }
      if (i + size > b.length) break;
      this.take(b[at], b.subarray(i, i + size));
      at = i + size;
    }
    this.buf = b.slice(at);
  }

  take(head, body) {
    const kind = head >> 4;
    if (kind === 2) { // CONNACK
      if (body[1] !== 0) {
        this.end();
        return;
      }
      clearTimeout(this.timer);
      this.ready = true;
      this.on.open();
    } else if (kind === 3) { // PUBLISH
      const n = (body[0] << 8) | body[1];
      const skip = 2 + n + (head & 6 ? 2 : 0);
      if (skip <= body.length) this.on.message(dec.decode(body.subarray(2, 2 + n)), body.slice(skip));
    }
  }

  send(bytes) { if (this.ready && this.ws.readyState === 1) this.ws.send(bytes); }

  subscribe(topic) {
    this.id = (this.id % 65535) + 1;
    this.send(packet(0x82, [this.id >> 8, this.id & 255], text(topic), [0]));
  }

  unsubscribe(topic) {
    this.id = (this.id % 65535) + 1;
    this.send(packet(0xa2, [this.id >> 8, this.id & 255], text(topic)));
  }

  publish(topic, bytes) { this.send(packet(0x30, text(topic), bytes)); }

  /** 定期呼叫：太久沒有消息就先問一聲，仍沒有回音便放棄這條連線。 */
  check(now = Date.now(), hurry = false) {
    if (!this.ready) return;
    if (now - this.heard > DEAD) this.end();
    else if (hurry || now - Math.max(this.heard, this.pinged) > PING) {
      this.pinged = now;
      this.send(packet(0xc0));
    }
  }

  end() {
    if (this.over) return;
    this.over = true;
    this.ready = false;
    clearTimeout(this.timer);
    try {
      if (this.ws.readyState === 1) this.ws.send(packet(0xe0));
      this.ws.close();
    } catch { /* 已經關了 */ }
    this.on.close();
  }
}
