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

// The names a subject answers to, most specific first: for a class or a record, its own
// name and then each ancestor class's (named by `subjectName` too), without repetitions;
// for anything else (a subject name...), its name only.
export function subjectNames(subject: any, subjectName: (subject: any) => string): string[] {
  const names = [subjectName(subject)]
  const Type =
    typeof subject === "function" ? subject : isRecord(subject) ? subject.constructor : null

  if (typeof Type === "function") {
    for (
      let Parent = Object.getPrototypeOf(Type);
      isClass(Parent);
      Parent = Object.getPrototypeOf(Parent)
    ) {
      names.push(subjectName(Parent))
    }
  }

  return [...new Set(names.filter((name) => name != null && name !== ""))]
}

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null
}

// a constructor in a class chain (the chain ends at Function.prototype)
function isClass(value: unknown): value is Function {
  return typeof value === "function" && value !== Function.prototype
}
