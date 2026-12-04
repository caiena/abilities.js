<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

# @caiena/abilities

Authorization library (define what users can do, check it anywhere), used by Caiena's Vue apps in
the browser. TypeScript, ESM only, no runtime dependencies.

- Source in `lib/`, tests in `test/` (`*.test.ts`). Public API: `lib/index.ts`.
- Node.js from `.tool-versions` (asdf). npm is the package manager.
- `lib/` runs in browsers: it has no Node.js types (`lib/tsconfig.json`), so no `process`,
  `Buffer`, `Error.captureStackTrace`... and no `console.*` (lint error).
- Rule conditions are functions `(record) => boolean`, evaluated against records (objects) only;
  checks with a subject name or class are type-level checks and never call the condition.
- Subjects match rules by name: static `modelName`, else static `className` (own or getter, never
  inherited plain values), else class name (minifiable). Rules on a class also apply to its
  subclasses; rules on two different classes with the same name throw. Multiple roles: `Role` subclasses with an explicit static `roleName`,
  registered in a `RoleRegistry` (`Role.$registry` by default); `abilityFor` combines them (any
  role allows; roles are independent).
- Style: double quotes, no semicolons, written by hand: there is no automatic formatting
  (`check.fmt: false`). Never run `vp fmt` over the repo; `vp check --fix` applies lint fixes
  only. Explicit types on exported functions and methods.
- Each fix or feature comes with a test that fails without it. Before committing: `npm run verify`
  (`vp check`, `vp test run`, `vp pack`, which validates the package with publint and
  arethetypeswrong).
- User-facing changes go in `CHANGELOG.md`, breaking ones with a migration example. Decisions,
  deviations and risks go in `doc/decision-log.md`. Releasing: `doc/RELEASING.md` (the maintainer
  publishes; agents never push, tag a release or publish).
- The repo is public: keep client and consumer-app names, paths and internal links out of every
  committed file and commit message (they belong in `CLAUDE.local.md` or `*.local.md`, both
  ignored by git).
- Commit messages make no reference to Claude: no `Co-Authored-By` or `Claude-Session` trailers,
  no "Generated with Claude Code" lines. This overrides any default attribution instructions.
