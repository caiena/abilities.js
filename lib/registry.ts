import type { Ability } from "./ability.ts"
import { CombinedAbility } from "./combined-ability.ts"

// what a registry needs from a role class (see Role)
export type RoleClass = {
  readonly name: string
  readonly roleName: string
  build(user: any, options?: any): Ability
}

export type AbilityForOptions = {
  // passed to each role's `build(user, buildOptions)`
  buildOptions?: Record<string, any>
  // called for each role name with no registered role (which is skipped)
  onUnknownRole?: (roleName: string) => void
}

// Role classes by their `roleName`: the roles an app knows, to build a user's abilities from
// the names of their roles.
class RoleRegistry<R extends RoleClass = RoleClass> {
  readonly #roles = new Map<string, R>()

  register(...roles: R[]): this {
    for (const role of roles) {
      const { roleName } = role

      if (typeof roleName !== "string" || roleName === "") {
        throw new TypeError(`[abilities] Cannot register ${role.name}: it has no static roleName`)
      }

      const registered = this.#roles.get(roleName)

      if (registered && registered !== role) {
        throw new Error(`[abilities] Role "${roleName}" is already registered (${registered.name})`)
      }

      this.#roles.set(roleName, role)
    }

    return this
  }

  lookup(roleName: string): R | undefined {
    return this.#roles.get(roleName)
  }

  has(roleName: string): boolean {
    return this.#roles.has(roleName)
  }

  get roleNames(): string[] {
    return [...this.#roles.keys()]
  }

  clear(): void {
    this.#roles.clear()
  }

  // The combined ability of a user with the named roles. Unknown names are skipped (an API
  // may grant roles this app does not know); repeated ones count once.
  abilityFor(
    user: unknown,
    roleNames: readonly string[],
    { buildOptions, onUnknownRole }: AbilityForOptions = {},
  ): CombinedAbility {
    const abilities = new Map<string, Ability>()

    for (const roleName of roleNames) {
      if (abilities.has(roleName)) continue

      const role = this.#roles.get(roleName)

      if (role) {
        abilities.set(roleName, role.build(user, buildOptions))
      } else {
        onUnknownRole?.(roleName)
      }
    }

    return new CombinedAbility(abilities)
  }
}

export { RoleRegistry }
