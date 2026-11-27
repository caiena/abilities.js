import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vite-plus/test"
import { AbilityBuilder, ForbiddenError, Ability, Rule } from "../lib/index.ts"

class Post {
  creator?: string
  sharedWith?: string
  archived?: boolean
  private?: boolean

  constructor(attrs: Partial<Post> = {}) {
    Object.assign(this, attrs)
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("Ability", () => {
  let ability: Ability

  it("allows to add alias for actions", () => {
    Ability.addAlias("modify", ["update", "delete"])
    ability = AbilityBuilder.define((can) => {
      can("modify", "Post")
    })

    expect(ability.can("modify", "Post")).toBe(true)
  })

  it("allows deeply nested aliased actions", () => {
    ability = AbilityBuilder.define((can) => can("reorder", "all"), {
      aliases: { reorder: ["sort"], sort: "increment" },
    })

    expect(ability.can("increment", 123)).toBe(true)
  })

  it("applies global aliases to abilities created after addAlias", () => {
    const before = new Ability([{ actions: "zap", subject: "Post" }])
    Ability.addAlias("zap", ["read"])
    const after = new Ability([{ actions: "zap", subject: "Post" }])

    expect(before.can("read", "Post")).toBe(false)
    expect(after.can("read", "Post")).toBe(true)
  })

  describe("per-ability aliases (`aliases` option)", () => {
    it("are added to the global ones", () => {
      ability = new Ability([{ actions: ["crud", "moderate"], subject: "Post" }], {
        aliases: { moderate: ["hide", "pin"] },
      })

      expect(ability.can("hide", "Post")).toBe(true)
      expect(ability.can("delete", "Post")).toBe(true)
    })

    it("do not leak to other abilities", () => {
      new Ability([], { aliases: { moderate: ["hide"] } })
      ability = new Ability([{ actions: "moderate", subject: "Post" }])

      expect(ability.can("hide", "Post")).toBe(false)
    })

    it("are validated like global ones", () => {
      expect(() => new Ability([], { aliases: { manage: "read" } })).toThrow(Error)
      expect(() => new Ability([], { aliases: { sort: "sort" } })).toThrow(Error)
      expect(() => new Ability([], { aliases: { ping: "pong", pong: "ping" } })).toThrow(
        "Alias cycle: pong -> ping -> pong",
      )
    })
  })

  it("throws exception when trying to define `manage` alias", () => {
    expect(() => Ability.addAlias("manage", "crud")).toThrow(Error)
  })

  it("throws exception when trying to make `manage` a part of aliased action", () => {
    expect(() => Ability.addAlias("modify", ["crud", "manage"])).toThrow(Error)
  })

  it("throws exception when trying to alias action to itself", () => {
    expect(() => Ability.addAlias("sort", "sort")).toThrow(Error)
    expect(() => Ability.addAlias("sort", ["order", "sort"])).toThrow(Error)
  })

  it("throws exception when aliases would form a cycle", () => {
    Ability.addAlias("cycle-a", "cycle-b")
    Ability.addAlias("cycle-b", ["cycle-c"])

    expect(() => Ability.addAlias("cycle-b", ["x", "cycle-a"])).toThrow(/cycle/)
    expect(() => Ability.addAlias("cycle-c", "cycle-a")).toThrow(
      "Alias cycle: cycle-c -> cycle-a -> cycle-b -> cycle-c",
    )
  })

  it("expands each aliased action once", () => {
    ability = AbilityBuilder.define((can) => can(["crud", "read", "crud"], "Post"))

    expect(ability.expandActions(["crud", "read", "crud"])).toEqual([
      "crud",
      "read",
      "create",
      "update",
      "delete",
    ])
  })

  it("provides predefined `crud` alias for `create`, `read`, `update` and `delete` actions", () => {
    ability = AbilityBuilder.define((can) => can("crud", "Post"))

    expect(ability.can("crud", "Post")).toBe(true)
    expect(ability.can("create", "Post")).toBe(true)
    expect(ability.can("read", "Post")).toBe(true)
    expect(ability.can("update", "Post")).toBe(true)
    expect(ability.can("delete", "Post")).toBe(true)

    expect(ability.can("any other action", "Post")).toBe(false)
  })

  it("provides `can` and `cannot` methods to check abilities", () => {
    ability = AbilityBuilder.define((can) => can("read", "Post"))

    expect(ability.can("read", "Post")).toBe(true)
    expect(ability.cannot("read", "Post")).toBe(false)
  })

  it("lists all rules", () => {
    ability = AbilityBuilder.define((can, cannot) => {
      can("crud", "all")
      can("learn", "Range")
      cannot("read", "String")
      cannot("read", "Hash")
      cannot("preview", "Array")
    })

    expect(ability.rules).toMatchObject([
      { actions: ["crud"], subject: ["all"] },
      { actions: ["learn"], subject: ["Range"] },
      { actions: ["read"], subject: ["String"], inverted: true },
      { actions: ["read"], subject: ["Hash"], inverted: true },
      { actions: ["preview"], subject: ["Array"], inverted: true },
    ])
  })

  it("allows to specify multiple actions and match any", () => {
    ability = AbilityBuilder.define((can) => can(["read", "update"], "Post"))

    expect(ability.can("read", "Post")).toBe(true)
    expect(ability.can("update", "Post")).toBe(true)
  })

  it("allows to specify multiple subjects and match any", () => {
    ability = AbilityBuilder.define((can) => can("read", ["Post", "User"]))

    expect(ability.can("read", "Post")).toBe(true)
    expect(ability.can("read", "User")).toBe(true)
  })

  it("has no per-field checks (type-checked)", () => {
    ability = AbilityBuilder.define((can) => can("read", "Post"))

    // @ts-expect-error: there is no third `field` argument
    expect(ability.can("read", "Post", "title")).toBe(true)
  })

  it("does not mix up subject/action pairs containing underscores", () => {
    ability = new Ability([{ actions: "b", subject: "A_x" }])

    expect(ability.can("b", "A_x")).toBe(true)
    expect(ability.can("x_b", "A")).toBe(false)
  })

  it("allows to update rules", () => {
    ability = AbilityBuilder.define((can) => can("read", ["Post", "User"]))

    expect(ability.can("read", "Post")).toBe(true)

    ability.update([])

    expect(ability.rules).toEqual([])
    expect(ability.can("read", "Post")).toBe(false)
    expect(ability.can("read", "User")).toBe(false)
  })

  describe("by default", () => {
    // fresh instance per test: the `update` tests below replace its rules and add listeners
    beforeEach(() => {
      ability = AbilityBuilder.define((can, cannot) => {
        can(["read", "update"], "Post")
        can("delete", "Post", { condition: (post) => post.creator === "admin" })
        cannot("publish", "Post")
      })
    })

    it("allows to perform specified actions on target instance", () => {
      expect(ability.can("read", new Post())).toBe(true)
      expect(ability.can("update", new Post())).toBe(true)
    })

    it("allows to perform specified actions on target type", () => {
      expect(ability.can("read", "Post")).toBe(true)
      expect(ability.can("update", "Post")).toBe(true)
    })

    it("disallows to perform unspecified action on target", () => {
      expect(ability.can("archive", "Post")).toBe(false)
      expect(ability.can("archive", new Post())).toBe(false)
    })

    it("disallows to perform action if action or/and target is falsy", () => {
      expect(ability.can("", "Post")).toBe(false)
      expect(ability.can("read", null)).toBe(false)
    })

    it("disallows to perform action on unspecified target type", () => {
      expect(ability.can("read", "User")).toBe(false)
    })

    it("allows to perform action if target type matches at least 1 rule with or without conditions", () => {
      expect(ability.can("delete", "Post")).toBe(true)
    })

    it("allows to perform action if target instance matches conditions", () => {
      expect(ability.can("delete", new Post({ creator: "admin" }))).toBe(true)
    })

    it("disallows to perform action if target instance does not match conditions", () => {
      expect(ability.can("delete", new Post({ creator: "user" }))).toBe(false)
    })

    it("disallows to perform action for inverted rule when checks by subject type", () => {
      expect(ability.can("publish", "Post")).toBe(false)
    })

    describe("`throwUnlessCan` method", () => {
      it("raises forbidden exception on disallowed action", () => {
        expect(() => ability.throwUnlessCan("archive", "Post")).toThrow(ForbiddenError)
      })

      it("does not raise forbidden exception on allowed action", () => {
        expect(() => ability.throwUnlessCan("read", "Post")).not.toThrow(Error)
      })

      it("raises error with context information", () => {
        let error = new Error("No error raised")

        try {
          ability.throwUnlessCan("archive", "Post")
        } catch (abilityError) {
          error = abilityError as ForbiddenError
        }

        expect(error).to.have.property("action").that.equal("archive")
        expect(error).to.have.property("subject").that.equal("Post")
        expect(error).to.have.property("subjectName").that.equal("Post")
      })

      it("raises error with message provided in `reason` field of forbidden rule", () => {
        const NO_CARD_MESSAGE = "No credit card provided"
        const ability = AbilityBuilder.define((_can, cannot) => {
          cannot("update", "Post", { reason: NO_CARD_MESSAGE })
        })

        expect(() => ability.throwUnlessCan("update", "Post")).toThrow(NO_CARD_MESSAGE)
      })
    })

    describe("`update` method", () => {
      let updateHandler: (payload: any) => void

      beforeEach(() => {
        updateHandler = vi.fn() // sinon.spy()
      })

      it('triggers "update" event', () => {
        const rules = [] as Rule[]
        ability.on("update", updateHandler)
        ability.update(rules)

        expect(updateHandler).toHaveBeenCalledWith({ ability, rules })
      })

      it('triggers "updated" event after rules have been updated', () => {
        const rules = [] as Rule[]
        ability.on("updated", updateHandler)
        ability.update(rules)

        expect(updateHandler).toHaveBeenCalledWith({ ability, rules })
      })

      it('allows to remove subscription to "update" event', () => {
        const unsubscribe = ability.on("update", updateHandler)
        unsubscribe()
        ability.update([])

        expect(updateHandler).not.toHaveBeenCalled()
      })

      it("does not remove 2nd subscription when unsubscribe called 2 times", () => {
        const anotherHandler = vi.fn()
        const unsubscribe = ability.on("update", updateHandler)

        ability.on("update", anotherHandler)
        unsubscribe()
        unsubscribe()
        ability.update([])

        expect(updateHandler).not.toHaveBeenCalled()
        expect(anotherHandler).toHaveBeenCalled()
      })

      it('invokes all subscribers even if they are changed during "emit" phase', () => {
        const firstSubscription = setupListenerChangesInListener()
        const secondSubscription = setupListenerChangesInListener()

        ability.update([])

        expect(firstSubscription).toHaveBeenCalled()
        expect(secondSubscription).toHaveBeenCalled()
      })

      function setupListenerChangesInListener() {
        const unsubscribe = vi.fn(
          ability.on("update", function listen() {
            unsubscribe()
            ability.on("update", listen)
          }),
        )

        return unsubscribe
      }
    })
  })

  describe("rule precedence", () => {
    it("checks every rule using logical OR operator (the order matters!)", () => {
      ability = AbilityBuilder.define((can) => {
        can("delete", "Post", { condition: (post) => post.creator === "me" })
        // can('delete', 'Post', { sharedWith: 'me' })
        can("delete", "Post", { condition: (post) => ["me"].includes(post.sharedWith) })
      })

      expect(ability.can("delete", new Post({ creator: "me" }))).toBe(true)
      expect(ability.can("delete", new Post({ creator: "someone" }))).toBe(false)
      expect(ability.can("delete", new Post({ sharedWith: "me" }))).toBe(true)
      expect(ability.can("delete", new Post({ sharedWith: "someone" }))).toBe(false)
    })

    it("checks rules in inverse order", () => {
      ability = AbilityBuilder.define((can, cannot) => {
        can("delete", "Post", { condition: (post) => post.creator === "me" })
        cannot("delete", "Post", { condition: (post) => post.archived === true })
      })

      expect(ability.can("delete", new Post({ creator: "me", archived: true }))).toBe(false)
      expect(ability.can("delete", new Post({ creator: "me" }))).toBe(true)
    })

    it("shadows rule with conditions by the same rule without conditions", () => {
      ability = AbilityBuilder.define((can) => {
        can("crud", "Post")
        can("delete", "Post", { condition: (post) => post.creator === "me" })
      })

      expect(ability.can("delete", new Post({ creator: "someoneelse" }))).toBe(true)
      expect(ability.can("delete", new Post({ creator: "me" }))).toBe(true)
    })

    it("does not shadow rule with conditions by the same rule if the last one is disallowed by `cannot`", () => {
      ability = AbilityBuilder.define((can, cannot) => {
        can("crud", "Post")
        cannot("delete", "Post")
        can("delete", "Post", { condition: (post) => post.creator === "me" })
      })

      expect(ability.can("delete", new Post({ creator: "someoneelse" }))).toBe(false)
      expect(ability.can("delete", new Post({ creator: "me" }))).toBe(true)
    })

    it("shadows inverted rule by regular one", () => {
      ability = AbilityBuilder.define((can, cannot) => {
        cannot("delete", "Post", { condition: (post) => post.creator === "me" })
        can("crud", "Post", { condition: (post) => post.creator === "me" })
      })

      expect(ability.can("delete", new Post({ creator: "me" }))).toBe(true)
      expect(ability.can("delete", new Post({ creator: "someone" }))).toBe(false)
    })

    it("shadows `all` subject rule by specific one", () => {
      ability = AbilityBuilder.define((can, cannot) => {
        can("delete", "all")
        cannot("delete", "Post")
      })

      expect(ability.can("delete", "Post")).toBe(false)
      expect(ability.can("delete", "User")).toBe(true)
    })
  })

  describe("rule conditions", () => {
    it("must be functions: object conditions are rejected when the rule is defined", () => {
      const objectCondition = { state: "draft" } as any

      expect(() =>
        AbilityBuilder.define((can) => can("update", "Post", { condition: objectCondition })),
      ).toThrow(TypeError)
      expect(
        () => new Ability([{ actions: "update", subject: "Post", condition: objectCondition }]),
      ).toThrow(TypeError)
      expect(() => new Rule({ actions: "update", subject: "Post", condition: "x" as any })).toThrow(
        TypeError,
      )
    })

    it("receive records typed from the rule's subject (type-checked)", () => {
      class Comment {
        body = ""
      }

      // as the apps type their helpers: `can: AbilityBuilder["can"]`
      function grantDelete(can: AbilityBuilder["can"]) {
        can("delete", Comment, {
          condition: (comment) => expectTypeOf(comment).toEqualTypeOf<Comment>() ?? true,
        })
      }

      AbilityBuilder.define((can, cannot) => {
        grantDelete(can)
        can("update", Post, {
          condition: (post) => expectTypeOf(post).toEqualTypeOf<Post>() ?? true,
        })
        can("read", [Post, Comment], {
          condition: (record) => expectTypeOf(record).toEqualTypeOf<Post | Comment>() ?? true,
        })
        cannot("publish", Post, {
          condition: (post) => expectTypeOf(post).toEqualTypeOf<Post>() ?? true,
        })
        // subject names carry no type: the record stays `any`
        can("read", "Post", { condition: (record) => expectTypeOf(record).toBeAny() ?? true })

        // @ts-expect-error: Post has no `title`
        can("update", Post, { condition: (post) => post.title === "x" })
      })
    })

    describe("on type-level checks (subject name or class, no record)", () => {
      it("are not evaluated: the condition only ever receives records", () => {
        const condition = vi.fn((post: Post) => post.creator === "me")
        ability = AbilityBuilder.define((can) => can("update", Post, { condition }))

        ability.can("update", "Post")
        ability.can("update", Post)
        ability.can("update", null)
        ability.can("update", new Post({ creator: "me" }))

        expect(condition).toHaveBeenCalledTimes(1)
        expect(condition).toHaveBeenCalledWith(new Post({ creator: "me" }))
      })

      it("count a conditional `can` as allowed, for names and classes alike", () => {
        ability = AbilityBuilder.define((can) => {
          can("update", Post, { condition: (post) => post.creator === "me" })
        })

        expect(ability.can("update", "Post")).toBe(true)
        expect(ability.can("update", Post)).toBe(true)
        expect(ability.can("update", new Post({ creator: "me" }))).toBe(true)
        expect(ability.can("update", new Post({ creator: "someone" }))).toBe(false)
      })

      it("do not let a conditional `cannot` forbid, for names and classes alike", () => {
        ability = AbilityBuilder.define((can, cannot) => {
          can("delete", Post)
          // evaluated against the class itself, this would be `undefined !== "me"`: true
          cannot("delete", Post, { condition: (post) => post.creator !== "me" })
        })

        expect(ability.can("delete", "Post")).toBe(true)
        expect(ability.can("delete", Post)).toBe(true)
        expect(ability.can("delete", new Post({ creator: "me" }))).toBe(true)
        expect(ability.can("delete", new Post({ creator: "someone" }))).toBe(false)
      })

      it("still apply unconditional rules (a later `cannot` wins)", () => {
        ability = AbilityBuilder.define((can, cannot) => {
          can("update", Post, { condition: (post) => post.creator === "me" })
          cannot("update", Post)
        })

        expect(ability.can("update", Post)).toBe(false)
        expect(ability.can("update", new Post({ creator: "me" }))).toBe(false)
      })
    })

    it("explains how to migrate an object condition", () => {
      expect(() =>
        AbilityBuilder.define((can) =>
          can(["update", "submit"], "Post", { condition: { state: "draft" } as any }),
        ),
      ).toThrow(
        'rule condition must be a function `(record) => boolean`, got an object, in rule can(["update","submit"], ["Post"])',
      )
    })

    it("allows to use equality conditions", () => {
      ability = AbilityBuilder.define((can) => {
        can("read", "Post", { condition: (post) => post.creator === "me" })
      })

      expect(ability.can("read", new Post({ creator: "me" }))).toBe(true)
      expect(ability.can("read", new Post({ creator: "someoneelse" }))).toBe(false)
    })

    it("allows to use dynamic conditions", () => {
      ability = AbilityBuilder.define((can, cannot) => {
        can("read", "Post", { condition: (post) => ["me", "you"].includes(post.creator) })
        cannot("read", "Post", { condition: (post) => post.private })
        // can('edit', 'Post', ['title', 'content'], { published: false })
      })

      expect(ability.can("read", new Post({ creator: "me" }))).toBe(true)
      expect(ability.can("read", new Post({ creator: "someoneelse" }))).toBe(false)
      expect(ability.can("read", new Post({ private: true }))).toBe(false)

      // expect(ability.can('edit', new Post({ private: true, published: false }), 'title')).toBe(true)
      // expect(ability.can('edit', new Post({ private: true, published: true }), 'title')).toBe(false)
    })
  })
})

describe("AbilityBuilder", () => {
  it("builds complete rules (condition, reason and inversion set at construction)", () => {
    const ability = AbilityBuilder.define((can, cannot) => {
      can("update", "Post", { condition: (post) => post.creator == "me" })
      cannot("delete", "Post", { reason: "locked" })
    })
    const [update, del] = ability.rules as Rule[]

    expect(update).toBeInstanceOf(Rule)
    expect(update.matches(new Post({ creator: "me" }))).toBe(true)
    expect(update.matches(new Post({ creator: "someone" }))).toBe(false)
    expect(del).toMatchObject({ inverted: true, reason: "locked" })
  })

  it("uses the `subjectName` option for rules too, not only for checks", () => {
    class Doc {
      static type = "document"
    }
    const subjectName = (subject: any) =>
      typeof subject == "string" ? subject : (subject.type ?? subject.constructor.type)

    const ability = AbilityBuilder.define((can) => can("read", Doc), { subjectName })

    expect(ability.can("read", new Doc())).toBe(true)
    expect(ability.can("read", "document")).toBe(true)
  })

  it("rejects empty lists of actions or subjects", () => {
    expect(() => AbilityBuilder.define((can) => can([], "Post"))).toThrow(TypeError)
    expect(() => AbilityBuilder.define((can) => can("read", []))).toThrow(TypeError)
  })

  it("does not write to the console while defining rules", () => {
    const spies = (["log", "info", "debug", "warn", "error"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    )

    AbilityBuilder.define((can, cannot) => {
      can("read", "Post")
      can("update", "Post", { condition: (post) => post.creator == "me" })
      cannot("delete", "Post", { reason: "nope" })
    })

    for (const spy of spies) expect(spy).not.toHaveBeenCalled()
  })
})

describe("ForbiddenError", () => {
  const options = { action: "archive", subject: "Post", subjectName: "Post" }

  it("is named ForbiddenError", () => {
    const error = new ForbiddenError(null, options)

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe("ForbiddenError")
    expect(String(error)).toBe('ForbiddenError: Cannot execute "archive" on "Post"')
    expect(error.stack).toMatch(/^ForbiddenError: /)
  })

  it("keeps its name when a minifier renames the class", () => {
    const descriptor = Object.getOwnPropertyDescriptor(ForbiddenError, "name")!
    Object.defineProperty(ForbiddenError, "name", { value: "N" })

    try {
      expect(new ForbiddenError(null, options).name).toBe("ForbiddenError")
    } finally {
      Object.defineProperty(ForbiddenError, "name", descriptor)
    }
  })

  it("uses the given message when present", () => {
    expect(new ForbiddenError("No credit card provided", options).message).toBe(
      "No credit card provided",
    )
  })
})
