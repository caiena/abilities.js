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
  RuleType?: typeof Rule
  subjectName?: SubjectNameFn
  // aliases for this ability only, added to the global ones (`Ability.addAlias`)
  aliases?: Record<string, string | string[]>
}

export type AbilityEvent = "update" | "updated"
export type AbilityEventPayload = { rules: RuleParams[]; ability: Ability }
export type AbilityEventHandler = (payload: AbilityEventPayload) => void

// subject name -> action -> priority -> rule (sparse: priorities are the rule positions)
type RuleIndex = Record<string, Record<string, Record<number, Rule>>>

class Ability {
  readonly #RuleType: typeof Rule
  readonly #subjectName: SubjectNameFn
  readonly #aliases: Aliases
  readonly #events: Partial<Record<AbilityEvent, AbilityEventHandler[]>> = {}

  #originalRules: RuleParams[] = []
  #indexedRules: RuleIndex = Object.create(null)
  // subject name -> action -> rules, by priority (lazily filled cache of `possibleRulesFor`)
  #mergedRules = new Map<string, Map<string, Rule[]>>()
  #hasPerFieldRules = false

  // Registers an alias for every ability created *afterwards* (existing ones are not
  // affected). For a single ability, use the `aliases` constructor option instead.
  static addAlias(alias: string, actions: string | string[]): typeof Ability {
    addAlias(ALIASES, alias, actions)
    return this
  }

  constructor(
    rules: RuleParams[] = [],
    { RuleType = Rule, subjectName = getSubjectName, aliases = {} }: ConstructorOptions = {},
  ) {
    this.#RuleType = RuleType
    this.#subjectName = subjectName
    this.#aliases = clone(ALIASES)

    for (const [alias, actions] of Object.entries(aliases)) {
      addAlias(this.#aliases, alias, actions)
    }

    this.update(rules)
  }

  update(rules: RuleParams[]): this {
    if (!Array.isArray(rules)) {
      return this
    }

    const payload = { rules, ability: this }

    this.emit("update", payload)
    this.#originalRules = rules.slice(0)
    this.#mergedRules.clear()

    const index = this.buildIndexFor(rules)

    this.#indexedRules = index.rules
    this.#hasPerFieldRules = index.hasPerFieldRules

    this.emit("updated", payload)

    return this
  }

  buildIndexFor(rules: RuleParams[]): {
    isAllInverted: boolean
    hasPerFieldRules: boolean
    rules: RuleIndex
  } {
    const indexedRules: RuleIndex = Object.create(null)
    let isAllInverted = true
    let hasPerFieldRules = false

    for (let i = 0; i < rules.length; i++) {
      const rule = new this.#RuleType(rules[i])
      const actions = this.expandActions(rule.actions)
      const subjects: string[] = wrapArray(rule.subject)
      const priority = rules.length - i - 1

      isAllInverted = !!(isAllInverted && rule.inverted)

      if (!hasPerFieldRules && rule.fields) {
        hasPerFieldRules = true
      }

      for (const subject of subjects) {
        indexedRules[subject] ||= Object.create(null)

        for (const action of actions) {
          indexedRules[subject][action] ||= Object.create(null)
          indexedRules[subject][action][priority] = rule
        }
      }
    }

    return {
      isAllInverted,
      hasPerFieldRules,
      rules: indexedRules,
    }
  }

  expandActions(rawActions: string | string[]): string[] {
    return expandAliases(this.#aliases, rawActions)
  }

  get rules(): RuleParams[] {
    return this.#originalRules
  }

  can(action: string, subject: any, field?: string): boolean {
    if (field && typeof field !== "string") {
      throw new Error(
        "[abilities]: Ability.can(action, subject, field) expects 3rd parameter (field) to be a string.",
      )
    }

    const rule = this.relevantRuleFor(action, subject, field)

    return !!rule && !rule.inverted
  }

  relevantRuleFor(action: string, subject: any, field?: string): Rule | null {
    const rules = this.rulesFor(action, subject, field)

    for (const rule of rules) {
      if (rule.matches(subject)) {
        return rule
      }
    }

    return null
  }

  possibleRulesFor(action: string, subject: any): Rule[] {
    const subjectName = this.#subjectName(subject)
    let byAction = this.#mergedRules.get(subjectName)

    if (!byAction) {
      byAction = new Map()
      this.#mergedRules.set(subjectName, byAction)
    }

    let rules = byAction.get(action)

    if (!rules) {
      rules = this.mergeRulesFor(action, subjectName)
      byAction.set(action, rules)
    }

    return rules
  }

  mergeRulesFor(action: string, subjectName: string): Rule[] {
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

  rulesFor(action: string, subject: any, field?: string): Rule[] {
    const rules = this.possibleRulesFor(action, subject)

    if (!this.#hasPerFieldRules) {
      return rules
    }

    return rules.filter((rule) => rule.isRelevantFor(field))
  }

  cannot(action: string, subject: any, field?: string): boolean {
    return !this.can(action, subject, field)
  }

  throwUnlessCan(action: string, subject: any, field?: string): void {
    const rule = this.relevantRuleFor(action, subject, field)

    if (rule == null || rule.inverted) {
      throw new ForbiddenError(rule?.reason, {
        action,
        subject,
        subjectName: this.#subjectName(subject),
        field,
      })
    }
  }

  on(event: AbilityEvent, handler: AbilityEventHandler): () => void {
    const handlers = (this.#events[event] ||= [])
    let isAttached = true

    handlers.push(handler)

    // Retorna uma função que, quando invocada, "desliga" o listener
    // ex:
    //   // inscreva seu listener, retornando o hook para remover inscrição
    //   let unsubscribe = ability.on("update", doSomething)
    //
    //   // faça alguma coisa...
    //
    //   // quando necessário, desinscreva seu listener
    //   unsubscribe()
    //
    return () => {
      if (isAttached) {
        handlers.splice(handlers.indexOf(handler), 1)
        isAttached = false
      }
    }
  }

  emit(event: AbilityEvent, payload: AbilityEventPayload): void {
    const handlers = this.#events[event]

    if (handlers) {
      handlers.slice(0).forEach((handler) => handler(payload))
    }
  }
}

export { Ability }
