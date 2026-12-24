// The random numbers and the share of seeds of the stacked saves' random comparisons (#805).
// How many sequences each comparison runs, in eight tests so that none takes long on a busy machine.
// STACK_SEEDS widens it for a longer hunt (4000 take about two minutes each).
const SEEDS = Number(process.env.STACK_SEEDS) || 160
export const blocks = Array.from({ length: 8 }, (_, part) => [Math.floor(SEEDS * part / 8) + 1, Math.floor(SEEDS * (part + 1) / 8)])
export function random(seed) {
  let value = seed >>> 0
  const next = () => (value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 2 ** 32
  return { next, pick: list => list[Math.floor(next() * list.length)], under: chance => next() < chance }
}
