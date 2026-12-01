// prepublishOnly guard: a pre-release (0.3.0-beta.1) must not become the `latest` dist-tag, which
// plain `npm install @caiena/abilities` installs. npm ignores `publishConfig.tag`, so pass `--tag`.
const version = process.env.npm_package_version ?? ""
const tag = process.env.npm_config_tag || "latest"

if (version.includes("-") && tag === "latest") {
  console.error(`${version} is a pre-release: publish it with --tag (e.g. npm publish --tag beta)`)
  process.exit(1)
}
