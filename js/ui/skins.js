// 兩種玩法在畫面上不同的地方。對局、佈陣、設定與概覽都由這裡取用，不必各寫一份畫面。
import { gameOf } from '../core/games.js';
import * as army from './army.js';
import * as theater from './theater.js';

export const SKINS = { army, theater };
export const skinOf = (cfg) => SKINS[gameOf(cfg).key];
