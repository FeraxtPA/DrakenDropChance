import "./style.css"
import { setupChestCatalog } from "./chest-catalog.ts"
import { setupChoiceDropdown } from "./choice-dropdown.ts"
import { setupCursorSettings } from "./cursor-settings.ts"
import { chests, defaultChest, type Reward } from "./loot-tables.ts"
import { setupProbabilityCalculator } from "./probability-calculator.ts"
import { renderIcon } from "./render-icon.ts"
import { createChestRoller, createSeededRandom, getRewardProbabilities } from "./simulator.ts"

setupCursorSettings()

const openChestButton = document.querySelector<HTMLButtonElement>("#open-chest")
const openingForm = document.getElementById("opening-form")
const openingQuantity = document.querySelector<HTMLButtonElement>("#opening-quantity")
const customQuantity = document.getElementById("custom-quantity")
const customOpeningControl = document.querySelector<HTMLFieldSetElement>("#custom-opening-control")
const customOpeningCount = document.querySelector<HTMLInputElement>("#custom-opening-count")
const seedForm = document.getElementById("seed-form")
const seedControls = document.querySelector<HTMLFieldSetElement>("#seed-controls")
const seedInput = document.querySelector<HTMLInputElement>("#simulation-seed")
const newSeedButton = document.getElementById("new-seed")
const chestName = document.getElementById("chest-name")
const chestDetail = document.getElementById("chest-detail")
const chestIcon = document.getElementById("chest-icon")
const openedCount = document.getElementById("opened-count")
const resetOpeningsButton = document.querySelector<HTMLButtonElement>("#reset-openings")
const latestRewards = document.getElementById("latest-rewards")
const latestPlaceholder = document.getElementById("latest-rewards-placeholder")
const latestMessage = document.getElementById("latest-rewards-message")
const sortRewardsButton = document.getElementById("sort-rewards")
const summaryEmpty = document.getElementById("summary-empty")
const rewardList = document.getElementById("reward-list")

if (!openChestButton || !openingForm || !openingQuantity || !customQuantity || !customOpeningControl || !customOpeningCount
    || !seedForm || !seedControls || !seedInput || !newSeedButton || !resetOpeningsButton
    || !chestName || !chestDetail || !chestIcon || !openedCount
    || !latestRewards || !latestPlaceholder || !latestMessage
    || !sortRewardsButton || !summaryEmpty || !rewardList) {
  throw new Error("Could not find the chest or reward controls")
}

let selectedChest = defaultChest
let rewardProbabilities = getRewardProbabilities(selectedChest)

let openedCounter = 0
let mostFirst = true
let activeBatch: AbortController | null = null
const rollsPerChunk = 10_000
const rewardCounts = new Map<Reward, number>()
const dropCountFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 4 })
const generateSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
let seed = generateSeed()
let random = createSeededRandom(seed)
seedInput.value = String(seed)

const renderChest = () => {
  chestName.textContent = selectedChest.name
  chestDetail.textContent = selectedChest.note ?? (selectedChest.groups.length === 1
    ? "One reward roll per opening"
    : "Multiple reward rolls per opening")
  renderIcon(chestIcon, selectedChest.iconUrl)
}
renderChest()

function createRewardRow(reward: Reward) {
  const row = document.createElement("li")
  row.className = "reward-list-row"

  const icons = document.createElement("span")
  icons.className = "reward-list-icons"
  if ((reward.iconUrls?.length ?? 0) > 1) icons.classList.add("reward-list-icons-variants")
  for (const url of reward.iconUrls ?? [undefined]) {
    const icon = document.createElement("span")
    icon.className = "reward-list-icon"
    renderIcon(icon, url)
    icons.append(icon)
  }

  const name = document.createElement("span")
  name.className = "reward-list-name"
  name.textContent = reward.name

  row.append(icons, name)
  return row
}

const renderRewardList = () => {
  const hasOpenings = openedCounter > 0
  summaryEmpty.hidden = hasOpenings
  rewardList.hidden = !hasOpenings
  if (!hasOpenings) {
    rewardList.replaceChildren()
    return
  }

  const sortedRewards = rewardProbabilities.map(({ reward, probability }) => ({
    reward,
    count: rewardCounts.get(reward) ?? 0,
    expected: openedCounter * probability,
  })).sort((a, b) => {
    const countOrder = mostFirst ? b.count - a.count : a.count - b.count
    return countOrder || a.reward.name.localeCompare(b.reward.name, "en")
  })

  const rows = sortedRewards.map(({ reward, count, expected }) => {
    const row = createRewardRow(reward)
    const stats = document.createElement("dl")
    stats.className = "reward-list-stats"
    const expectedText = expected > 0 && expected < 0.0001 ? "<0.0001" : dropCountFormat.format(expected)
    for (const [label, value] of [["Dropped", dropCountFormat.format(count)], ["Expected", expectedText]]) {
      const metric = document.createElement("div")
      const term = document.createElement("dt")
      term.textContent = label
      const number = document.createElement("dd")
      number.textContent = `${value}×`
      metric.append(term, number)
      stats.append(metric)
    }

    row.append(stats)
    return row
  })

  rewardList.replaceChildren(...rows)
}

