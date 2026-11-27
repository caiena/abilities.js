import { isObject, wrapArray } from "./utils.ts"

// A rule condition: a predicate on the *record* being checked.
//   can("update", Post, { condition: (post) => post.state === "draft" })
export type Condition<T = any> = (record: T) => boolean
export type ConditionFn<T = any> = Condition<T>

// plain rule data, as accepted by `new Ability(rules)` (Rule instances also fit)
export type RuleParams = {
  actions: string | string[]
  subject: any
  fields?: string[]
  inverted?: boolean
  condition?: Condition | null
  reason?: string
}

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null
}

function describeValue(value: unknown): string {
  if (isObject(value)) return "an object"
  if (Array.isArray(value)) return "an array"
  return typeof value
}

class Rule {
  actions: string[]
  subject: any
  fields: string[] | undefined
  inverted: boolean
  condition: Condition | undefined
  reason: string | undefined

  constructor(params: RuleParams) {
    this.actions = wrapArray(params.actions)
    this.subject = params.subject
    this.fields = params.fields ? wrapArray(params.fields) : undefined
    this.inverted = !!params.inverted
    this.condition = params.condition ?? undefined
    this.reason = params.reason

    if (this.condition !== undefined && typeof this.condition !== "function") {
      const rule = `${this.inverted ? "cannot" : "can"}(${JSON.stringify(this.actions)}, ${JSON.stringify(wrapArray(this.subject))})`

      throw new TypeError(
        `[abilities] rule condition must be a function \`(record) => boolean\`, got ${describeValue(this.condition)}, in rule ${rule}. ` +
          'Object conditions were removed in 0.3.0: write `{ condition: { state: "draft" } }` as ' +
          '`{ condition: (record) => record.state === "draft" }`.',
      )
    }
  }

  // The condition is evaluated against records (objects) only. A type-level check (a
  // subject name, a class, ...) has no record to evaluate: there, a conditional `can`
  // counts as allowed ("may, for some records") and a conditional `cannot` does not
  // forbid ("must not, for some records").
  matches(target: any): boolean {
    if (!this.condition) return true
    if (!isRecord(target)) return !this.inverted

    return !!this.condition(target)
  }

  // TODO: revisar esse método.
  isRelevantFor(field?: string): boolean {
    if (!this.fields) return true
    // XXX: se for uma regra de "negação" (inverted), ela é relevante mesmo que não tenha relação com o field
    if (field == null) return !this.inverted

    // somente se tiver relação com o field
    return this.fields.indexOf(field) !== -1
  }
}

export { Rule }
