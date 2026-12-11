export function renderIcon(slot: HTMLElement, iconUrl?: string) {
  if (!iconUrl) {
    slot.replaceChildren()
    return
  }

  const icon = document.createElement("img")
  icon.src = iconUrl
  icon.alt = ""
  icon.width = 128
  icon.height = 128
  icon.loading = "lazy"
  slot.replaceChildren(icon)
}
