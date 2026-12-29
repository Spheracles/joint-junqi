// 美術圖鑑的資料：哪一種棋子有哪些圖、各是照什麼設計的。
// 圖檔在 img/art/red 與 img/art/blue：代號-1 是主圖，代號-2 是戰場情境，代號-t 是小圖。

/** 有第二張「戰場情境」圖的棋子。 */
const SCENES = new Set(['CIC', 'COR', 'LTG', 'DIV', 'BRG', 'REG', 'BAT', 'COM', 'RIF', 'MEC', 'ARM', 'CHM', 'SIG', 'ENG']);

/** 同一種棋子有幾位人物。 */
export const PEOPLE_OF = { DIV: 2, BRG: 2, REG: 2, BAT: 2, COM: 2, PLT: 3, RIF: 4 };

/** 陣營徽章：[名稱, 英文名稱]。 */
export const CRESTS = [['緋曜金翅徽', 'Crimson Goldenwing Insignia'], ['蒼曜銀翼徽', 'Azure Silverwing Insignia']];

/** 設定原型，依美術圖原稿的檔名：[紅方, 藍方]。 */
export const ORIGIN = {
  MEC: ['步兵戰鬥車（IFV）', '步兵戰鬥車（IFV）'],
  ARM: ['裝甲運兵車（APC）', '裝甲運兵車（APC）'],
  MG: ['打赤膊、留寸頭的壯漢扛著加特林機槍（Gatling gun）', '德式 RMG 7.62，7.62×51mm 同軸機槍'],
  TK: ['法製勒克萊爾戰車（Char Leclerc，AMX-56）', 'T-90 主力戰車'],
  ART: ['M116 Howitzer 榴彈炮車', '3 英寸 50 倍單管砲'],
  AA: ['烏克蘭 ZU-23-2 型防空砲武裝卡車', '波佛斯 60 口徑 40 公釐機關砲'],
  MSL: ['日製 25 式陸基反艦飛彈，搭配重型軍用卡車', '美製復仇者防空飛彈系統（AN/TWQ-1 Avenger）'],
  ATM: ['蘇聯製 2A3「聚光器」（Kondensator 2P）406 毫米巨型自走砲', '美製 M65 原子炮'],
  BOM: ['成捆的炸藥', '圓形炸彈'],
  GAS: ['毒霧兵', '毒霧兵'],
  MIN: ['M16A1 罐狀式地雷', 'M6A2 戰防雷'],
  TRP: ['捕熊用絆足陷阱', '捕獸夾'],
  FRT: ['14 英寸 50 倍徑艦砲', '3 英寸 50 倍單管砲'],
  BB: ['英國皇家海軍無畏號（Dreadnought）', '英王喬治五世級戰艦（King George V-class battleship）'],
  CA: ['法國裝甲巡洋艦杜普伊・德・洛姆號（Dupuy de Lôme）', '基洛夫級彼得大帝號飛彈巡洋艦'],
  GB: ['英國魚雷炮艦響尾蛇號（HMS Rattlesnake）', '獨立級近海任務艦（Independence-class littoral mission vessel）'],
  DD: ['韓國 KDX-3 世宗大王級神盾驅逐艦', '美國海軍阿利・伯克級驅逐艦（Arleigh Burke-class destroyer）'],
  SS: ['單人戰鬥用泰坦號（Titan）潛艇', '單人小型戰鬥潛水艇'],
  FTR: ['伊卡普-B（Eaca-B）', '飛行 075 超級戰鬥機（SV-F 07V Slug Flyer）'],
  BMR: ['俯衝轟炸機「飛行塔拉」（Flying Tara）', 'R-Shobu 型轟炸機'],
  HEL: ['美國海軍陸戰隊 AH-1Z 蝰蛇直升機', 'SV-H 03 單人武裝直升機（Slug Copter）'],
  REC: ['衛星式無人空拍機', '四軸無人空拍機，聚碳酸酯與鋁合金機身'],
};

/** 交戰示範的對手與結果：攻方勝 1、守方勝 2、同歸於盡 3、不分勝負 4，都符合實際規則。 */
export const RIVAL = {
  PLT: ['ENG', 1], RIF: ['ENG', 1], CHM: ['GAS', 1], SIG: ['REC', 1], ENG: ['MIN', 1], TK: ['MG', 1], ART: ['MG', 1], AA: ['MEC', 1], MSL: ['TK', 3], ATM: ['TK', 1],
  BOM: ['RIF', 3], MIN: ['RIF', 3], TRP: ['RIF', 2], BB: ['CA', 1], CA: ['GB', 1], GB: ['DD', 1], DD: ['SS', 1], SS: ['BB', 1], FTR: ['HEL', 1], BMR: ['TK', 1], REC: ['RIF', 4],
};

const dir = (side) => `img/art/${side ? 'blue' : 'red'}`;
/** 小圖；軍旗沒有自己的圖，用陣營徽章代替。 */
export const thumbOf = (name, side) => `${dir(side)}/${name === 'FLG' ? 'EMB' : name}-t.webp`;

/** 某一位的所有圖：[{src, label}]。kind 是棋子代號，name 可能帶著第幾位的編號。 */
export function artOf(kind, name, side) {
  const at = (file) => `${dir(side)}/${file}.webp`;
  if (kind === 'FLG') return [{ src: at('EMB-1'), label: '陣營徽章' }];
  if (kind === 'PLT') return [{ src: at(`${name}-0`), label: '人物像' }, { src: at('PLT-1'), label: '三人設定圖' }];
  const main = { src: at(`${name}-1`), label: kind === 'MEC' || kind === 'ARM' || !SCENES.has(kind) ? '設定圖' : '人物像' };
  return SCENES.has(kind) ? [main, { src: at(`${name}-2`), label: '戰場情境' }] : [main];
}
export const sheetOf = (side) => ({ src: `${dir(side)}/WPN-1.webp`, thumb: `${dir(side)}/WPN-t.webp`, label: '陸軍武器系統' });
