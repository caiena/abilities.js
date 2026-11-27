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

// subject name -> action -> priority -> rule (sparse: priorities are the rule positions)
type RuleIndex = Record<string, Record<string, Record<number, Rule>>>

class Ability {
  readonly #subjectName: SubjectNameFn
  readonly #aliases: Aliases

  #originalRules: RuleParams[] = []
  #indexedRules: RuleIndex = Object.create(null)
  // subject name -> action -> rules, by priority (lazily filled cache of `#possibleRulesFor`)
  #mergedRules = new Map<string, Map<string, Rule[]>>()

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
    this.#mergedRules.clear()
    this.#indexedRules = this.#buildIndex(rules)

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
    for (const rule of this.#possibleRulesFor(action, subject)) {
      if (rule.matches(subject)) {
        return rule
      }
    }

    return null
  }

  #buildIndex(rules: RuleParams[]): RuleIndex {
    const indexedRules: RuleIndex = Object.create(null)

    for (let i = 0; i < rules.length; i++) {
      const rule = new Rule(rules[i])
      const actions = expandAliases(this.#aliases, rule.actions)
      const subjects: string[] = wrapArray(rule.subject)
      const priority = rules.length - i - 1

      for (const subject of subjects) {
        indexedRules[subject] ||= Object.create(null)

        for (const action of actions) {
          indexedRules[subject][action] ||= Object.create(null)
          indexedRules[subject][action][priority] = rule
        }
      }
    }

    return indexedRules
  }

  #possibleRulesFor(action: string, subject: any): Rule[] {
    const subjectName = this.#subjectName(subject)
    let byAction = this.#mergedRules.get(subjectName)

    if (!byAction) {
      byAction = new Map()
      this.#mergedRules.set(subjectName, byAction)
    }

    let rules = byAction.get(action)

    if (!rules) {
      rules = this.#mergeRulesFor(action, subjectName)
      byAction.set(action, rules)
    }

    return rules
  }

  #mergeRulesFor(action: string, subjectName: string): Rule[] {
    const mergedRules: Rule[] = []

    for (const subjectType of [subjectName, "all"]) {
      const subjectRules = this.#indexedRules[subjectType]

      if (subjectRules) {
        Object.assign(mergedRules, subjectRules[action], subjectRules.manage)
      }
    }

    // TODO: think whether there is a better way to prioritize rules
    // or convert sparse array to regular one
    return mergedRules.filter(Boolean)
  }
}

export { Ability }
