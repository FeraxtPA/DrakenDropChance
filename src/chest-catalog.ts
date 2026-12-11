import type { Chest } from "./loot-tables.ts"
import { renderIcon } from "./render-icon.ts"
import { getRewardProbabilities } from "./simulator.ts"

const pageSize = 15
const hoverDelay = 300
const percentFormat = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 4 })

function searchKey(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "")
}

export function setupChestCatalog(chests: Chest[], initialChest: Chest, chooseChest: (chest: Chest) => boolean) {
  const search = document.querySelector<HTMLInputElement>("#chest-search")
  const grid = document.getElementById("chest-grid")
  const empty = document.getElementById("chest-search-empty")
  const previous = document.querySelector<HTMLButtonElement>("#chest-page-previous")
  const next = document.querySelector<HTMLButtonElement>("#chest-page-next")
  const pageStatus = document.getElementById("chest-page-status")
  const previewName = document.getElementById("chest-preview-name")
  const previewLoot = document.getElementById("chest-preview-loot")
  const previewNote = document.getElementById("chest-preview-note")

  if (!search || !grid || !empty || !previous || !next || !pageStatus || !previewName || !previewLoot || !previewNote) {
    throw new Error("Could not find the chest catalog controls")
  }

  let selected = initialChest
  let previewed: Chest | undefined
  let selectedScrollTop = 0
  let hoverTimer: ReturnType<typeof setTimeout> | undefined
  let selectionDisabled = false
  let page = 0
  const cards = new Map<string, HTMLButtonElement>()

  const updateCards = () => {
    for (const [id, button] of cards) {
      button.setAttribute("aria-pressed", String(id === selected.id))
      button.classList.toggle("is-previewed", id === previewed?.id)
      button.disabled = selectionDisabled
    }
  }

  const showPreview = (chest: Chest) => {
    if (chest === previewed) return
    if (previewed === selected) selectedScrollTop = previewLoot.scrollTop
    previewed = chest
    previewName.textContent = chest.name
    previewNote.textContent = chest.note ?? ""
    previewNote.hidden = !chest.note

    const rewards = getRewardProbabilities(chest).map(({ reward, probability }) => {
      const row = document.createElement("li")
      const icon = document.createElement("span")
      icon.className = "catalog-reward-icon"
      icon.setAttribute("aria-hidden", "true")
      renderIcon(icon, reward.iconUrls?.[0])
      const name = document.createElement("span")
      name.textContent = reward.name
      const chance = document.createElement("span")
      chance.className = "catalog-drop-chance"
      chance.textContent = percentFormat.format(probability)
      row.append(icon, name, chance)
      return row
    })
    previewLoot.replaceChildren(...rewards)
    previewLoot.scrollTop = chest === selected ? selectedScrollTop : 0
    updateCards()
  }

  const cancelHover = () => clearTimeout(hoverTimer)

  const restoreSelected = () => {
    cancelHover()
    showPreview(selected)
  }

  const makeCard = (chest: Chest) => {
    const tile = document.createElement("li")
    const button = document.createElement("button")
    button.type = "button"
    button.className = "catalog-card"
    const icon = document.createElement("span")
    icon.className = "catalog-card-icon"
    renderIcon(icon, chest.iconUrl)
    const label = document.createElement("span")
    label.textContent = chest.name
    button.append(icon, label)
    tile.append(button)
    cards.set(chest.id, button)

    tile.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return
      cancelHover()
      hoverTimer = setTimeout(() => showPreview(chest), hoverDelay)
    })
    tile.addEventListener("pointerleave", cancelHover)
    button.addEventListener("focus", () => {
      cancelHover()
      showPreview(chest)
    })
    button.addEventListener("click", () => {
      if (selectionDisabled) return
      cancelHover()
      if (chest !== selected && chooseChest(chest)) {
        selected = chest
        selectedScrollTop = 0
      }
      showPreview(chest)
      updateCards()
    })
    return tile
  }

  const renderPage = () => {
    const query = searchKey(search.value)
    const matches = chests.filter((chest) => searchKey(chest.name).includes(query))
    const lastPage = Math.max(0, Math.ceil(matches.length / pageSize) - 1)
    page = Math.max(0, Math.min(page, lastPage))
    const start = page * pageSize
    const visible = matches.slice(start, start + pageSize)

    cards.clear()
    grid.replaceChildren(...visible.map(makeCard))
    empty.hidden = visible.length > 0
    previous.disabled = page === 0
    next.disabled = page === lastPage
    pageStatus.textContent = visible.length
      ? `${start + 1}–${start + visible.length} of ${matches.length}`
      : "0 chests"

    restoreSelected()
    updateCards()
  }

  grid.addEventListener("pointerleave", restoreSelected)
  grid.addEventListener("focusout", (event) => {
    if (!(event.relatedTarget instanceof Node) || !grid.contains(event.relatedTarget)) restoreSelected()
  })
  search.addEventListener("input", () => {
    page = 0
    renderPage()
  })
  previous.addEventListener("click", () => {
    page--
    renderPage()
    if (previous.disabled) next.focus()
  })
  next.addEventListener("click", () => {
    page++
    renderPage()
    if (next.disabled) previous.focus()
  })
  renderPage()

  return {
    setSelectionDisabled(disabled: boolean) {
      selectionDisabled = disabled
      updateCards()
    },
  }
}
