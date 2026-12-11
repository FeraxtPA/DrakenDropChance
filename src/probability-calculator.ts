import { binomialLogProbability, minimumOpeningsForDrop } from "./binomial.ts"
import type { Chest } from "./loot-tables.ts"
import { renderIcon } from "./render-icon.ts"
import { getRewardProbabilities } from "./simulator.ts"

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 4 })
const logNearCertain = Math.log(0.999999)
const logTinyChance = Math.log(1e-302)
const chartIntervals = 16

function formatProbability(logChance: number): string {
  if (logChance === -Infinity) return "0%"
  if (logChance === 0) return "100%"
  if (logChance > logNearCertain) return "> 99.9999%"
  if (logChance < logTinyChance) return "< 1e-300%"

  const percent = 100 * Math.exp(logChance)
  const formatted = percent < 0.0001 ? percent.toExponential(2) : numberFormat.format(percent)
  return `${formatted}%`
}

function formatChanceOfAnyDrop(logNoDrops: number): string {
  if (logNoDrops === -Infinity) return "100%"
  if (logNoDrops < Math.log(1e-6)) return "> 99.9999%"
  return formatProbability(Math.log(-Math.expm1(logNoDrops)))
}

function distributionRange(openings: number, chance: number) {
  if (openings <= chartIntervals) return { first: 0, last: openings, step: 1 }

  const mean = openings * chance
  const center = Math.round(mean)
  const radius = Math.max(4, Math.ceil(4 * Math.sqrt(mean * (1 - chance))))
  const min = Math.max(0, center - radius)
  const max = Math.min(openings, center + radius)
  const step = Math.max(1, Math.ceil((max - min) / chartIntervals))
  const first = center - Math.floor((center - min) / step) * step
  const last = center + Math.floor((max - center) / step) * step
  return { first, last, step }
}

function renderDistribution(rows: HTMLElement, range: HTMLElement, openings: number, chance: number, selected: number) {
  const { first, last, step } = distributionRange(openings, chance)
  const points: { drops: number; logChance: number }[] = []
  for (let drops = first; drops <= last; drops += step) {
    points.push({ drops, logChance: binomialLogProbability(openings, drops, chance) })
  }
  const peak = Math.max(...points.map(({ logChance }) => logChance))

  range.textContent = first === 0 && last === openings && step === 1
    ? "All possible counts"
    : `Shown from ${numberFormat.format(first)} to ${numberFormat.format(last)} drops`
      + (step > 1 ? `, in steps of ${numberFormat.format(step)}` : "")

  rows.replaceChildren(...points.map(({ drops, logChance }) => {
    const row = document.createElement("tr")
    if (drops === selected) row.className = "distribution-selected"

    const count = document.createElement("th")
    count.scope = "row"
    count.textContent = numberFormat.format(drops)

    const probability = document.createElement("td")
    const value = document.createElement("div")
    value.className = "distribution-value"

    const bar = document.createElement("span")
    bar.className = "distribution-bar"
    bar.setAttribute("aria-hidden", "true")
    const scale = logChance === -Infinity ? 0 : Math.exp(logChance - peak)
    bar.style.setProperty("--bar-width", `${100 * scale}%`)

    const percent = document.createElement("span")
    percent.textContent = formatProbability(logChance)

    value.append(bar, percent)
    probability.append(value)
    row.append(count, probability)
    return row
  }))
}