const renderOpeningResults = (rewards: Reward[]) => {
  openedCount.textContent = String(openedCounter)
  latestMessage.textContent = openedCounter === 0 ? "No reward yet" : "No rewards in this opening"
  latestPlaceholder.hidden = rewards.length > 0
  latestRewards.replaceChildren(...rewards.map(createRewardRow))
  latestRewards.hidden = rewards.length === 0
  resetOpeningsButton.disabled = activeBatch !== null || openedCounter === 0
  renderRewardList()
}

const resetSimulation = () => {
  random = createSeededRandom(seed)
  seedInput.value = String(seed)
  openedCounter = 0
  rewardCounts.clear()
  renderOpeningResults([])
  openChestButton.setCustomValidity("")
  customOpeningCount.setCustomValidity("")
}

resetOpeningsButton.addEventListener("click", () => {
  if (activeBatch || openedCounter === 0) return
  resetSimulation()
  openChestButton.focus({ preventScroll: true })
})

seedForm.addEventListener("submit", (event) => {
  event.preventDefault()
  if (activeBatch || !seedInput.reportValidity()) return
  seed = seedInput.valueAsNumber
  resetSimulation()
})

newSeedButton.addEventListener("click", () => {
  if (activeBatch) return
  const nextSeed = generateSeed()
  seed = nextSeed === seed ? (nextSeed + 1) >>> 0 : nextSeed
  resetSimulation()
})

const quantityDropdown = setupChoiceDropdown(openingQuantity, [
  { value: "1", label: "×1" },
  { value: "5", label: "×5" },
  { value: "10", label: "×10" },
  { value: "custom", label: "Custom" },
], "1")

openingQuantity.addEventListener("change", () => {
  const usesCustomCount = openingQuantity.value === "custom"
  customQuantity.hidden = !usesCustomCount
  customOpeningControl.disabled = !usesCustomCount
  openChestButton.setCustomValidity("")
  customOpeningCount.setCustomValidity("")
})

customOpeningCount.addEventListener("input", () => customOpeningCount.setCustomValidity(""))

for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-number-step]")) {
  const field = document.getElementById(button.getAttribute("aria-controls") ?? "")
  if (!(field instanceof HTMLInputElement)) continue

  button.addEventListener("click", () => {
    const previousValue = field.value
    if (button.dataset.numberStep === "up") {
      field.stepUp()
    } else {
      field.stepDown()
    }
    if (field.value !== previousValue) {
      field.dispatchEvent(new Event("input", { bubbles: true }))
    }
  })
}

openingForm.addEventListener("submit", async (event) => {
  event.preventDefault()

  if (activeBatch) {
    activeBatch.abort()
    return
  }

  const usesCustomCount = openingQuantity.value === "custom"
  const count = usesCustomCount ? customOpeningCount.valueAsNumber : Number(openingQuantity.value)
  const maxCount = Number.MAX_SAFE_INTEGER - openedCounter
  if (!Number.isSafeInteger(count) || count < 1 || count > maxCount) {
    const field = usesCustomCount ? customOpeningCount : openChestButton
    field.setCustomValidity(`Enter a whole number from 1 to ${maxCount}.`)
    field.reportValidity()
    return
  }

  const rollChest = createChestRoller(selectedChest, random)
  const batch = new AbortController()
  const isLongBatch = count > rollsPerChunk
  if (isLongBatch) {
    activeBatch = batch
    openChestButton.textContent = "Stop opening"
    openChestButton.focus()
    quantityDropdown.setDisabled(true)
    customOpeningControl.disabled = true
    seedControls.disabled = true
    resetOpeningsButton.disabled = true
    chestCatalog.setSelectionDisabled(true)
  }

  let latestDrops: Reward[] | undefined
  try {
    for (let opened = 1; opened <= count && !batch.signal.aborted; opened++) {
      latestDrops = rollChest()
      openedCounter++
      for (const reward of latestDrops) {
        rewardCounts.set(reward, (rewardCounts.get(reward) ?? 0) + 1)
      }

      if (opened % rollsPerChunk === 0 && opened < count) {
        renderOpeningResults(latestDrops)
        latestDrops = undefined
        // Let the browser update the page and handle the Stop button between chunks.
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
      }
    }
  } finally {
    if (isLongBatch) {
      activeBatch = null
      openChestButton.textContent = "Open bag"
      quantityDropdown.setDisabled(false)
      chestCatalog.setSelectionDisabled(false)
      customOpeningControl.disabled = !usesCustomCount
      seedControls.disabled = false
      resetOpeningsButton.disabled = openedCounter === 0
    }
    if (latestDrops) renderOpeningResults(latestDrops)
  }
})

sortRewardsButton.addEventListener("click", () => {
  mostFirst = !mostFirst
  sortRewardsButton.textContent = mostFirst ? "Most to least" : "Least to most"
  renderRewardList()
})

const setCalculatorChest = setupProbabilityCalculator(selectedChest)

const chestCatalog = setupChestCatalog(chests, selectedChest, (chosenChest) => {
  if (activeBatch) return false
  setCalculatorChest(chosenChest)
  selectedChest = chosenChest
  rewardProbabilities = getRewardProbabilities(chosenChest)
  renderChest()

  resetSimulation()
  return true
})
