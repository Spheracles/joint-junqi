// 兩軍的顏色，取自美術圖：紅軍緋紅配金，藍軍蒼藍配銀。
// 每個顏色為 [r, g, b, 光澤, 金屬感, 自發光]，皆為 0 到 1。
const rgb = (hex, ...rest) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).concat(rest);

const BOTH = {
  none: rgb('#ff00ff', 0, 0),
  skin: rgb('#f6c29b', 0.25, 0), skin2: rgb('#d79a68', 0.25, 0), skin3: rgb('#8d5631', 0.3, 0), blush: rgb('#ee9b7d', 0.2, 0),
  eye: rgb('#1c1412', 0.9, 0), white: rgb('#fbf7ef', 0.4, 0), mouth: rgb('#7a2c22', 0.2, 0),
  black: rgb('#1d1a1c', 0.35, 0), hairDark: rgb('#2a211f', 0.45, 0), hairBrown: rgb('#6a3f24', 0.45, 0), hairGrey: rgb('#a9a7a8', 0.45, 0), hairWhite: rgb('#ece9e4', 0.4, 0), hairBlond: rgb('#f0b945', 0.45, 0), hairSilver: rgb('#d3d0d2', 0.5, 0),
  boot: rgb('#2b2322', 0.62, 0), sole: rgb('#171314', 0.2, 0), glove: rgb('#2a2427', 0.45, 0), leather: rgb('#6b4326', 0.42, 0), pouch: rgb('#7d5a37', 0.3, 0), strap: rgb('#3b2b24', 0.35, 0), canvas: rgb('#8b8255', 0.12, 0), khaki: rgb('#b9a77c', 0.12, 0),
  steel: rgb('#aeb4bb', 0.75, 0.85), iron: rgb('#6a6d74', 0.55, 0.65), gun: rgb('#3f4046', 0.55, 0.45), gunDark: rgb('#27272c', 0.5, 0.35), brass: rgb('#e4b24a', 0.7, 0.8), wood: rgb('#96562a', 0.45, 0), tan: rgb('#cda775', 0.3, 0.1),
  rubber: rgb('#2f2d2f', 0.18, 0), tread: rgb('#4a4442', 0.3, 0.25), glass: rgb('#2c2440', 1, 0.15), lens: rgb('#4d86c9', 1, 0.2), shield: rgb('#b9cbe0', 1, 0.25), pane: rgb('#38405c', 1, 0.2),
  paper: rgb('#ecd9ac', 0.1, 0), lamp: rgb('#ffce3d', 0.6, 0, 0.75), fire: rgb('#ff5b2a', 0.4, 0, 0.8), toxic: rgb('#9be23a', 0.5, 0, 0.45), cyan: rgb('#5fd0ff', 0.6, 0, 0.6), green: rgb('#4f8a3a', 0.2, 0), leaf: rgb('#5d7a34', 0.12, 0), leaf2: rgb('#86953f', 0.12, 0),
  sand: rgb('#c5ab78', 0.08, 0), rock: rgb('#77706a', 0.12, 0), soil: rgb('#6c5a3b', 0.06, 0), grass: rgb('#6f8a3c', 0.06, 0), wave: rgb('#2f8fb4', 0.85, 0), foam: rgb('#dff3f7', 0.4, 0), sky: rgb('#8fc3e8', 0.3, 0), mask: rgb('#cbb58a', 0.3, 0), respir: rgb('#6c6d75', 0.5, 0.3), bandage: rgb('#f1ebde', 0.1, 0), solar: rgb('#25305f', 0.9, 0.25), deck: rgb('#4b3e40', 0.15, 0),
};

export const PAINTS = [
  { ...BOTH,
    main: rgb('#961822', 0.3, 0), deep: rgb('#610d15', 0.3, 0), cloth: rgb('#861b25', 0.1, 0), hard: rgb('#a31522', 0.72, 0.12), trim: rgb('#f0b546', 0.78, 0.82), trim2: rgb('#c98a2c', 0.7, 0.75), pants: rgb('#3a2c2e', 0.12, 0), pants2: rgb('#7d1a22', 0.12, 0), helm: rgb('#56494a', 0.4, 0.2), band: rgb('#a81e29', 0.3, 0), gem: rgb('#e8283a', 0.9, 0.1, 0.25), body: rgb('#96202b', 0.45, 0.08), body2: rgb('#701520', 0.4, 0.08), body3: rgb('#96202b', 0.45, 0.08), metal2: rgb('#57494a', 0.45, 0.4), base: rgb('#a8202b', 0.6, 0.1), flower: rgb('#e23a35', 0.5, 0) },
  { ...BOTH,
    main: rgb('#2546b4', 0.32, 0), deep: rgb('#16266b', 0.3, 0), cloth: rgb('#27448f', 0.1, 0), hard: rgb('#1f46d8', 0.72, 0.12), trim: rgb('#e3e4ea', 0.75, 0.62), trim2: rgb('#b9b7bd', 0.65, 0.6), pants: rgb('#26316a', 0.12, 0), pants2: rgb('#24398c', 0.12, 0), helm: rgb('#3b4260', 0.45, 0.15), band: rgb('#2a4aa8', 0.3, 0), gem: rgb('#f2f4fa', 0.85, 0.35), body: rgb('#8a8675', 0.32, 0.1), body2: rgb('#2f57b8', 0.42, 0.08), body3: rgb('#2a52c0', 0.5, 0.08), metal2: rgb('#66655f', 0.4, 0.35), base: rgb('#2450c8', 0.6, 0.1), flower: rgb('#dfe2ea', 0.6, 0.5) },
];
