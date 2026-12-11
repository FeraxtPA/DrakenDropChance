import catalog from "./chest-catalog.json"

export type Reward = {
  name: string
  chance: number
  iconUrls?: string[]
}

export type Chest = {
  id: string
  name: string
  iconUrl?: string
  note?: string
  groups: Reward[][]
}

function iconUrl(file: string): string {
  return `${import.meta.env.BASE_URL}chest-icons/${file}`
}

export const chests: Chest[] = catalog.map(({ id, name, icon, note, groups }) => ({
  id,
  name,
  iconUrl: icon && iconUrl(icon),
  note,
  groups: groups.map((group) => group.map(({ name, chance, icons }) => ({
    name,
    chance,
    iconUrls: icons?.map(iconUrl),
  }))),
}))

export const defaultChest = chests[0]
