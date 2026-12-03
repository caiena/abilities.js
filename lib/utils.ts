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

/**
 * The name rules and checks know a subject by (unless an ability is given its own
 * `subjectName`): a string is a name itself; a class (or a record, by its class) is named by its
 * static `modelName`, or else its static `className` (both survive minification), or else its
 * class name (which minifiers may rename). `undefined` when the subject has no name (`null`, a
 * record without a class).
 */
export function getSubjectName(subject: unknown): string | undefined {
  if (typeof subject === "string") {
    return subject
  }

  const Type = typeof subject === "object" && subject !== null ? subject.constructor : subject

  if (typeof Type !== "function") {
    return undefined // e.g. a record without a class (Object.create(null))
  }

  return staticName(Type, "modelName") ?? staticName(Type, "className") ?? Type.name
}

// A non-empty static name *of this class*: its own property, or computed by a getter (even an
// inherited one, which computes it for this class). A plain value inherited from a parent
// class names the parent, not this class.
function staticName(Type: Function, key: string): string | undefined {
  for (let owner = Type; isClass(owner); owner = Object.getPrototypeOf(owner)) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, key)
    if (!descriptor) continue

    const value = descriptor.get
      ? descriptor.get.call(Type)
      : owner === Type
        ? descriptor.value
        : undefined

    return typeof value === "string" && value !== "" ? value : undefined
  }

  return undefined
}

export function clone<T>(object: T): T {
  return JSON.parse(JSON.stringify(object))
}

// The names a subject answers to, most specific first: for a class or a record, its own
// name and then each ancestor class's (named by `subjectName` too), without repetitions;
// for anything else (a subject name...), its name only.
export function subjectNames(
  subject: any,
  subjectName: (subject: any) => string | undefined,
): string[] {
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

  return [...new Set(names.filter((name): name is string => name != null && name !== ""))]
}

function isRecord(value: unknown): value is object {
  return typeof value === "object" && value !== null
}

// a constructor in a class chain (the chain ends at Function.prototype)
function isClass(value: unknown): value is Function {
  return typeof value === "function" && value !== Function.prototype
}