export function setupProbabilityCalculator(initialChest: Chest) {
  const rewardToggle = document.querySelector<HTMLButtonElement>("#probability-reward")
  const rewardGrid = document.getElementById("probability-reward-grid")
  const rewardIcon = document.getElementById("probability-reward-icon")
  const rewardName = document.getElementById("probability-reward-name")
  const modes = document.getElementById("probability-modes")
  const requiredMode = document.querySelector<HTMLInputElement>("#probability-mode-openings")
  const countFields = document.querySelectorAll<HTMLElement>("[data-probability-count]")
  const targetField = document.getElementById("probability-target-field")
  const targetInput = document.querySelector<HTMLInputElement>("#probability-target")
  const openingsInput = document.querySelector<HTMLInputElement>("#probability-openings")
  const dropsInput = document.querySelector<HTMLInputElement>("#probability-drops")
  const errors = document.getElementById("probability-error")
  const results = document.getElementById("probability-results")
  const exact = document.getElementById("probability-exact")
  const exactLabel = document.getElementById("probability-exact-label")
  const atLeastOne = document.getElementById("probability-at-least-one")
  const perOpening = document.getElementById("probability-per-opening")
  const expected = document.getElementById("probability-expected")
  const range = document.getElementById("distribution-range")
  const rows = document.getElementById("distribution-points")
  const requiredResults = document.getElementById("probability-required-results")
  const requiredOpenings = document.getElementById("probability-required")
  const achievedChance = document.getElementById("probability-achieved")
  const requiredPerOpening = document.getElementById("probability-required-per-opening")
  const requiredNote = document.getElementById("probability-required-note")

  if (!rewardToggle || !rewardGrid || !rewardIcon || !rewardName || !modes || !requiredMode || !targetField || !targetInput
      || !openingsInput || !dropsInput || !errors || !results || !exact
      || !exactLabel || !atLeastOne || !perOpening || !expected || !range || !rows
      || !requiredResults || !requiredOpenings || !achievedChance || !requiredPerOpening || !requiredNote) {
    throw new Error("Could not find the probability calculator controls")
  }

  let rewardProbabilities: ReturnType<typeof getRewardProbabilities>
  let rewardCards: HTMLButtonElement[] = []
  let selectedIndex = -1

  const renderRequiredOpenings = (chance: number | undefined) => {
    const target = targetInput.valueAsNumber
    const valid = chance !== undefined && target >= 0 && target <= 100
    errors.hidden = chance === undefined || valid
    requiredResults.hidden = !valid
    if (!valid) {
      errors.textContent = "Enter a target chance from 0% to 100%."
      return
    }

    const openings = minimumOpeningsForDrop(chance, target)
    requiredPerOpening.textContent = formatProbability(Math.log(chance))
    requiredNote.hidden = true
    if (openings === null || openings === Infinity) {
      requiredOpenings.textContent = openings === null ? "Out of range" : "Unreachable"
      achievedChance.textContent = "—"
      requiredNote.hidden = false
      if (openings === null) {
        requiredNote.textContent = `This target needs more than ${numberFormat.format(Number.MAX_SAFE_INTEGER)} openings.`
      } else {
        requiredNote.textContent = chance === 0
          ? "This reward has a 0% chance per opening."
          : "A 100% target requires a guaranteed drop."
      }
      return
    }

    requiredOpenings.textContent = numberFormat.format(openings)
    achievedChance.textContent = formatChanceOfAnyDrop(binomialLogProbability(openings, 0, chance))
  }

  const update = () => {
    const selected = rewardProbabilities[selectedIndex]
    if (requiredMode.checked) {
      results.hidden = true
      renderRequiredOpenings(selected?.probability)
      return
    }

    requiredResults.hidden = true
    const openings = openingsInput.valueAsNumber
    const drops = dropsInput.valueAsNumber
    const valid = selected && Number.isSafeInteger(openings) && openings >= 0
      && Number.isSafeInteger(drops) && drops >= 0
    errors.hidden = !selected || Boolean(valid)
    results.hidden = !valid
    if (!valid) {
      errors.textContent = `Enter whole numbers from 0 to ${numberFormat.format(Number.MAX_SAFE_INTEGER)}.`
      return
    }

    const chance = selected.probability
    exactLabel.textContent = `Exactly ${numberFormat.format(drops)} ${drops === 1 ? "drop" : "drops"}`
    exact.textContent = formatProbability(binomialLogProbability(openings, drops, chance))
    atLeastOne.textContent = formatChanceOfAnyDrop(binomialLogProbability(openings, 0, chance))
    perOpening.textContent = formatProbability(Math.log(chance))
    expected.textContent = numberFormat.format(openings * chance)
    renderDistribution(rows, range, openings, chance, drops)
  }

  const renderModeFields = () => {
    for (const field of countFields) field.hidden = requiredMode.checked
    targetField.hidden = !requiredMode.checked
  }

  const selectReward = (index: number) => {
    rewardCards[selectedIndex]?.setAttribute("aria-pressed", "false")
    selectedIndex = index
    rewardCards[selectedIndex]?.setAttribute("aria-pressed", "true")
    const reward = rewardProbabilities[selectedIndex]?.reward
    rewardName.textContent = reward?.name ?? "No rewards"
    renderIcon(rewardIcon, reward?.iconUrls?.[0])
    update()
  }

  const setRewardGridOpen = (open: boolean) => {
    rewardGrid.hidden = !open
    rewardToggle.setAttribute("aria-expanded", String(open))
  }

  const setChest = (nextChest: Chest) => {
    setRewardGridOpen(false)
    rewardProbabilities = getRewardProbabilities(nextChest)
    selectedIndex = -1
    rewardCards = rewardProbabilities.map(({ reward }, index) => {
      const card = document.createElement("button")
      card.type = "button"
      card.className = "catalog-card"
      card.setAttribute("aria-pressed", "false")
      const icon = document.createElement("span")
      icon.className = "catalog-card-icon"
      renderIcon(icon, reward.iconUrls?.[0])
      const label = document.createElement("span")
      label.textContent = reward.name
      card.append(icon, label)
      card.addEventListener("click", () => {
        selectReward(index)
        setRewardGridOpen(false)
        rewardToggle.focus()
      })
      return card
    })
    rewardGrid.replaceChildren(...rewardCards.map((card) => {
      const tile = document.createElement("li")
      tile.append(card)
      return tile
    }))
    rewardToggle.disabled = rewardCards.length === 0
    selectReward(rewardCards.length > 0 ? 0 : -1)
  }

  renderModeFields()
  setChest(initialChest)
  rewardToggle.addEventListener("click", () => {
    const open = Boolean(rewardGrid.hidden)
    setRewardGridOpen(open)
    if (open) rewardCards[selectedIndex]?.focus()
  })
  for (const control of [rewardToggle, rewardGrid]) {
    control.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !rewardGrid.hidden) {
        setRewardGridOpen(false)
        rewardToggle.focus()
      }
    })
  }
  document.addEventListener("click", (event) => {
    const target = event.target
    if (!rewardGrid.hidden && target instanceof Node && !rewardToggle.contains(target) && !rewardGrid.contains(target)) {
      setRewardGridOpen(false)
    }
  })
  openingsInput.addEventListener("input", update)
  dropsInput.addEventListener("input", update)
  targetInput.addEventListener("input", update)
  modes.addEventListener("change", () => {
    renderModeFields()
    update()
  })
  return setChest
}
