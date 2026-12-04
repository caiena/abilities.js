# @caiena/abilities

Control actions over resources: define **what** a user **can** do, then check it anywhere —
in views, route guards or services.

```ts
import { AbilityBuilder } from "@caiena/abilities"

const ability = AbilityBuilder.define((can, cannot) => {
  can("read", "all")
  can(["update", "destroy"], Post, { condition: (post) => post.authorId === user.id })
  cannot("destroy", Post, { condition: (post) => post.published, reason: "Post is published" })
})

ability.can("read", Post) // true
ability.can("update", post) // true when `post.authorId === user.id`
```

ESM only, with TypeScript types included. No runtime dependencies.

## Install

```sh
npm install @caiena/abilities
```

## Usage

### Defining rules

`AbilityBuilder.define(fn, options?)` calls `fn(can, cannot)` and returns an `Ability`.

```ts
can(actions, subjects, { condition?, reason? })
cannot(actions, subjects, { condition?, reason? })
```

- **actions**: an action name or a non-empty list of them. `"manage"` means _any action_.
- **subjects**: a subject name, a class, or a non-empty list of them. `"all"` means _any subject_.
- **condition**: a predicate on the record being checked (see [Conditions](#conditions)).
- **reason**: a message for the `ForbiddenError` raised by `throwUnlessCan`.

**Later rules take precedence** over earlier ones:

```ts
const ability = AbilityBuilder.define((can, cannot) => {
  can("manage", "all")
  cannot("destroy", Account)
})

ability.can("update", Account) // true
ability.can("destroy", Account) // false
```

### Checking

```ts
ability.can("update", post) // boolean
ability.cannot("update", post) // !can
ability.throwUnlessCan("update", post) // throws ForbiddenError
```

You can check against:

- a **record** (`post`): its conditions are evaluated;
- a **class** (`Post`) or **subject name** (`"Post"`): a _type-level_ check — "can this user ever do
  this to a Post?", e.g. to show a button or guard a route before any record is loaded.

> [!WARNING]
> A type-level check is a gate, not the decision: with a conditional `can`, it answers `true`
> because _some_ records may be allowed (see [Conditions](#conditions)). Check again with the record
> once it is loaded.

### Subjects

Rules match subjects **by name**. A subject is named after:

| subject                | name                                                                     |
| ---------------------- | ------------------------------------------------------------------------ |
| a string, `"Post"`     | the string itself                                                        |
| a class, `Post`        | its static `modelName`, else its static `className`, else its class name |
| a record, `new Post()` | the name of its class (as above)                                         |

```ts
class Invoice {
  static className = "billing.Invoice"
}
```

> [!TIP]
> Give classes used as subjects a static `className` (or `modelName`, the convention of Caiena's
> model libraries), distinct across the app — think of it as Ruby's fully qualified constant name
> (`Billing::Invoice`). Class names are neither unique (two modules may export an `Event`) nor
> stable: minifiers rename classes unpredictably (a production build may see `"e"`).

- A static name counts only when the class defines it itself, or when a getter computes it
  (`static get modelName() { return this.name }` names each subclass). A plain value inherited
  from a parent class names the parent, not the subclass.
- Defining rules on two different classes with the same name throws an error (they would
  silently share rules): give them distinct `className`s. This is checked per ability (or role),
  for the classes rules are defined on.

The check above does not see a class that is only ever _checked_: if `sys.Event` is also named
`"Event"`, `ability.can("export", sys.Event)` matches the rules on your other `Event` (and on its
subclasses too). To catch those, test that the classes your app uses as subjects have distinct
names, with `getSubjectName`, the naming rules and checks use:

```ts
import { getSubjectName } from "@caiena/abilities"

it("gives every subject class a distinct name", () => {
  const classes = [...allModelClasses, ...otherSubjectClasses]
  const byName = new Map<string | undefined, Function[]>()

  for (const Type of classes) {
    const name = getSubjectName(Type)
    byName.set(name, [...(byName.get(name) ?? []), Type])
  }

  const clashes = [...byName].filter(([, list]) => list.length > 1).map(([name]) => name)
  expect(clashes).toEqual([])
})
```

(With a custom `subjectName` option, test with that function instead.)

**Rules on a class apply to its subclasses**, like in CanCanCan: for a class or a record, the
subject's own name is looked up, then each ancestor class's.

```ts
class Work {}
class Album extends Work {}

const ability = AbilityBuilder.define((can, cannot) => {
  can("read", Work)
  cannot("delete", Album)
})

ability.can("read", new Album()) // true: a rule on Work
ability.can("read", "Album") // false: subject names (strings) have no hierarchy
```

Precedence is still definition order: a later rule on a subclass overrides an earlier one on its
parent, and vice versa.

A custom naming function can be given with the `subjectName` option, used for both rules and checks:

```ts
const ability = AbilityBuilder.define(defineRules, {
  subjectName: (subject) => (typeof subject === "string" ? subject : subject.type),
})
```

### Conditions

A condition is a function receiving the **record** being checked, typed after the rule's subject:

```ts
can("update", Post, { condition: (post) => post.authorId === user.id })
//                                 ^? Post

can("read", [Post, Comment], { condition: (record) => !record.hidden })
//                                         ^? Post | Comment
```

Conditions are evaluated **against records only**. A type-level check (a class or a subject name)
has no record to evaluate, so a condition never receives a class:

| rule                                  | `can(action, Post)` / `can(action, "Post")` | `can(action, post)`            |
| ------------------------------------- | ------------------------------------------- | ------------------------------ |
| `can(action, Post)`                   | allowed                                     | allowed                        |
| `can(action, Post, { condition })`    | allowed _(for some records)_                | allowed if `condition(post)`   |
| `cannot(action, Post, { condition })` | not forbidden _(only some records)_         | forbidden if `condition(post)` |
| `cannot(action, Post)`                | forbidden                                   | forbidden                      |

> [!IMPORTANT]
> Since 0.3.0 conditions must be functions. Object conditions (`{ condition: { state: "draft" } }`)
> throw a `TypeError` when the rule is defined — write them as
> `{ condition: (record) => record.state === "draft" }`. See the [changelog](CHANGELOG.md).

### Aliases

Aliases group actions. `crud` is built in (`create`, `read`, `update`, `delete`):

```ts
can("crud", Post)
ability.can("delete", Post) // true
```

Add aliases to a single ability with the `aliases` option:

```ts
const ability = AbilityBuilder.define(defineRules, {
  aliases: { moderate: ["hide", "pin"] },
})
```

or globally, for every ability created **afterwards**, with `Ability.addAlias`:

```ts
Ability.addAlias("moderate", ["hide", "pin"])
```

Aliases can nest, but cannot include `manage`, alias an action to itself or form a cycle — those
throw an error.

### Errors

`throwUnlessCan` throws a `ForbiddenError` carrying the check's context, and the rule's `reason` as
its message when there is one:

```ts
import { ForbiddenError } from "@caiena/abilities"

try {
  ability.throwUnlessCan("destroy", post)
} catch (error) {
  if (error instanceof ForbiddenError) {
    error.message // "Post is published", or 'Cannot execute "destroy" on "Post"'
    error.action // "destroy"
    error.subject // post
    error.subjectName // "Post"
  }
}
```

### Roles

A user with several roles gets the abilities of all of them. Each role is a `Role` subclass, named
by a static `roleName` (as in the user's roles) and building its rules for a user:

```ts
import { Role } from "@caiena/abilities"

class AdminRole extends Role {
  static readonly roleName = "admin"

  static override build(user: User) {
    return this.define((can) => can("manage", "all"))
  }
}

class AuthorRole extends Role {
  static readonly roleName = "author"

  static override build(user: User) {
    return this.define((can, cannot) => {
      can("read", Post)
      can("update", Post, { condition: (post) => post.authorId === user.id })
      cannot("delete", Post, { reason: "Authors cannot delete posts" })
    })
  }
}

Role.$registry.register(AdminRole, AuthorRole)

const ability = Role.abilityFor(user, ["author", "reviewer"])
ability.can("update", post) // allowed if any of the roles allows it
ability.roleNames // ["author"]: unknown names ("reviewer") are skipped
```

- **Roles are independent**: a role's `cannot` restricts only that role's own `can`s; another role
  may still allow the action. A user gets the union of their roles, conditions included: a role's
  unconditional `can` allows what another role allows only under a condition.
- `abilityFor(user, roleNames, { buildOptions, onUnknownRole })` passes `buildOptions` to each
  role's `build(user, buildOptions)`, and calls `onUnknownRole(name)` for names with no registered
  role.
- `throwUnlessCan` throws the denial of the first role giving a `reason`.
- `Role.$registry` is a default registry shared by every subclass. An app's base role can have its
  own, typed after it (to look up app-specific role metadata):

  ```ts
  class AppRole extends Role {
    static readonly registry = new RoleRegistry<typeof AppRole>()
    static override get $registry() {
      return this.registry
    }

    static get homePage(): string {
      return "/"
    }
  }

  AppRole.$registry.lookup("author")?.homePage
  ```

Both `Ability` and the combined ability implement `AbilityLike` (`can`, `cannot`,
`throwUnlessCan`).

#### Registering roles with hot reload

Register every role in one module, and clear the registry first:

```ts
// roles/index.ts
import { AppRole } from "./app-role"
import { AdminRole } from "./admin-role"
import { AuthorRole } from "./author-role"

AppRole.$registry.clear()
AppRole.$registry.register(AdminRole, AuthorRole)
```

With hot module replacement (Vite's dev server, for one), editing a role file evaluates it again:
a new class with the same `roleName`. The registry, defined in a module that was not reloaded,
still holds the old class, and `register` refuses two classes for one name
(`Role "author" is already registered`). Clearing it first registers the new classes cleanly. An
app's own registry (above) keeps this to the app's roles, rather than the default `Role.$registry`
shared with any other code.

#### Building the ability once per user

`abilityFor` builds every role's rules for the user given: conditions see that user. Build it once
per user and reuse it for every check, and build it again whenever the user or their roles change —
including a login without a logout in between, or the ability goes on answering for the previous
user:

```ts
import type { CombinedAbility } from "@caiena/abilities"

let cached: { key: string; ability: CombinedAbility } | undefined

function abilityFor(user: User, roleNames: string[]): CombinedAbility {
  // the user's fields the rules read, and the user's roles
  const key = JSON.stringify([user.id, user.accessLevel, [...roleNames].sort()])

  if (cached?.key !== key) {
    const ability = AppRole.abilityFor(user, roleNames, {
      onUnknownRole: (name) => console.warn(`Unknown role "${name}"`),
    })
    cached = { key, ability }
  }

  return cached.ability
}
```

Forget the cached ability on logout. Caching also keeps `onUnknownRole` to one call per build,
rather than one per check.

### Updating rules

`ability.update(rules)` replaces the rules of an existing ability.

`new Ability(rules, options?)` builds an ability from rules directly — `Rule` instances or plain
`{ actions, subject, condition?, inverted?, reason? }` objects.

## Development

Requires Node.js 26 (LTS) and npm, pinned in `.tool-versions` / `package.json` (`devEngines`):

```sh
asdf install   # Node.js version from .tool-versions
npm install
```

| command              | what it does                                       |
| -------------------- | -------------------------------------------------- |
| `npm test`           | run the tests (`vp test`)                          |
| `npm run test:watch` | run the tests in watch mode                        |
| `npm run check`      | lint and type check (`vp check`)                   |
| `npm run check:fix`  | apply lint fixes                                   |
| `npm run build`      | build `dist/` and validate the package (`vp pack`) |
| `npm run dev`        | rebuild `dist/` on changes (`vp pack --watch`)     |
| `npm run verify`     | everything above, as before a commit or a release  |
| `npm run release`    | `verify`, then pack the tarball to publish         |

The toolchain is [Vite+](https://viteplus.dev) (`vp`): Vitest for tests, Oxfmt and Oxlint for
format and lint, [tsrs](https://github.com/oxc-project/tsrs) for type checks (TypeScript 7, beta)
and tsdown for the library build. All of it is configured in `vite.config.ts`.

There is no automatic formatting: `vp check` skips the format step (`check.fmt: false`), and the
style (double quotes, no semicolons) is written by hand, following the existing code. Do not run
`vp fmt` over the repository.

Source code lives in `lib/`, tests in `test/` (`*.test.ts`). Releasing: [doc/RELEASING.md](doc/RELEASING.md).
Design decisions and known risks: [doc/decision-log.md](doc/decision-log.md).

## License

[MIT](LICENSE)
