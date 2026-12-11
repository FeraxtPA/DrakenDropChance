import { setupChoiceDropdown } from "./choice-dropdown.ts"

const shapes = ["default", "arrow"] as const
const colors = ["original", "black", "blue", "bronze", "green", "red", "silver"] as const
type CursorName = typeof shapes[number]
type CursorColor = typeof colors[number]
const storageKey = "draken-drop-chance.cursor"
const cursorImages = import.meta.glob<string>("./assets/cursors/{default,arrow}_*.png", {
  eager: true,
  import: "default",
  query: "?no-inline",
})

function getColor(value?: string): CursorColor {
  return colors.find((color) => color === value) ?? "original"
}

function savedCursor(): [CursorName, CursorColor, boolean] {
  try {
    const [shape, color, enabled] = (localStorage.getItem(storageKey) ?? "").split(":")
    return [shape === "arrow" ? "arrow" : "default", getColor(color), enabled !== "off"]
  } catch {
    return ["default", "original", true]
  }
}

export function setupCursorSettings() {
  const settings = document.querySelector<HTMLDetailsElement>("#cursor-settings")
  const toggle = settings?.querySelector("summary")
  const enabledOption = document.querySelector<HTMLInputElement>("#cursor-enabled")
  const defaultOption = document.querySelector<HTMLInputElement>("#cursor-default")
  const arrowOption = document.querySelector<HTMLInputElement>("#cursor-arrow")
  const colorButton = document.querySelector<HTMLButtonElement>("#cursor-color")
  if (!settings || !toggle || !enabledOption || !defaultOption || !arrowOption || !colorButton) {
    throw new Error("Could not find the cursor settings controls")
  }

  const colorChoices = colors.map((color) => ({
    value: color,
    label: color[0].toUpperCase() + color.slice(1),
  }))
  const colorDropdown = setupChoiceDropdown(colorButton, colorChoices, "original")

  const applyCursor = (cursor: CursorName, color: CursorColor, enabled: boolean) => {
    const root = document.documentElement
    root.dataset.cursor = cursor
    root.dataset.gameCursor = enabled ? "on" : "off"
    enabledOption.checked = enabled
    defaultOption.checked = cursor === "default"
    arrowOption.checked = cursor === "arrow"
    colorDropdown.setValue(color)
    defaultOption.disabled = !enabled
    arrowOption.disabled = !enabled
    colorDropdown.setDisabled(!enabled)
    for (const shape of shapes) {
      const property = `--${shape}-cursor-image`
      const image = cursorImages[`./assets/cursors/${shape}_${color}.png`]
      if (image) {
        root.style.setProperty(property, `url("${image}")`)
      } else {
        root.style.removeProperty(property)
      }
    }
  }

  applyCursor(...savedCursor())
  settings.addEventListener("change", () => {
    const cursor = arrowOption.checked ? "arrow" : "default"
    const color = getColor(colorButton.value)
    const enabled = enabledOption.checked
    applyCursor(cursor, color, enabled)
    try {
      localStorage.setItem(storageKey, `${cursor}:${color}:${enabled ? "on" : "off"}`)
    } catch {
      // The selected cursor still works for the current page.
    }
  })

  document.addEventListener("click", (event) => {
    if (settings.open && event.target instanceof Node && !settings.contains(event.target)) {
      settings.open = false
    }
  })
  settings.addEventListener("toggle", () => {
    if (!settings.open) colorDropdown.close()
  })
  settings.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && settings.open) {
      settings.open = false
      toggle.focus()
    }
  })
}
