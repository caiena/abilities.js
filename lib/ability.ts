import { ForbiddenError } from "./errors.ts"
import { Rule, type RuleParams } from "./rule.ts"
import { wrapArray, getSubjectName, clone } from "./utils.ts"

const ALIASES: Aliases = {
  crud: ["create", "read", "update", "delete"],
}

type Aliases = Record<string, string[]>

// actions plus everything they alias to, each action once (also terminates on cycles)
function expandAliases(aliases: Aliases, rawActions: string | string[]): string[] {
  const actions = new Set<string>(wrapArray(rawActions))

  // a Set iterator also visits the items added while iterating
  for (const action of actions) {
    if (Object.hasOwn(aliases, action)) {
      for (const aliased of aliases[action]) actions.add(aliased)
    }
  }

  return [...actions]
}

// alias path from `from` to `to` (e.g. ["a", "b", "to"]), or null if unreachable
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

function addAlias(aliases: Aliases, alias: string, actions: string | string[]) {
  const aliased: string[] = wrapArray(actions)

  validateAlias(aliases, alias, aliased)
  aliases[alias] = aliased
}

function validateAlias(aliases: Aliases, alias: string, actions: string[]) {
  if (alias === "manage" || actions.includes("manage")) {
    throw new Error('Cannot add alias for "manage" action because it represents any action')
  }

  for (const action of actions) {
    const path = aliasPath(aliases, action, alias)

    if (path?.length === 1) {
      throw new Error(`Attempt to alias action to itself: ${alias} -> ${actions.toString()}`)
    }

    if (path) {
      throw new Error(`Alias cycle: ${[alias, ...path].join(" -> ")}`)
    }
  }
}

export type SubjectNameFn = (subject: any) => string

export type ConstructorOptions = {
  subjectName?: SubjectNameFn
  // aliases for this ability only, added to the global ones (`Ability.addAlias`)
  aliases?: Record<string, string | string[]>
}

// subject name -> action -> positions (in definition order) of the rules for that pair
type RuleIndex = Map<string, Map<string, number[]>>

class Ability {
  readonly #subjectName: SubjectNameFn
  readonly #aliases: Aliases

  #originalRules: RuleParams[] = []
  #rules: Rule[] = []
  #index: RuleIndex = new Map()
  // lazily filled cache of `#rulesFor`, by subject names and action
  #cache = new Map<string, Rule[]>()

  // Registers an alias for every ability created *afterwards* (existing ones are not
  // affected). For a single ability, use the `aliases` constructor option instead.
  static addAlias(alias: string, actions: string | string[]): typeof Ability {
    addAlias(ALIASES, alias, actions)
    return this
  }

  constructor(
    rules: RuleParams[] = [],
    { subjectName = getSubjectName, aliases = {} }: ConstructorOptions = {},
  ) {
    this.#subjectName = subjectName
    this.#aliases = clone(ALIASES)

    for (const [alias, actions] of Object.entries(aliases)) {
      addAlias(this.#aliases, alias, actions)
    }

    this.update(rules)
  }

  // the rules, as given (a copy: changing it does not change the ability)
  get rules(): readonly RuleParams[] {
    return this.#originalRules.slice()
  }

  update(rules: RuleParams[]): this {
    if (!Array.isArray(rules)) {
      return this
    }

    this.#originalRules = rules.slice()
    this.#rules = rules.map((params) => new Rule(params))
    this.#index = this.#buildIndex(this.#rules)
    this.#cache.clear()

    return this
  }

  can(action: string, subject: any): boolean {
    const rule = this.relevantRuleFor(action, subject)

    return !!rule && !rule.inverted
  }

  cannot(action: string, subject: any): boolean {
    return !this.can(action, subject)
  }

  throwUnlessCan(action: string, subject: any): void {
    const rule = this.relevantRuleFor(action, subject)

    if (rule == null || rule.inverted) {
      throw new ForbiddenError(rule?.reason, {
        action,
        subject,
        subjectName: this.#subjectName(subject),
      })
    }
  }

  // the rule that decides a check (null: no rule applies, so it is not allowed)
  relevantRuleFor(action: string, subject: any): Rule | null {
    for (const rule of this.#rulesFor(action, [this.#subjectName(subject)])) {
      if (rule.matches(subject)) {
        return rule
      }
    }

    return null
  }

  #buildIndex(rules: Rule[]): RuleIndex {
    const index: RuleIndex = new Map()

    rules.forEach((rule, position) => {
      const actions = expandAliases(this.#aliases, rule.actions)

      for (const subject of wrapArray<string>(rule.subject)) {
        let byAction = index.get(subject)
        if (!byAction) index.set(subject, (byAction = new Map()))

        for (const action of actions) {
          let positions = byAction.get(action)
          if (!positions) byAction.set(action, (positions = []))

          positions.push(position)
        }
      }
    })

    return index
  }

  // The rules that may decide `action` on a subject named `subjectNames`, in precedence
  // order: rules for those names or for "all", for that action or for "manage" (any
  // action), the latest defined first.
  #rulesFor(action: string, subjectNames: string[]): Rule[] {
    const key = [...subjectNames, action].join("\0")
    let rules = this.#cache.get(key)

    if (!rules) {
      const positions = new Set<number>()

      for (const subject of [...subjectNames, "all"]) {
        const byAction = this.#index.get(subject)

        for (const position of byAction?.get(action) ?? []) positions.add(position)
        for (const position of byAction?.get("manage") ?? []) positions.add(position)
      }

      rules = [...positions].sort((a, b) => b - a).map((position) => this.#rules[position])
      this.#cache.set(key, rules)
    }

    return rules
  }
}

export { Ability }
