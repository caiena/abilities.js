import { ForbiddenError } from "./errors.ts"
import { Rule, type RuleParams } from "./rule.ts"
import { ALIASES, addAlias, expandAliases, type Aliases } from "./aliases.ts"
import { wrapArray, getSubjectName, subjectNames, clone } from "./utils.ts"

export type SubjectNameFn = (subject: any) => string | undefined

// what checks need from an ability: Ability, and CombinedAbility (several roles)
export interface AbilityLike {
  can(action: string, subject: any): boolean
  cannot(action: string, subject: any): boolean
  throwUnlessCan(action: string, subject: any): void
}

export type AbilityOptions = {
  subjectName?: SubjectNameFn
  // aliases for this ability only, added to the global ones (`Ability.addAlias`)
  aliases?: Record<string, string | string[]>
}

// subject name -> action -> positions (in definition order) of the rules for that pair
type RuleIndex = Map<string, Map<string, number[]>>

class Ability implements AbilityLike {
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
    { subjectName = getSubjectName, aliases = {} }: AbilityOptions = {},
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
      throw new TypeError("[abilities] Ability#update expects an array of rules")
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
    for (const rule of this.#rulesFor(action, subjectNames(subject, this.#subjectName))) {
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

  // The rules that may decide `action` on a subject answering to `names`, in precedence
  // order: rules for those names or for "all", for that action or for "manage" (any
  // action), the latest defined first.
  #rulesFor(action: string, names: string[]): Rule[] {
    const key = [...names, action].join("\0")
    let rules = this.#cache.get(key)

    if (!rules) {
      const positions = new Set<number>()

      for (const subject of [...names, "all"]) {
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
