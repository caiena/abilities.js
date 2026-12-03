import { Ability, type AbilityOptions } from "./ability.ts"
import type { SubjectNameFn } from "./ability.ts"
import { Rule, type Condition } from "./rule.ts"
import { getSubjectName, wrapArray } from "./utils.ts"

// a string, or a non-empty array of strings
function isStringOrNonEmptyArray(value: unknown): value is string | string[] {
  const list = ([] as any[]).concat(value)

  return list.length > 0 && list.every((item) => typeof item === "string")
}

export type RuleOptions<T = any> = { condition?: Condition<T>; reason?: string }

// the record type of a subject: instances of a class, `any` for subject names
export type RecordOf<S> = S extends abstract new (...args: any) => infer R ? R : any

export type DefineFn = (can: AbilityBuilder["can"], cannot: AbilityBuilder["cannot"]) => void

class AbilityBuilder {
  readonly #subjectName: SubjectNameFn
  // the classes rules were given for, by name (see #checkClassName)
  readonly #classesByName = new Map<string, Function>()

  rules: Rule[] = []

  static define(fn: DefineFn, options: AbilityOptions = {}): Ability {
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
        "[abilities] AbilityBuilder#can expects the first parameter to be an action or array of actions",
      )
    }

    const subjects = ([] as any[]).concat(subject)
    const subjectNames = subjects.map(this.#subjectName)

    if (!isStringOrNonEmptyArray(subjectNames)) {
      throw new TypeError(
        "[abilities] AbilityBuilder#can expects the second argument to be a subject name/type or an array of subject names/types",
      )
    }

    subjects.forEach((Type, i) => {
      if (typeof Type === "function") this.#checkClassName(Type, subjectNames[i])
    })

    // XXX: everything goes through the constructor (which validates the condition):
    // assigning `rule.condition` afterwards would skip it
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

  // Rules match subjects by name, so two different classes named alike would share rules
  // (e.g. two `Event` classes from different modules): reject that.
  #checkClassName(Type: Function, name: string): void {
    const named = this.#classesByName.get(name)

    if (named && named !== Type) {
      throw new Error(
        `[abilities] Two different classes are named "${name}": give them distinct static className (or modelName) values`,
      )
    }

    this.#classesByName.set(name, Type)
  }
}

export { AbilityBuilder }
