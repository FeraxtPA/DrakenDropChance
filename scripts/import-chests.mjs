import { createHash } from "node:crypto"
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const sourcePath = process.argv[2]
if (!sourcePath) throw new Error("Usage: node scripts/import-chests.mjs <export directory>")

const projectPath = fileURLToPath(new URL("../", import.meta.url))
const exportPath = resolve(sourcePath)
const iconPath = join(projectPath, "public", "chest-icons")
const catalogPath = join(projectPath, "src", "chest-catalog.json")
const icons = new Map()
const iconNamesByHash = new Map()
const knownIds = {
  item_lootbox_lucky_bag_2024: "2024-lucky-bag",
  winter_lucky_bag: "winter-lucky-bag",
  ancestor_treasure_map: "ancestors-treasure-map",
  riftforce_chest: "rift-force-chest",
}
const explicitGroups = {
  ancestors_molten_chest: [4, 4],
  nefaraya_blessing_chest: [4, 4],
}
const independentChests = new Set([
  "ancestor_treasure_map",
  "fool_eulen_package_box",
  "full_moon_surprise_chest",
  "riftforce_chest",
  "summer_nightdream_chest",
])
const percent = "([0-9]+(?:[.,][0-9]+)?)"

function parseRewardLine(line) {
  let name = line.replace(/^[\u2022\u2027\ua537\u00b7*-]\s*/, "").trim()
  const leading = name.match(new RegExp("^" + percent + "\\s*%\\s+(?:(?:receive|get)\\s+)?", "i"))
  const trailing = name.match(new RegExp("\\(\\s*" + percent + "\\s*%\\s*(?:chance)?\\s*\\)$", "i"))
  const match = leading ?? trailing
  const chance = match ? Number(match[1].replace(",", ".")) : undefined
  if (match) name = name.replace(match[0], "").trim()
  if (!name || name.includes("%") || (chance !== undefined && !(chance >= 0 && chance <= 100))) {
    throw new Error("Unrecognized reward: " + line)
  }
  name = name.replace(/^(.*?)\*(\d+)$/, "$2x $1")
    .replace(/^chance\s+to\s+(?:get|receive)\s+/i, "")
    .replace(/^(?:an?\s+)?randomly\s+/i, "")
    .replace(/\bTinyTroublemaker\b/g, "Tiny Troublemaker")
    .replace(/Motey Glass Plate/g, "Motley Glass Plate")
    .replace(/Anderment/g, "Andermant")
    .replace(/Ⅲ/g, "III")
    .replace(/^(\d+)\s+to\s+(\d+)\s+(?=\p{L})/iu, "$1–$2× ")
    .replace(/(\d)\s*[x×]\s*(?=\/)/gi, "$1")
    .replace(/(\d)\s*[x×]\s*(?=\p{L})/giu, "$1× ")
    .replace(/^(\d+)\s+(?!(?:days?|months?|years?|hours?|minutes?)\b)(?=\p{L})/iu, "$1× ")
    .replace(/(\S)\(/g, "$1 (")
    .replace(/\(pet\)/gi, "(Pet)")
    .replace(/^((?:[\d., /–]+×\s+)?)(\p{Ll})/u, (_, quantity, letter) => quantity + letter.toUpperCase())
  return { name, chance }
}

function addIcon(file, bytes) {
  const hash = createHash("sha256").update(bytes).digest("hex")
  const existingName = iconNamesByHash.get(hash)
  if (existingName) return existingName

  const stem = file.replace(/^\d+_/, "").replace(/\.png$/i, "")
    .replace(/_s(?=_|$)/gi, "s")
    .normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
  if (!stem) throw new Error("Could not derive an icon name from " + file)

  let name = stem + ".png"
  for (let suffix = 2; icons.has(name); suffix++) name = stem + "-" + suffix + ".png"
  icons.set(name, bytes)
  iconNamesByHash.set(hash, name)
  return name
}

function buildGroups(clientId, entries) {
  const choices = new Map()
  const groups = []
  let note
  const explicitSizes = explicitGroups[clientId] ?? []
  let offset = 0
  for (const size of explicitSizes) {
    const group = entries.slice(offset, offset + size)
    if (group.length !== size || group.reduce((sum, reward) => sum + reward.chance, 0) !== 100) {
      throw new Error("Expected a complete choice group in " + clientId)
    }
    offset += size
    groups.push(group)
  }

  const listedChances = entries.filter((entry) => entry.chance !== undefined)
  const sum = listedChances.reduce((total, entry) => total + entry.chance, 0)
  const hasAlternatives = entries.some((entry) => entry.alternative)
  const independent = explicitSizes.length > 0 || independentChests.has(clientId) || sum > 100.000001
  const commonChoice = !independent && !hasAlternatives

  if (clientId === "ancestor_treasure_map" || (sum > 100.000001 && !independentChests.has(clientId)
      && !explicitSizes.length && !hasAlternatives)) {
    note = "Tooltip grouping is unclear. This simulation rolls each listed chance separately."
  } else if (commonChoice && listedChances.length > 1 && sum < 99.999999) {
    note = "Tooltip grouping is unclear. This simulation allows one listed bonus or no bonus."
  }

  for (const entry of entries.slice(offset)) {
    const key = entry.alternative ?? (commonChoice && entry.chance !== undefined ? "listed" : null)
    if (key === null) {
      groups.push([entry])
    } else {
      if (!choices.has(key)) {
        const group = []
        choices.set(key, group)
        groups.push(group)
      }
      choices.get(key).push(entry)
    }
  }

  return {
    note,
    groups: groups.map((group) => {
      const rewards = group.map(({ name, chance, icons }) => ({ name, chance: chance ?? 100, icons }))
      const total = rewards.reduce((sum, reward) => sum + reward.chance, 0)
      if (total > 100.000001) throw new Error("Choice group exceeds 100% in " + clientId)
      return rewards
    }),
  }
}

async function readChest(folder) {
  const folderPath = join(exportPath, folder)
  const files = await readdir(folderPath)
  const iconFiles = new Map()
  for (const file of files.filter((name) => name.endsWith(".png")).sort()) {
    iconFiles.set(file, addIcon(file, await readFile(join(folderPath, file))))
  }
  const lines = (await readFile(join(folderPath, "obsah.txt"), "utf8"))
    .split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const header = lines.shift()?.match(/^(.+?)\s+\(id ([^)]+)\)$/)
  if (!header) throw new Error("Missing container header in " + folder)
  const [, name, clientId] = header
  const icon = iconFiles.get(lines.shift()?.split(/\s+<-\s+/)[0])
  const alternativeCounts = new Map()
  const entries = lines.map((line) => {
    const [label, files] = line.split(/\s+->\s+/)
    if (!files) throw new Error("Malformed reward in " + folder + ": " + line)

    const alternatives = label.split(/\s+OR\s+/)
    const alternative = alternatives.length > 1 ? label : undefined
    const index = alternative ? (alternativeCounts.get(alternative) ?? 0) : 0
    if (!alternatives[index]) throw new Error("Extra alternative icon row in " + folder + ": " + label)
    if (alternative) alternativeCounts.set(alternative, index + 1)

    const reward = parseRewardLine(alternatives[index])
    const urls = [...new Set(files.split(/,\s*/).flatMap((file) => {
      if (file.startsWith("bez ikonky") || file.includes("[CHYBÍ TEXTURA]")) return []
      const icon = iconFiles.get(file)
      if (!icon) throw new Error("Missing icon " + file + " in " + folder)
      return [icon]
    }))]
    return { ...reward, icons: urls.length ? urls : undefined, alternative }
  })

  if (entries.length === 0) throw new Error("Empty container: " + folder)
  for (const [label, count] of alternativeCounts) {
    if (count !== label.split(/\s+OR\s+/).length) {
      throw new Error("Incomplete choice in " + folder + ": " + label)
    }
  }
  const id = knownIds[clientId] ?? clientId.replaceAll("_", "-")
  return { id, name, icon, ...buildGroups(clientId, entries) }
}

const folders = (await readdir(exportPath, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory() && /^\d+_/.test(entry.name))
  .map((entry) => entry.name).sort()
if (folders.length === 0) throw new Error("No container folders in " + exportPath)
const catalog = []
for (const folder of folders) catalog.push(await readChest(folder))
if (new Set(catalog.map(({ id }) => id)).size !== catalog.length) {
  throw new Error("Duplicate container ID in export")
}

await mkdir(iconPath, { recursive: true })
for (const [name, bytes] of icons) await writeFile(join(iconPath, name), bytes)
await writeFile(catalogPath, JSON.stringify(catalog, null, 2) + "\n")
console.log("Imported " + catalog.length + " containers and " + icons.size + " unique icons.")
