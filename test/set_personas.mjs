import { PERSONAS } from '../docs/js/ai/personas.js';
export const base = {};
export const tests = Object.fromEntries(PERSONAS.map((p) => [p.id, p]));
