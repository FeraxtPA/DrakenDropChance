import type { Chest, Reward } from "./loot-tables.ts"

const percentageTolerance = 1e-9

function prepareRolls(chest: Chest) {
  return chest.groups.map((group) => {
    const total = group.reduce((sum, reward) => {
      if (!(reward.chance >= 0 && reward.chance <= 100)) {
        throw new Error(`Invalid chance for '${reward.name}' in '${chest.name}'`)
      }
      return sum + reward.chance
    }, 0)
    if (total > 100 + percentageTolerance) {
      throw new Error(`A roll group in '${chest.name}' exceeds 100%`)
    }

    // Treat a complete group as exactly 100% despite rounding in the sum.
    const rollRange = Math.abs(total - 100) < percentageTolerance ? total : 100
    let cumulativeChance = 0
    return group.map((reward) => {
      cumulativeChance += reward.chance
      return {
        reward,
        probability: reward.chance / rollRange,
        threshold: cumulativeChance / rollRange,
      }
    })
  })
}

export function getRewardProbabilities(chest: Chest): { reward: Reward; probability: number }[] {
  return prepareRolls(chest).flat()
}

export function createSeededRandom(seed: number): () => number {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError("Expected an unsigned 32-bit seed")
  }

  // PCG-XSH-RR with 64-bit state and a fixed stream. https://www.pcg-random.org/using-pcg-c-basic.html
  const increment = 109n
  const advance = (state: bigint) => BigInt.asUintN(64, state * 6364136223846793005n + increment)
  let state = advance(increment + BigInt(seed))

  return () => {
    const bits = Number(BigInt.asUintN(32, ((state >> 18n) ^ state) >> 27n))
    const rotation = Number(state >> 59n)
    state = advance(state)
    const output = (bits >>> rotation) | (bits << ((-rotation) & 31))
    return (output >>> 0) / 0x100000000
  }
}

export function createChestRoller(chest: Chest, random = Math.random): () => Reward[] {
  const groups = prepareRolls(chest)
  return () => {
    const dropped: Reward[] = []
    for (const group of groups) {
      if (group.length === 1 && group[0].probability === 1) {
        dropped.push(group[0].reward)
        continue
      }

      const roll = random()
      const result = group.find(({ threshold }) => roll < threshold)
      if (result) dropped.push(result.reward)
    }
    return dropped
  }
}
