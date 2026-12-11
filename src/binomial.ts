const halfLogTwoPi = Math.log(2 * Math.PI) / 2
const stirlingCoefficients = [1 / 12, -1 / 360, 1 / 1260, -1 / 1680, 1 / 1188]

function stirlingError(value: number): number {
  if (value < 16) {
    let logFactorial = 0
    for (let factor = 2; factor <= value; factor++) {
      logFactorial += Math.log(factor)
    }
    return logFactorial - ((value + 0.5) * Math.log(value) - value + halfLogTwoPi)
  }

  const squared = value * value
  return stirlingCoefficients.reduceRight((sum, coefficient) => coefficient + sum / squared, 0) / value
}

function deviance(observed: number, expected: number): number {
  const difference = observed - expected
  const ratio = difference / (observed + expected)
  if (Math.abs(ratio) >= 0.1) {
    return observed * (Math.log(observed) - Math.log(expected)) - difference
  }

  // Near the mean, the series avoids subtracting nearly equal terms.
  const squaredRatio = ratio * ratio
  let term = 2 * observed * ratio * squaredRatio
  let sum = difference * ratio
  for (let denominator = 3; ; denominator += 2) {
    const next = sum + term / denominator
    if (next === sum) return sum
    sum = next
    term *= squaredRatio
  }
}

// Loader's saddle-point form of the binomial mass function, evaluated in log space.
// https://www.r-project.org/doc/reports/CLoader-dbinom-2002.pdf
export function binomialLogProbability(openings: number, drops: number, chance: number): number {
  if (!Number.isSafeInteger(openings) || openings < 0 || !Number.isSafeInteger(drops)
      || !(chance >= 0 && chance <= 1)) {
    throw new RangeError("Binomial probabilities require whole counts and a chance between zero and one")
  }
  if (drops < 0 || drops > openings) return -Infinity
  if (openings === 0 || chance === 0) return drops === 0 ? 0 : -Infinity
  if (chance === 1) return drops === openings ? 0 : -Infinity
  if (drops === 0) return openings * Math.log1p(-chance)
  if (drops === openings) return openings * Math.log(chance)

  const misses = openings - drops
  const logScale = halfLogTwoPi + Math.log(drops * misses / openings) / 2
  const logCorrection = stirlingError(openings) - stirlingError(drops) - stirlingError(misses)
  return logCorrection - logScale - deviance(drops, openings * chance)
    - deviance(misses, openings * (1 - chance))
}

export function minimumOpeningsForDrop(chance: number, targetPercent: number): number | null {
  if (!(chance >= 0 && chance <= 1 && targetPercent >= 0 && targetPercent <= 100)) {
    throw new RangeError("Expected a drop chance from 0 to 1 and a target percentage from 0 to 100")
  }
  if (targetPercent === 0) return 0
  if (chance === 1) return 1
  if (chance === 0 || targetPercent === 100) return Infinity

  // Solve (1 - chance)^openings <= 1 - target in log space.
  const logTargetMiss = targetPercent > 50
    ? Math.log((100 - targetPercent) / 100)
    : Math.log1p(-targetPercent / 100)
  const estimate = logTargetMiss / Math.log1p(-chance)
  if (estimate > Number.MAX_SAFE_INTEGER) return null

  // Floating-point rounding can put an exact whole-number boundary just above the integer.
  const nearest = Math.round(estimate)
  const tolerance = Math.min(4 * Number.EPSILON * estimate, 1e-10)
  const rounded = Math.abs(estimate - nearest) <= tolerance ? nearest : Math.ceil(estimate)
  return Math.max(1, rounded)
}
