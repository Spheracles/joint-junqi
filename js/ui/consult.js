// 深度問策：請 Claude 以該人物的心智模型，在引擎算出的候選中做取捨。
// 只在 claude.ai 內、由使用者按下按鈕時才會呼叫；其他環境會自動隱藏。
import { button, h, put } from './dom.js';

let pending = null;
const sampler = () => {
  if (!window.claude?.use) return Promise.resolve(null);
  pending ||= window.claude.use('sample').catch(() => null);
  return pending;
};
let blocked = false;
export const canConsult = async () => !blocked && !!(await sampler());

function brief(adviser, list) {
  const { bio, sc, data } = adviser;
  const { S, game } = sc.m;
  const army = game.key === 'army';
  return [
    `你在一款${army ? '傳統陸軍棋' : '原創軍棋'}遊戲中擔任玩家的幕僚，依「${bio.name}」的心智模型分析棋局。這是遊戲用的認知模擬，不是歷史人物本人，不要聲稱自己是本人，也不要引用史料中的名言。`,
    '五個心智模型：',
    ...bio.models.map(([n, gist, board], i) => `${i + 1}. ${n}：${gist}${board}`),
    `棋風：${bio.play}`,
    '',
    `目前是第 ${(S.ply >> 1) + 1} 回合，玩家是${sc.side ? '藍軍' : '紅軍'}${army ? '' : sc.side ? '（東岸）' : '（西岸）'}。${data.say}`,
    '引擎已經算出下列合法候選，編號、內容與事實如下（勝率依公開情報推算）：',
    ...list.map((x, i) => `${i + 1}. ${army ? '' : `［${game.BRANCH_NAME[x.b]}］`}${x.title}。${x.facts.join('')}引擎評分 ${x.score}，風險 ${{ low: '低', mid: '中', high: '高' }[x.risk]}，主要出自「${x.modelName}」。`),
    '',
    '請只從候選中選一個。第一行只寫「採用：編號」。接著用繁體中文寫兩到三句話：先說是哪一兩個心智模型主導判斷，再說為什麼勝過其他候選，最後一句說明什麼情況下應該改變主意。總長不超過 120 字，不要使用條列或標題。',
  ].join('\n');
}

export async function consult(adviser, box) {
  const sample = await sampler();
  const { sc, data } = adviser;
  if (!sample || !data) return;
  const list = [];
  for (const x of [data.best, ...data.branches.flatMap((b) => b.list)]) {
    if (x && !list.some((y) => y.title === x.title)) list.push(x);
  }
  if (!list.length) return;
  const stop = new AbortController();
  const mark = sc.m.log.length;
  const out = h('p', { class: 'say', text: '正在請 Claude 推敲。' });
  put(box, h('div', { class: 'note' }, out));
  // 剩下不到六秒，或玩家已經下令，就停止等待
  const guard = setInterval(() => {
    if (sc.dead || sc.m.log.length !== mark || sc.m.left() < 6000) stop.abort();
  }, 300);
  const clean = (t) => t.replace(/^\s*採用[：:]\s*\d+\s*/, '').trim();
  try {
    const r = await sample(brief(adviser, list), {
      signal: stop.signal, cache: false, onText: ({ text }) => { out.textContent = clean(text) || '正在請 Claude 推敲。'; },
    });
    out.textContent = clean(r.text);
    const n = Number(/採用[：:]\s*(\d+)/.exec(r.text)?.[1]) - 1;
    const x = list[n];
    if (x && sc.m.isLegal(x.a)) {
      box.append(h('div', { class: 'row tight' }, button(`採納：${x.title}`, () => adviser.accept(x), 'main small', 'check')));
      sc.board.suggest([sc.pad.pathOf(x.a)]);
    }
  } catch (e) {
    if (e?.code === 'not_granted') {
      blocked = true;
      box.replaceChildren();
    } else {
      out.textContent = stop.signal.aborted ? '這一步來不及問完，先依上方的建議行動。' : e?.code === 'rate_limited' ? '問得太頻繁了，稍後再試。' : '這次沒有得到回覆，可以再按一次。';
    }
  } finally {
    clearInterval(guard);
  }
}
