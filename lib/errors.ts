export type ForbiddenErrorOptions = {
  action: string
  subject: unknown
  subjectName: string | undefined
}

class ForbiddenError extends Error {
  // XXX: a literal, not `this.constructor.name`: minifiers rename classes.
  override name = "ForbiddenError"

  action: string
  subject: unknown
  subjectName: string | undefined

  constructor(message: string | null | undefined, options: ForbiddenErrorOptions) {
    super(message || `Cannot execute "${options.action}" on "${options.subjectName}"`)

    this.action = options.action
    this.subject = options.subject
    this.subjectName = options.subjectName
  }
}

export { ForbiddenError }
