export function isObject(value: unknown): boolean {
  if (Object.prototype.toString.call(value) !== "[object Object]") {
    return false
  }

  const prototype = Object.getPrototypeOf(value)
  return prototype === null || prototype === Object.getPrototypeOf({})
}

export function wrapArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value]
}

export function getSubjectName(subject: any): string {
  if (!subject || typeof subject === "string") {
    return subject
  }

  const Type = typeof subject === "object" ? subject.constructor : subject

  return Type.modelName || (Type.name as string)
}

export function clone<T>(object: T): T {
  return JSON.parse(JSON.stringify(object))
}
