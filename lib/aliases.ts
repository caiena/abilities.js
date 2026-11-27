import { wrapArray } from "./utils.ts"

// alias -> the actions it stands for (which can be aliases themselves)
export type Aliases = Record<string, string[]>

// global aliases (`Ability.addAlias`), copied by each ability when it is created
export const ALIASES: Aliases = {
  crud: ["create", "read", "update", "delete"],
}

// Actions plus everything they alias to, each action once (so it also terminates on cycles).
export function expandAliases(aliases: Aliases, rawActions: string | string[]): string[] {
  const actions = new Set<string>(wrapArray(rawActions))

  // a Set iterator also visits the items added while iterating
  for (const action of actions) {
    if (Object.hasOwn(aliases, action)) {
      for (const aliased of aliases[action]) actions.add(aliased)
    }
  }

  return [...actions]
}

export function addAlias(aliases: Aliases, alias: string, actions: string | string[]): void {
  const aliased: string[] = wrapArray(actions)

  validateAlias(aliases, alias, aliased)
  aliases[alias] = aliased
}

function validateAlias(aliases: Aliases, alias: string, actions: string[]) {
  if (alias === "manage" || actions.includes("manage")) {
    throw new Error(
      '[abilities] Cannot add alias for "manage" action because it represents any action',
    )
  }

  for (const action of actions) {
    const path = aliasPath(aliases, action, alias)

    if (path?.length === 1) {
      throw new Error(
        `[abilities] Attempt to alias action to itself: ${alias} -> ${actions.toString()}`,
      )
    }

    if (path) {
      throw new Error(`[abilities] Alias cycle: ${[alias, ...path].join(" -> ")}`)
    }
  }
}

// Alias path from `from` to `to` (e.g. ["a", "b", "to"]), or null if unreachable.
function aliasPath(
  aliases: Aliases,
  from: string,
  to: string,
  seen = new Set<string>(),
): string[] | null {
  if (from === to) return [from]
  if (seen.has(from) || !Object.hasOwn(aliases, from)) return null

  seen.add(from)

  for (const next of aliases[from]) {
    const path = aliasPath(aliases, next, to, seen)
    if (path) return [from, ...path]
  }

  return null
}
