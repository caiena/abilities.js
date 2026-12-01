# Releasing @caiena/abilities

How to publish a **pre-release** (`0.3.0-beta.1`, on the npm dist-tag `beta`) and a **release**
(`0.3.0`, on `latest`, the version `npm install @caiena/abilities` gets). Each step ends with what
to check before going on.

The rules behind the steps:

- **Publish from a tag, in a clean worktree**: what goes to npm is exactly the tagged commit, built
  from a fresh `npm ci`, with nothing from your working copy (`dist/`, untracked files).
- **Inspect, then publish**: `npm run release` runs every check and packs
  `caiena-abilities-<version>.tgz` for you to inspect. `npm publish` runs the checks again
  (`prepublishOnly`), builds, and uploads. The build is reproducible, so what goes up is what you
  inspected (step 4 checks it). To publish the inspected file itself, see the
  [appendix](#appendix-publishing-a-tarball).
- **Publishing is close to permanent**: a version can never be published twice (not even after
  `npm unpublish`). Use the dry runs.
- **The repository is public**: no client or app names, internal links or tool attribution
  trailers in files or commit messages. Check before pushing (step 1).

Run steps 1 to 5 in the same terminal: they share the variables `V` and `W`.

## Setup (once)

```sh
node --version             # v26.x (see .tool-versions)
npm --version              # 11.x
npm login                  # opens the browser
npm whoami                 # your npm user
npm access list packages @caiena   # @caiena/abilities is listed with read-write
```

Your npm account needs two-factor authentication: `npm publish` asks for a code, or opens the
browser to confirm.

## 1. Prepare the version

0.3 is developed on the branch `version/0.3` (`master` still has 0.1). Replace `version/0.3` below
with the branch you release from.

```sh
git switch version/0.3
git pull origin version/0.3    # once the branch is on GitHub
git status                     # clean
npm ci
npm run verify                 # format, lint, type check, tests, build (publint, attw)
```

Check: `verify` passes (`Tests  N passed`, `No problems found` from attw, `No issues found` from
publint).

Check that nothing private goes public. Both commands print nothing:

```sh
git log --format=%B origin/version/0.3..HEAD | grep -iE 'co-authored-by|claude-session|generated with'
git grep -iE '<client or app names, separated by |>' -- . ':!package-lock.json'
```

(Before the first push, compare with the start of history instead: `git log --format=%B HEAD`.)

Add the version to `CHANGELOG.md`: a `## <version>` section at the top, with what changed since the
last version (new features, fixes, breaking changes with before/after). Commit it:

```sh
git commit -am "docs: changelog for 0.3.0-beta.2"
```

Set the version (always give it explicitly, see [Version numbers](#version-numbers)):

```sh
npm version 0.3.0-beta.2 -m "release: %s"
```

This updates `package.json` and `package-lock.json`, commits, and creates the annotated tag
`v0.3.0-beta.2`.

Check:

```sh
git log --oneline -1       # release: 0.3.0-beta.2
git tag --points-at HEAD   # v0.3.0-beta.2
npm pkg get version        # "0.3.0-beta.2"
```

Do not push yet. Until the package is published, the tag can still be undone (see
[If something goes wrong](#if-something-goes-wrong)).

## 2. Build and inspect the package from the tag

```sh
V=0.3.0-beta.2             # the version being published
W="$(mktemp -d)/abilities-v$V"
git worktree add --detach "$W" "v$V"
cd "$W"
node --version             # v26.x
npm ci
npm run release
```

Check the output of `npm run release`:

- `Tests  N passed (N)` and no failures (94 tests for `0.3.0-beta.1`)
- `No problems found` from attw and `No issues found` from publint
- `Tarball Contents` lists exactly these 6 files:
  `CHANGELOG.md`, `LICENSE`, `README.md`, `dist/index.d.mts`, `dist/index.mjs`, `package.json`
- `version:` is `$V`, and `filename:` is `caiena-abilities-$V.tgz`
- note the `shasum:` line (you compare it with the registry in step 4)

Optionally, look inside:

```sh
tar -tzf "caiena-abilities-$V.tgz"
tar -xzOf "caiena-abilities-$V.tgz" package/package.json | grep -E '"version"|"access"'
```

Optionally, try the tarball in a consumer app before publishing:
`npm install /path/to/caiena-abilities-$V.tgz` there, then run the app's own checks. Revert the
app's `package.json` and lockfile afterwards.

## 3. Publish

Still in the worktree:

```sh
npm whoami
npm view @caiena/abilities versions dist-tags
```

`$V` must not be among the versions.

Dry run first. A pre-release needs `--tag beta` (public access comes from `publishConfig` in
`package.json`). The dry run also runs `prepublishOnly`, so the checks run once more:

```sh
npm publish --tag beta --dry-run
```

Check: the checks pass, the tarball contents are the 6 files of step 2, and it ends with
`Publishing to https://registry.npmjs.org/ with tag beta and public access (dry-run)`.

Publish:

```sh
npm publish --tag beta
```

Confirm with your 2FA code or in the browser. It ends with `+ @caiena/abilities@<version>`.

If you forget `--tag` on a pre-release, `prepublishOnly` refuses it with
`0.3.0-beta.2 is a pre-release: publish it with --tag (e.g. npm publish --tag beta)`, before
anything is uploaded.

## 4. Check the published package

```sh
npm view @caiena/abilities dist-tags
npm view @caiena/abilities@$V dist.shasum     # the shasum from step 2
```

Check:

- `beta` is `$V`, and `latest` has not moved (`0.1.1` until `0.3.0` is released).
- The shasum matches the one `npm run release` printed in step 2. If it does not, the build
  changed between `npm run release` and `npm publish`: compare the two packages before going on.

Install it from the registry into an empty project, and run it:

```sh
cd "$(mktemp -d)"
npm init -y > /dev/null
npm install "@caiena/abilities@$V"
node --input-type=module -e '
import { Role } from "@caiena/abilities"
class Post { static className = "Post" }
class AuthorRole extends Role {
  static roleName = "author"
  static build(user) {
    return this.define((can) => can("update", Post, { condition: (post) => post.authorId === user.id }))
  }
}
Role.$registry.register(AuthorRole)
const ability = Role.abilityFor({ id: 1 }, ["author", "unknown"])
const post = Object.assign(new Post(), { authorId: 1 })
console.log(ability.roleNames, ability.can("update", post), ability.can("update", new Post()))'
```

Check: it prints `[ 'author' ] true false`, and nothing else.

Then open <https://www.npmjs.com/package/@caiena/abilities>: the README renders, and the version
and tags are as above.

## 5. Push and clean up

Back in the repository:

```sh
cd /path/to/abilities.js   # your clone
git worktree remove "$W"
git push origin version/0.3 --follow-tags
git ls-remote origin "refs/tags/v$V"     # the tag is on GitHub
```

Optionally, create a GitHub release for the tag, with the CHANGELOG section as notes:

```sh
gh release create "v$V" --prerelease --title "v$V" --notes "See CHANGELOG.md"
```

Then tell the consumer apps. They pin the exact version:
`npm install --save-exact @caiena/abilities@$V`.

## Releasing a stable version

Same steps, with these differences:

- **Step 1**: a version without a suffix: `npm version 0.3.0 -m "release: %s"`.
- **Step 3**: no `--tag`, so it goes to `latest`:

  ```sh
  npm publish --dry-run    # "with tag latest and public access"
  npm publish
  ```

- **Step 4**: `latest` is `$V`. `beta` still points at the last beta. Leave it, or remove it with
  `npm dist-tag rm @caiena/abilities beta` (that only removes the tag, not any version). The old
  `next` dist-tag (`0.2.0-alpha.1`) can go the same way.
- **Step 5**: `gh release create "v$V" --title "v$V" --notes "See CHANGELOG.md"` (no
  `--prerelease`). Decide whether the release branch becomes `master`.

## Version numbers

Pass versions to `npm version` explicitly, which is clearer than its `prerelease` / `preminor`
keywords:

| From           | To             | When                                                      |
| -------------- | -------------- | --------------------------------------------------------- |
| `0.3.0-beta.1` | `0.3.0-beta.2` | another beta of the same version                          |
| `0.3.0-beta.2` | `0.3.0`        | the beta is good: release it                              |
| `0.3.0`        | `0.3.1`        | bug fixes only                                            |
| `0.3.0`        | `0.4.0-beta.1` | new features, or breaking changes (before 1.0, the minor) |

## If something goes wrong

**Before publishing** (step 2 or 3 failed): if the tag has not been pushed yet, undo step 1, fix
the problem on the branch, and start over:

```sh
git worktree remove --force "$W"
git tag -d "v$V"
git reset --hard HEAD~1    # drops the "release:" commit; check `git log` first
```

Never move or delete a tag after pushing it. Fix the problem and release the next version instead.

**After publishing**:

- **Wrong dist-tag** (a beta on `latest`, say): point it back with
  `npm dist-tag add @caiena/abilities@0.1.1 latest` (or the right version), or remove an extra tag
  with `npm dist-tag rm @caiena/abilities <tag>`.
- **A broken version**: publish the fix as the next version, then mark the broken one with
  `npm deprecate @caiena/abilities@<version> "broken: use <next version>"`. Installs still work,
  but with a warning.
- **`npm unpublish @caiena/abilities@<version>`** works only within 72 hours of publishing, and the
  version number can never be reused. Prefer `deprecate`.

## Appendix: publishing a tarball

`npm publish` builds the package again from the worktree. To upload a file you already have
instead, publish the tarball. For example, when you want to test the exact bytes in a consumer app
before publishing them, or when the tarball was built elsewhere (CI).

What changes from a plain `npm publish`:

- **No scripts run.** `prepublishOnly` (the pre-release guard and the checks) is skipped, so the
  checks are only as fresh as the `npm run release` that built the file. Build it in the clean
  worktree of step 2, and do not reuse an older `.tgz`.
- **npm guards pre-releases itself.** It refuses a pre-release without `--tag`, with
  `You must specify a tag using --tag when publishing a prerelease version`.
- **Pass `--access public` explicitly**, rather than relying on `publishConfig` inside the file.

Steps, after step 2 (in the worktree, with `caiena-abilities-$V.tgz` from `npm run release`):

1. Dry run:

   ```sh
   npm publish "./caiena-abilities-$V.tgz" --tag beta --access public --dry-run
   ```

   Check: `Publishing to https://registry.npmjs.org/ with tag beta and public access (dry-run)`.
   For a stable release, leave out `--tag beta`, and check for `with tag latest`.

2. Publish:

   ```sh
   npm publish "./caiena-abilities-$V.tgz" --tag beta --access public
   ```

3. Continue with step 4. The shasum must match the tarball's: it is the same file.
