import type { Ability, AbilityLike } from "./ability.ts"
import { ForbiddenError } from "./errors.ts"
import { getSubjectName } from "./utils.ts"

// The abilities of several roles, checked together: an action is allowed when *any* role
// allows it. Roles are independent: a role's `cannot` only restricts that role's own `can`s.
class CombinedAbility implements AbilityLike {
  // role name -> that role's ability, in the order given
  readonly roles: ReadonlyMap<string, Ability>

  constructor(roles: Iterable<readonly [string, Ability]>) {
    this.roles = new Map(roles)
  }

  get roleNames(): string[] {
    return [...this.roles.keys()]
  }

  can(action: string, subject: any): boolean {
    for (const ability of this.roles.values()) {
      if (ability.can(action, subject)) return true
    }

    return false
  }

  cannot(action: string, subject: any): boolean {
    return !this.can(action, subject)
  }

  // Throws the denial of the first role whose deciding rule gives a reason, or else of the
  // first role (all of them deny).
  throwUnlessCan(action: string, subject: any): void {
    if (this.can(action, subject)) return

    const abilities = [...this.roles.values()]
    const explained = abilities.find((ability) => ability.relevantRuleFor(action, subject)?.reason)
    const denying = explained ?? abilities[0]

    if (denying) denying.throwUnlessCan(action, subject)

    throw new ForbiddenError(null, { action, subject, subjectName: getSubjectName(subject) })
  }
}

export { CombinedAbility }
