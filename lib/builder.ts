import { Ability, type ConstructorOptions as AbilityConstructorOptions } from "./ability.ts"
import type { SubjectNameFn } from "./ability.ts"
import { Rule, type Condition } from "./rule.ts"
import { getSubjectName, wrapArray } from "./utils.ts"

// a string, or a non-empty array of strings
function isStringOrNonEmptyArray(value: any): boolean {
  const list = ([] as any[]).concat(value)

  return list.length > 0 && list.every((item) => typeof item === "string")
}

export type RuleOptions<T = any> = { condition?: Condition<T>; reason?: string }

// the record type of a subject: instances of a class, `any` for subject names
export type RecordOf<S> = S extends abstract new (...args: any) => infer R ? R : any

type DefineFn = (can: AbilityBuilder["can"], cannot: AbilityBuilder["cannot"]) => void

class AbilityBuilder {
  readonly #subjectName: SubjectNameFn

  rules: Rule[] = []

  static define(fn: DefineFn, options: AbilityConstructorOptions = {}): Ability {
    // the same subject naming for rules (here) and checks (Ability)
    const builder = new this({ subjectName: options.subjectName })
    fn(builder.can.bind(builder), builder.cannot.bind(builder))

    return new Ability(builder.rules, options)
  }

  static extract(options: { subjectName?: SubjectNameFn } = {}): {
    can: AbilityBuilder["can"]
    cannot: AbilityBuilder["cannot"]
    rules: Rule[]
  } {
    const builder = new this(options)

    return {
      can: builder.can.bind(builder),
      cannot: builder.cannot.bind(builder),
      rules: builder.rules,
    }
  }

  constructor({ subjectName = getSubjectName }: { subjectName?: SubjectNameFn } = {}) {
    this.#subjectName = subjectName
  }

  can<S>(actions: string | string[], subject: S | S[], options?: RuleOptions<RecordOf<S>>): Rule {
    return this.#addRule(actions, subject, options, false)
  }

  cannot<S>(
    actions: string | string[],
    subject: S | S[],
    options?: RuleOptions<RecordOf<S>>,
  ): Rule {
    return this.#addRule(actions, subject, options, true)
  }

  #addRule(
    actions: string | string[],
    subject: any,
    options: RuleOptions = {},
    inverted: boolean,
  ): Rule {
    if (!isStringOrNonEmptyArray(actions)) {
      throw new TypeError(
        "AbilityBuilder#can expects the first parameter to be an action or array of actions",
      )
    }

    const subjectNames = ([] as any[]).concat(subject).map(this.#subjectName)

    if (!isStringOrNonEmptyArray(subjectNames)) {
      throw new TypeError(
        "AbilityBuilder#can expects the second argument to be a subject name/type or an array of subject names/types",
      )
    }

    // XXX: everything goes through the constructor, which derives the rule's matcher
    // from its condition (assigning `rule.condition` afterwards left it stale)
    const rule = new Rule({
      actions: wrapArray(actions),
      subject: subjectNames,
      condition: options.condition,
      reason: options.reason,
      inverted,
    })

    this.rules.push(rule)

    return rule
  }
}

export { AbilityBuilder }
