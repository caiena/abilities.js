# Changelog

## 0.3.0-beta.2

### Added

- `getSubjectName(subject)`: the name rules and checks know a subject by (`modelName`, else
  `className`, else the class name), for an app to test that its subject classes have distinct
  names (see README, Subjects).

### Changed

- Types: `getSubjectName` and custom `subjectName` functions return `string | undefined`, and so
  does `ForbiddenError#subjectName`. `undefined` is what they already gave, at runtime, for subjects
  without a name (`null`, a record without a class).

### Documentation

- README, Roles: registering roles with hot reload (clear the registry first), and building the
  ability once per user (rebuild when the user or their roles change).

## 0.3.0-beta.1

First pre-release of 0.3.0 (npm dist-tag `beta`): a rework of the API, with roles, subject
inheritance and function-only conditions. Install it with `npm install --save-exact @caiena/abilities@0.3.0-beta.1`.

### Breaking changes

- **Conditions must be functions.** Object conditions throw a `TypeError` when the rule is defined.
  They only supported shallow, strict equality, which a function expresses directly:

  ```ts
  // before
  can("update", Post, { condition: { state: "draft" } })
  // after
  can("update", Post, { condition: (post) => post.state === "draft" })
  ```

- **Checks against a class are type-level checks**, like checks against a subject name always were.
  Conditions are evaluated against records only; for `can(action, Post)`, a conditional `can` counts
  as allowed and a conditional `cannot` does not forbid. Before, the condition was called with the
  class itself as the record, so `can(action, Post)` could return the opposite of
  `can(action, "Post")`. Helpers that guarded conditions against class subjects (such as
  `typeof subject == "function" ? … : …`) keep working but are no longer needed.
- **Rules on two different classes with the same name throw** when defined (they would share
  rules): give them distinct static `className` (or `modelName`) values.
- **Rules on a class apply to its subclasses** (like CanCanCan): `can("read", Work)` now also allows
  `can("read", new Album())` for `class Album extends Work`. Review rules on base classes. Subjects
  still match by name, so classes sharing a name (no distinct static `modelName`) share rules, now
  including their subclasses.
- **Per-field rules are removed**: `can`, `cannot`, `throwUnlessCan` and `relevantRuleFor` take
  `(action, subject)` only; `Rule#fields`, `Rule#isRelevantFor`, `RuleParams.fields` and
  `ForbiddenError#field` are gone (no builder API could define fields).
- **Events are removed**: `ability.on("update" | "updated")`, `emit` and their types.
- **Smaller `Ability` API**: `can`, `cannot`, `throwUnlessCan`, `relevantRuleFor`, `update`, `rules`
  and the static `addAlias`. `buildIndexFor`, `expandActions`, `possibleRulesFor`, `mergeRulesFor`
  and `rulesFor` are private or gone, as is the `RuleType` option; `rules` returns a read-only
  copy.
- `update()` throws a `TypeError` for anything but an array (it silently did nothing), and every
  error thrown by the library starts with `[abilities]`.
- Renamed types: `ConstructorOptions` -> `AbilityOptions`, `ConditionFn` -> `Condition`.
- A condition receives the record only (an unused second `fields` argument was declared, never
  passed).
- `can([], …)` and `can(…, [])` (empty lists of actions or subjects) throw a `TypeError`.
- `ForbiddenError`: the `options` argument is required, and `subject` is typed `unknown`.
- Package: only an `exports` map is defined (entry `dist/index.mjs`, types `dist/index.d.mts`), so
  deep imports (`@caiena/abilities/dist/…`) are no longer allowed, and TypeScript projects need
  `moduleResolution` `bundler`, `node16` or `nodenext`. The build is now unminified ESM: bundlers minify it
  in the apps that use it.

### Added

- Subject classes can be named by a static `className` (after `modelName`, before the class name):
  an explicit name for any class, which minifiers do not rename.
- **Roles**: `Role` (an `Ability` per role, with a static `roleName` and `build(user, options)`),
  `RoleRegistry` (`register`, `lookup`, `has`, `roleNames`, `clear`), the default `Role.$registry`,
  and `abilityFor(user, roleNames)`, returning a `CombinedAbility` that allows what any role allows
  (unknown role names are skipped). `AbilityLike` is the interface both abilities implement.
- Condition records are typed after the rule's subject: `can("update", Post, { condition: (post) => … })`
  types `post` as `Post`; several classes give a union.
- `aliases` option, for aliases of a single ability: `new Ability(rules, { aliases })`,
  `AbilityBuilder.define(fn, { aliases })`.
- `AbilityBuilder.extract({ subjectName })`.
- Exported types: `RuleParams`, `RuleOptions`, `RecordOf`, `Condition`, `DefineFn`,
  `AbilityOptions`, `SubjectNameFn`, `AbilityLike`, `RoleClass`, `AbilityForOptions`,
  `ForbiddenErrorOptions`.

### Fixed

- A subclass without its own static `modelName` was named after its parent's, so rules defined on
  the subclass also applied to the parent. Only names defined by the class itself (or computed by a
  getter) count now.
- Checking a record without a class (`Object.create(null)`) threw.
- A debug `console.log("options", …)` ran for every `can`/`cannot` call while defining rules.
- `ForbiddenError#name` was `"Error"` outside V8, and the minified class name (e.g. `"N"`) in
  minified builds; it is now always `"ForbiddenError"`.
- Aliases forming a cycle (`a -> b -> a`) made building any ability using them loop forever; they
  are now rejected by `Ability.addAlias`, naming the cycle.
- Subject/action pairs containing underscores could share a cache entry (`"A_x"`/`"b"` and
  `"A"`/`"x_b"`), returning another pair's result.
- Rules created by `AbilityBuilder` (as exposed by `ability.rules` or `AbilityBuilder.extract()`)
  ignored their condition in `rule.matches(record)`.
- `AbilityBuilder.define(fn, { subjectName })` used the custom naming for checks but not for rules,
  so they never matched.
- The ability options were all required at the type level.

### Tooling

- Node.js 26 (LTS) and npm, enforced with `devEngines`.
- [Vite+](https://viteplus.dev) 1.8 (Vite 8 / Rolldown, Vitest 5, Oxlint, Oxfmt, tsdown) and
  TypeScript 7, type checked by tsrs (beta).
- Project structure from the `vp create vite:library` template. Type declarations generated with tsgo; the package is validated with
  publint and arethetypeswrong on every build.
- Release process in `doc/RELEASING.md`; `prepublishOnly` refuses to publish a pre-release on the
  `latest` dist-tag.

## 0.2.0-alpha.1

TypeScript rewrite. Its history lives in the `next` branch; earlier versions in `master`.
