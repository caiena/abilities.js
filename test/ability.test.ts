import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from "vite-plus/test"
import {
  AbilityBuilder,
  ForbiddenError,
  Ability,
  Rule,
  getSubjectName,
  type RuleParams,
} from "../lib/index.ts"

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

  it("rejects anything but a list of rules in `update`", () => {
    ability = new Ability([])

    expect(() => ability.update(undefined as any)).toThrow(TypeError)
  })

  it("prefixes every error it throws with [abilities]", () => {
    const misuses = [
      () => Ability.addAlias("manage", "read"),
      () => Ability.addAlias("loop", "loop"),
      () => new Ability([], { aliases: { ping: "pong", pong: "ping" } }),
      () => new Ability([]).update(null as any),
      () => AbilityBuilder.define((can) => can([], "Post")),
      () => AbilityBuilder.define((can) => can("read", [])),
      () => AbilityBuilder.define((can) => can("read", "Post", { condition: {} as any })),
    ]

    for (const misuse of misuses) expect(misuse).toThrow(/^\[abilities\] /)
  })

  it("exposes only its checking API", () => {
    expect(Object.getOwnPropertyNames(Ability.prototype).sort()).toEqual([
      "can",
      "cannot",
      "constructor",
      "relevantRuleFor",
      "rules",
      "throwUnlessCan",
      "update",
    ])

    // @ts-expect-error: the RuleType option was removed in 0.3.0
    expect(() => new Ability([], { RuleType: Rule })).not.toThrow()
  })

  it("does not let callers change its rules through `rules`", () => {
    ability = AbilityBuilder.define((can) => can("read", "Post"))
    ;(ability.rules as RuleParams[]).length = 0

    expect(ability.rules).toHaveLength(1)
    expect(ability.can("read", "Post")).toBe(true)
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

  it("has no event API (type-checked)", () => {
    ability = new Ability([])

    // @ts-expect-error: events were removed in 0.3.0
    expect(ability.on).toBeUndefined()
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
  })

  describe("rule precedence", () => {
    it("lets a later `manage`/`all` rule override an earlier specific one, and vice versa", () => {
      ability = AbilityBuilder.define((can, cannot) => {
        cannot("delete", "Post")
        can("manage", "all")
        cannot("publish", "Post")
      })

      expect(ability.can("delete", "Post")).toBe(true)
      expect(ability.can("publish", "Post")).toBe(false)
      expect(ability.can("publish", "User")).toBe(true)
    })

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

describe("subject class inheritance", () => {
  class Work {
    title = ""
  }
  class Album extends Work {
    tracks = 0
  }
  class Film extends Work {}

  it("applies rules on a class to its subclasses, for classes and records", () => {
    const ability = AbilityBuilder.define((can) => can("read", Work))

    expect(ability.can("read", Album)).toBe(true)
    expect(ability.can("read", new Album())).toBe(true)
    expect(ability.can("read", Work)).toBe(true)
  })

  it("does not apply rules on a subclass to its parent or siblings", () => {
    const ability = AbilityBuilder.define((can) => can("read", Album))

    expect(ability.can("read", Work)).toBe(false)
    expect(ability.can("read", Film)).toBe(false)
  })

  it("keeps definition order as precedence (a later subclass rule overrides)", () => {
    const ability = AbilityBuilder.define((can, cannot) => {
      can("read", Work)
      cannot("read", Album)
    })

    expect(ability.can("read", new Album())).toBe(false)
    expect(ability.can("read", new Film())).toBe(true)

    const reversed = AbilityBuilder.define((can, cannot) => {
      cannot("read", Album)
      can("read", Work)
    })

    expect(reversed.can("read", new Album())).toBe(true)
  })

  it("evaluates a base-class condition against subclass records", () => {
    const ability = AbilityBuilder.define((can) => {
      can("update", Work, { condition: (work) => work.title === "draft" })
    })

    expect(ability.can("update", new Album())).toBe(false)
    expect(ability.can("update", Object.assign(new Album(), { title: "draft" }))).toBe(true)
  })

  it("names each class in the chain by its own modelName, or its class name", () => {
    class Item {
      static modelName = "storage.Item"
    }
    class Video extends Item {
      static modelName = "storage.Video"
    }
    class Clip extends Video {} // named "Clip": an inherited plain modelName is the parent's

    const ability = AbilityBuilder.define((can) => can("show", "storage.Item"))

    expect(ability.can("show", Video)).toBe(true)
    expect(ability.can("show", new Clip())).toBe(true)
  })

  it("uses the `subjectName` option for every class in the chain", () => {
    class Doc {
      static type = "document"
    }
    class Memo extends Doc {
      static type = "memo"
    }
    const subjectName = (subject: any) =>
      typeof subject == "string" ? subject : (subject.type ?? subject.constructor.type)

    const ability = AbilityBuilder.define((can) => can("read", Doc), { subjectName })

    expect(ability.can("read", Memo)).toBe(true)
    expect(ability.can("read", new Memo())).toBe(true)
  })

  it("does not know the hierarchy of subject names (strings)", () => {
    const ability = AbilityBuilder.define((can) => can("read", Work))

    expect(ability.can("read", "Album")).toBe(false)
  })

  it("reports the subject's own name in ForbiddenError", () => {
    const ability = AbilityBuilder.define((_can, cannot) => cannot("delete", Work))

    expect(() => ability.throwUnlessCan("delete", new Album())).toThrow(
      'Cannot execute "delete" on "Album"',
    )
  })
})

describe("subject names", () => {
  it("does not name a subclass after a static name inherited from its parent", () => {
    class Video {
      static modelName = "storage.Video"
    }
    class Clip extends Video {}

    const ability = AbilityBuilder.define((can) => can("delete", Clip))

    expect(ability.can("delete", new Clip())).toBe(true)
    expect(ability.can("delete", new Video())).toBe(false)
    expect(ability.can("delete", "storage.Video")).toBe(false)
  })

  it("uses static names computed by a getter, for each subclass", () => {
    class Model {
      static get modelName() {
        return `app.${this.name}`
      }
    }
    class Item extends Model {}

    const ability = AbilityBuilder.define((can) => can("show", Item))

    expect(ability.can("show", "app.Item")).toBe(true)
    expect(ability.can("show", new Item())).toBe(true)
    expect(ability.can("show", new Model())).toBe(false)
  })

  it("ignores blank static names", () => {
    class Post {
      static modelName = ""
    }

    const ability = AbilityBuilder.define((can) => can("read", Post))

    expect(ability.can("read", "Post")).toBe(true)
  })

  it("names a class by its static `className` when it has no `modelName`", () => {
    class Invoice {
      static className = "billing.Invoice"
    }

    const ability = AbilityBuilder.define((can) => can("pay", Invoice))

    expect(ability.can("pay", "billing.Invoice")).toBe(true)
    expect(ability.can("pay", new Invoice())).toBe(true)
  })

  it("keeps a `className` when a minifier renames the class", () => {
    class Invoice {
      static className = "Invoice"
    }
    Object.defineProperty(Invoice, "name", { value: "e" })

    const ability = AbilityBuilder.define((can) => can("pay", "Invoice"))

    expect(ability.can("pay", new Invoice())).toBe(true)
  })

  it("prefers `modelName` over `className`, and ignores an inherited `className`", () => {
    class Both {
      static modelName = "model"
      static className = "class"
    }
    class Named {
      static className = "Named"
    }
    class Unnamed extends Named {}

    const ability = AbilityBuilder.define((can) => {
      can("read", "model")
      can("read", "Unnamed")
    })

    expect(ability.can("read", Both)).toBe(true)
    expect(ability.can("read", Unnamed)).toBe(true)
    expect(ability.can("read", Named)).toBe(false)
  })

  it("rejects rules on two different classes with the same name", () => {
    const entries = { Event: class Event {} }
    const cms = { Event: class Event {} }

    expect(() =>
      AbilityBuilder.define((can) => {
        can("update", entries.Event)
        can("read", cms.Event)
      }),
    ).toThrow(
      '[abilities] Two different classes are named "Event": give them distinct static className (or modelName) values',
    )
  })

  it("accepts the same class twice, a class and a subject name, and renamed classes", () => {
    class Event {}
    const cms = {
      Event: class Event {
        static className = "cms.Event"
      },
    }

    expect(() =>
      AbilityBuilder.define((can) => {
        can("update", Event)
        can("read", [Event, "Event"])
        can("read", cms.Event)
      }),
    ).not.toThrow()
  })

  it("does not fail on records without a class", () => {
    const ability = AbilityBuilder.define((can) => can("read", "all"))

    expect(ability.can("read", Object.create(null))).toBe(true)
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

describe("getSubjectName", () => {
  it("names subjects the way rules and checks do", () => {
    class Post {}
    class Invoice {
      static className = "billing.Invoice"
    }
    class Item {
      static modelName = "storage.Item"
      static className = "ignored"
    }
    class Video {
      static modelName = "storage.Video"
    }
    class Clip extends Video {}

    expect(getSubjectName("Post")).toBe("Post")
    expect(getSubjectName(Post)).toBe("Post")
    expect(getSubjectName(new Post())).toBe("Post")
    expect(getSubjectName(Invoice)).toBe("billing.Invoice")
    expect(getSubjectName(new Item())).toBe("storage.Item")
    expect(getSubjectName(Clip)).toBe("Clip") // an inherited plain static name names the parent
  })

  it("has no name for subjects without one", () => {
    expect(getSubjectName(null)).toBeUndefined()
    expect(getSubjectName(undefined)).toBeUndefined()
    expect(getSubjectName(Object.create(null))).toBeUndefined()
    expectTypeOf(getSubjectName).returns.toEqualTypeOf<string | undefined>()
  })

  it("finds classes sharing a name (e.g. in an app's test of its subject classes)", () => {
    const a = { Location: class Location {} }
    const b = { Location: class Location {} }
    const classes = [a.Location, b.Location, class Post {}]

    const byName = new Map<string | undefined, Function[]>()
    for (const Type of classes) {
      const name = getSubjectName(Type)
      byName.set(name, [...(byName.get(name) ?? []), Type])
    }
    const clashes = [...byName].filter(([, list]) => list.length > 1).map(([name]) => name)

    expect(clashes).toEqual(["Location"])
  })
})
