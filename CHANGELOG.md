# Changelog

## 0.3.0 (unreleased)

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
- A condition receives the record only (an unused second `fields` argument was declared, never
  passed).
- `can([], …)` and `can(…, [])` (empty lists of actions or subjects) throw a `TypeError`.
- `ForbiddenError`: the `options` argument is required, and `subject` is typed `unknown`.
- Package: only an `exports` map is defined (entry `dist/index.mjs`, types `dist/index.d.mts`), so
  deep imports (`@caiena/abilities/dist/…`) are no longer allowed, and TypeScript projects need
  `moduleResolution` `bundler`, `node16` or `nodenext`. The build is now unminified ESM: bundlers minify it
  in the apps that use it.

### Added

- Condition records are typed after the rule's subject: `can("update", Post, { condition: (post) => … })`
  types `post` as `Post`; several classes give a union.
- `aliases` option, for aliases of a single ability: `new Ability(rules, { aliases })`,
  `AbilityBuilder.define(fn, { aliases })`.
- `AbilityBuilder.extract({ subjectName })`.
- Exported types: `RuleParams`, `RuleOptions`, `RecordOf`, `Condition`, `ConstructorOptions`,
  `SubjectNameFn`, `AbilityEvent`, `AbilityEventPayload`, `AbilityEventHandler`,
  `ForbiddenErrorOptions`.

### Fixed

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
- `ConstructorOptions` types: `RuleType` was typed as a `Rule` instance, and all options were
  required.

### Tooling

- Node.js 26 (LTS) and npm, enforced with `devEngines`.
- [Vite+](https://viteplus.dev) 1.8 (Vite 8 / Rolldown, Vitest 5, Oxlint, Oxfmt, tsdown) and
  TypeScript 7, type checked by tsrs (beta).
- Project structure from the `vp create vite:library` template (pre-commit hook running
  `vp check --fix` on staged files). Type declarations generated with tsgo; the package is validated with
  publint and arethetypeswrong on every build.

## 0.2.0-alpha.1

TypeScript rewrite. Its history, and the step-by-step history of 0.3.0, live in the `next` branch;
earlier versions in `master`.
