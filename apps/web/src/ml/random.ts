export type RandomSource = () => number

export function createSeededRandom(seed: number): RandomSource {
  let state = seed >>> 0

  return () => {
    state += 0x6d2b79f5

    let value = state

    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export function randomBoolean(
  random: RandomSource,
  probability: number,
): number {
  return random() < probability ? 1 : 0
}

export function randomNormal(
  random: RandomSource,
): number {
  const first = Math.max(random(), Number.EPSILON)
  const second = random()

  return (
    Math.sqrt(-2 * Math.log(first)) *
    Math.cos(2 * Math.PI * second)
  )
}

export function clamp(
  value: number,
  minimum: number,
  maximum: number,
): number {
  return Math.min(maximum, Math.max(minimum, value))
}
