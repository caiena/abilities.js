import { afterEach, describe, expect, expectTypeOf, it, vi } from "vite-plus/test"
import {
  Ability,
  CombinedAbility,
  ForbiddenError,
  Role,
  RoleRegistry,
  type AbilityLike,
} from "../lib/index.ts"

class Post {
  authorId = 0
  published = false

  constructor(attrs: Partial<Post> = {}) {
    Object.assign(this, attrs)
  }
}

type User = { id: number }

// an app's base role, with its own registry and metadata (like a `homePage` per role)
class AppRole extends Role {
  static readonly registry = new RoleRegistry<typeof AppRole>()
  static override get $registry(): RoleRegistry<typeof AppRole> {
    return this.registry
  }

  static get info(): { title: string } {
    return { title: "?" }
  }
}

class AdminRole extends AppRole {
  static readonly roleName = "admin"
  static override get info() {
    return { title: "Administrator" }
  }

  static override build(_user: User) {
    return this.define((can) => can("manage", "all"))
  }
}

class AuthorRole extends AppRole {
  static readonly roleName = "author"

  static override build(user: User) {
    return this.define((can, cannot) => {
      can("read", Post)
      can("update", Post, { condition: (post) => post.authorId === user.id })
      cannot("delete", Post, { reason: "Authors cannot delete posts" })
    })
  }
}

class ReaderRole extends AppRole {
  static readonly roleName = "archive/reader"

  static override build(_user: User, options: { canComment?: boolean } = {}) {
    return this.define((can) => {
      can("read", Post)
      if (options.canComment) can("comment", Post)
    })
  }
}

AppRole.$registry.register(AdminRole, AuthorRole, ReaderRole)

const user: User = { id: 1 }

describe("Role", () => {
  it("defines instances of the role class itself", () => {
    const role = AdminRole.build(user)

    expect(role).toBeInstanceOf(AdminRole)
    expect(role).toBeInstanceOf(Ability)
    expect(role.can("delete", Post)).toBe(true)
    expectTypeOf(role).toEqualTypeOf<AdminRole>()
  })

  it("requires roles to implement `build`", () => {
    class TodoRole extends Role {
      static readonly roleName = "todo"
    }

    expect(() => TodoRole.build(user)).toThrow(
      "[abilities] TodoRole.build(user) is not implemented",
    )
  })

  it("shares the default registry with subclasses, unless they override `$registry`", () => {
    class PlainRole extends Role {}

    expect(PlainRole.$registry).toBe(Role.$registry)
    expect(AppRole.$registry).not.toBe(Role.$registry)
    expect(Role.$registry).toBeInstanceOf(RoleRegistry)
  })

  it("builds the combined ability of its registry with `abilityFor`", () => {
    const ability = AppRole.abilityFor(user, ["author"])

    expect(ability).toBeInstanceOf(CombinedAbility)
    expect(ability.roleNames).toEqual(["author"])
  })
})

describe("RoleRegistry", () => {
  const registry = new RoleRegistry<typeof AppRole>()

  afterEach(() => registry.clear())

  it("registers roles by their roleName and looks them up", () => {
    registry.register(AdminRole, AuthorRole)

    expect(registry.lookup("admin")).toBe(AdminRole)
    expect(registry.lookup("nope")).toBeUndefined()
    expect(registry.has("author")).toBe(true)
    expect(registry.roleNames).toEqual(["admin", "author"])
  })

  it("types lookups after its role class (app metadata included)", () => {
    registry.register(AdminRole)

    expect(registry.lookup("admin")?.info.title).toBe("Administrator")
    expectTypeOf(registry.lookup("admin")).toEqualTypeOf<typeof AppRole | undefined>()
  })

  it("requires a roleName (never derived from the class name)", () => {
    class NamelessRole extends AppRole {}

    expect(() => registry.register(NamelessRole)).toThrow(
      "[abilities] Cannot register NamelessRole: it has no static roleName",
    )
  })

  it("rejects two roles with the same name, but accepts registering a role again", () => {
    class OtherAdminRole extends AppRole {
      static readonly roleName = "admin"
    }
    registry.register(AdminRole, AdminRole)

    expect(() => registry.register(OtherAdminRole)).toThrow(
      '[abilities] Role "admin" is already registered (AdminRole)',
    )
    expect(registry.lookup("admin")).toBe(AdminRole)
  })

  it("can be cleared", () => {
    registry.register(AdminRole)
    registry.clear()

    expect(registry.roleNames).toEqual([])
  })
})

describe("CombinedAbility (RoleRegistry#abilityFor)", () => {
  const registry = AppRole.$registry

  it("allows what any of the roles allows", () => {
    const reader = registry.abilityFor(user, ["archive/reader"])
    const readerAdmin = registry.abilityFor(user, ["archive/reader", "admin"])

    expect(reader.can("read", Post)).toBe(true)
    expect(reader.can("delete", Post)).toBe(false)
    expect(reader.cannot("delete", Post)).toBe(true)
    expect(readerAdmin.can("delete", Post)).toBe(true)
    expect(readerAdmin.cannot("delete", Post)).toBe(false)
  })

  it("keeps roles independent: one role's `cannot` does not restrict another role", () => {
    const ability = registry.abilityFor(user, ["author", "admin"])

    expect(ability.can("delete", new Post({ authorId: 1 }))).toBe(true)
  })

  it("builds each role for the user, with the build options", () => {
    const ability = registry.abilityFor(user, ["author", "archive/reader"], {
      buildOptions: { canComment: true },
    })

    expect(ability.can("update", new Post({ authorId: 1 }))).toBe(true)
    expect(ability.can("update", new Post({ authorId: 2 }))).toBe(false)
    expect(ability.can("comment", Post)).toBe(true)
  })

  it("skips unknown and repeated role names, reporting unknown ones", () => {
    const onUnknownRole = vi.fn()
    const ability = registry.abilityFor(user, ["author", "ghost", "author"], { onUnknownRole })

    expect(ability.roleNames).toEqual(["author"])
    expect(onUnknownRole).toHaveBeenCalledExactlyOnceWith("ghost")
    expect(ability.roles.get("author")).toBeInstanceOf(AuthorRole)
  })

  it("allows nothing without roles", () => {
    const ability = registry.abilityFor(user, [])

    expect(ability.can("read", Post)).toBe(false)
    expect(() => ability.throwUnlessCan("read", Post)).toThrow(ForbiddenError)
  })

  describe("throwUnlessCan", () => {
    it("does not throw when any role allows", () => {
      const ability = registry.abilityFor(user, ["author", "admin"])

      expect(() => ability.throwUnlessCan("delete", Post)).not.toThrow()
    })

    it("reports the first denial carrying a reason", () => {
      const ability = registry.abilityFor(user, ["archive/reader", "author"])

      expect(() => ability.throwUnlessCan("delete", new Post())).toThrow(
        "Authors cannot delete posts",
      )
    })

    it("reports the default message when no denial has a reason", () => {
      const ability = registry.abilityFor(user, ["archive/reader"])

      expect(() => ability.throwUnlessCan("delete", new Post())).toThrow(
        'Cannot execute "delete" on "Post"',
      )
    })
  })

  it("shares the AbilityLike interface with Ability", () => {
    const check = (ability: AbilityLike) => ability.can("read", Post)

    expect(check(registry.abilityFor(user, ["archive/reader"]))).toBe(true)
    expect(check(ReaderRole.build(user))).toBe(true)
  })
})
