import { Ability, type AbilityOptions } from "./ability.ts"
import { AbilityBuilder, type DefineFn } from "./builder.ts"
import type { CombinedAbility } from "./combined-ability.ts"
import { RoleRegistry, type AbilityForOptions } from "./registry.ts"

const DEFAULT_REGISTRY = new RoleRegistry()

// A role: the ability its users get. Subclasses name the role and build its rules:
//
//   class AdminRole extends Role {
//     static readonly roleName = "admin"
//
//     static override build(user: User) {
//       return this.define((can, cannot) => { ... })
//     }
//   }
//
//   Role.$registry.register(AdminRole, ...)
//   const ability = Role.abilityFor(user, ["admin", "reader"])
class Role extends Ability {
  // the role's name, as in a user's roles (e.g. "admin", "archive/editor"); never derived
  // from the class name, which minifiers rename
  declare static readonly roleName: string

  // the registry of `abilityFor`: a default one, shared by every subclass unless one of
  // them overrides this getter (e.g. an app's base role, with its own typed registry)
  static get $registry(): RoleRegistry {
    return DEFAULT_REGISTRY
  }

  // the role's ability for a user, implemented by each role (usually with `define`)
  static build(_user: any, _options?: any): Role {
    throw new Error(`[abilities] ${this.name}.build(user) is not implemented`)
  }

  // an instance of this role class with the rules defined by `fn`
  static define<R extends typeof Role>(
    this: R,
    fn: DefineFn,
    options: AbilityOptions = {},
  ): InstanceType<R> {
    const { can, cannot, rules } = AbilityBuilder.extract({ subjectName: options.subjectName })
    fn(can, cannot)

    return new this(rules, options) as InstanceType<R>
  }

  // the combined ability of a user with the named roles, from `$registry`
  static abilityFor(
    user: unknown,
    roleNames: readonly string[],
    options?: AbilityForOptions,
  ): CombinedAbility {
    return this.$registry.abilityFor(user, roleNames, options)
  }
}

export { Role }
