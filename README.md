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

### Subjects

A subject is named after:

| subject                | name                                           |
| ---------------------- | ---------------------------------------------- |
| a string, `"Post"`     | the string itself                              |
| a class, `Post`        | its static `modelName`, or else the class name |
| a record, `new Post()` | the name of its class (as above)               |

```ts
class Post {
  static modelName = "Post"
}
```

> [!TIP]
> Declare a static `modelName` in your models: minifiers rename classes, so production builds
> would otherwise see names like `"e"` (in `ForbiddenError#subjectName`, for instance).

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

### Updating rules

`ability.update(rules)` replaces the rules of an existing ability (e.g. after the user's roles
change), emitting `"update"` before and `"updated"` after:

```ts
const { can, rules } = AbilityBuilder.extract()
can("read", Post)

const unsubscribe = ability.on("updated", ({ ability, rules }) => refreshMenu())
ability.update(rules)
unsubscribe()
```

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
| `npm run check`      | format check, lint and type check (`vp check`)     |
| `npm run check:fix`  | format and apply lint fixes                        |
| `npm run build`      | build `dist/` and validate the package (`vp pack`) |
| `npm run dev`        | rebuild `dist/` on changes (`vp pack --watch`)     |

The toolchain is [Vite+](https://viteplus.dev) (`vp`): Vitest for tests, Oxfmt and Oxlint for
format and lint, [tsrs](https://github.com/oxc-project/tsrs) for type checks (TypeScript 7, beta)
and tsdown for the library build. All of it is configured in `vite.config.ts`.

Source code lives in `lib/`, tests in `test/` (`*.test.ts`).

### Pre-commit hook

`npm install` sets up a Git pre-commit hook (`.vite-hooks/pre-commit`, through the `prepare`
script): each commit runs `vp check --fix` on the staged files, formatting them and applying lint
fixes, and is blocked if errors remain (e.g. type errors).

To skip it once, `VP_GIT_HOOKS=0 git commit ...`; to turn it off in your clone,
`npx vp hooks disable` (`npx vp hooks enable` turns it back on).

## License

[MIT](LICENSE)
