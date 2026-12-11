export function setupChoiceDropdown(
  trigger: HTMLButtonElement,
  choices: readonly { value: string; label: string }[],
  initialValue: string,
) {
  const dropdown = trigger.parentElement
  const options = document.getElementById(trigger.getAttribute("aria-controls") ?? "")
  if (!dropdown || !options) throw new Error("Could not find the dropdown controls")

  const label = trigger.getAttribute("aria-label")
  const setOpen = (open: boolean) => {
    options.hidden = !open
    trigger.setAttribute("aria-expanded", String(open))
  }

  const setValue = (value: string) => {
    const choice = choices.find((item) => item.value === value)
    if (!choice) return
    trigger.value = value
    trigger.textContent = choice.label
    if (label) trigger.setAttribute("aria-label", `${label}: ${choice.label}`)
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.value === value))
    }
  }

  const buttons = choices.map(({ value, label }) => {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "choice-option"
    button.value = value
    button.textContent = label
    button.addEventListener("click", () => {
      const changed = trigger.value !== value
      setValue(value)
      setOpen(false)
      trigger.focus()
      if (changed) trigger.dispatchEvent(new Event("change", { bubbles: true }))
    })
    return button
  })

  options.replaceChildren(...buttons)
  setValue(initialValue)

  const open = () => {
    setOpen(true)
    buttons.find((button) => button.value === trigger.value)?.focus()
  }

  trigger.addEventListener("click", () => {
    if (options.hidden) open()
    else setOpen(false)
  })

  dropdown.addEventListener("keydown", (event) => {
    if (options.hidden) {
      if (!trigger.disabled && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault()
        open()
      }
      return
    }

    if (event.key === "Escape") {
      event.stopPropagation()
      setOpen(false)
      trigger.focus()
      return
    }

    const focused = buttons.findIndex((button) => button === document.activeElement)
    let next: number
    switch (event.key) {
      case "Home": next = 0; break
      case "End": next = buttons.length - 1; break
      case "ArrowUp": next = focused <= 0 ? buttons.length - 1 : focused - 1; break
      case "ArrowDown": next = (focused + 1) % buttons.length; break
      default: return
    }
    event.preventDefault()
    buttons[next]?.focus()
  })

  dropdown.addEventListener("focusout", (event) => {
    if (event.relatedTarget instanceof Node && !dropdown.contains(event.relatedTarget)) setOpen(false)
  })
  document.addEventListener("click", (event) => {
    if (!options.hidden && event.target instanceof Node && !dropdown.contains(event.target)) setOpen(false)
  })

  return {
    setValue,
    close() {
      setOpen(false)
    },
    setDisabled(disabled: boolean) {
      trigger.disabled = disabled
      if (disabled) setOpen(false)
    },
  }
}
