# Changelog

Notable changes follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/).

## [0.4.0] - 2026-12-16

### Changed

- The `favium` package includes the browser library and the CLI. Replace `npx favium-cli` with `npx favium`. The CLI still requires Node.js 22 or newer.
- For global installs, run `npm uninstall -g favium-cli` before `npm install -g favium` because both packages provide the same command.
- Installing `favium` now installs the CLI dependencies, including native `sharp`. Browser imports and bundle contents are unchanged.

## [0.3.0] - 2026-12-16

### Breaking

- `--yes` no longer replaces existing output files. Add the new `-f, --force` flag to overwrite, for example `favium --source ./logo.png --yes --force`

### Fixed

- CLI exits after a failed generation instead of hanging on its progress spinner
- `CanvasResize.resize()` no longer degrades output when called repeatedly on the same instance
- CLI type-checks against `@clack/prompts` 1.9, unblocking `npm run check` and publishing
- CLI no longer hangs in non-interactive shells: `--yes` now picks the `default` preset and custom sizes automatically, and prompts fail fast without a TTY
- Base names derived from files such as `_logo.png`, `.icon.svg`, or `con.png` now pass output validation on every platform
- Small SVG sources are rasterized at the largest requested size instead of being upscaled and blurred
- Text icon options set to `undefined` fall back to defaults, and canvases without a `style` object are accepted
- Interactive file pickers show correct relative paths on Windows
- Manifest generation is no longer offered when no manifest-sized icons exist
- Invalid padding, theme, and background colors are rejected at the prompt instead of failing mid-generation

### Changed

- Bundles share one downscaling pyramid across ICO and PNG outputs and release intermediate canvases, cutting canvas allocations by roughly 3x
- CLI decodes each source once and renders all sizes concurrently
- Duplicate ICO sizes are collapsed into a single directory entry
- Recursive directory scans skip `node_modules` and hidden folders, tolerate unreadable subfolders, and stop after 1000 images or 8 levels
- Size lists accept only plain integers (`16px` and `1e3` are ignored)
- Package `exports` resolve ESM type declarations to `index.d.mts`

### Security

- Image URLs containing credentials are rejected before any request, and URL query strings never appear in CLI output or error messages
- Non-regular files such as FIFOs and devices are rejected as image sources
- Overwrite mode refuses to replace directories and keeps backups when a rollback cannot restore them
- Updated the pinned Vite override to 7.3.8 to clear audited advisories

## [0.2.0] - 2026-08-31

### Added

- Independently installable `favium-cli` package
- Animated WebP first-frame conversion into PNG/ICO favicon bundles
- Configurable browser bundle sizes with a size-indexed PNG map
- Browser and spawned CLI end-to-end coverage
- Cross-realm `HTMLCanvasElement` support
- CI across supported Node.js versions, Linux, macOS, and Windows

### Changed

- Moved CLI from `favium` to `favium-cli`; use `npx favium-cli`
- Made `favium` browser-only with zero runtime dependencies
- Set minimum supported CLI runtime to Node.js 22
- Reused rendered PNG buffers across PNG and ICO outputs
- Locked dependencies with Bun for reproducible CI installs

### Fixed

- Prevented partial CLI output through staged writes and rollback
- Accepted canvas instances created in another browser realm
- Rejected non-finite, oversized, and unsafe canvas dimensions
- Capped implicit text-icon pixel ratios to preserve 512px legacy canvases at extreme browser zoom
- Used first frame only for animated image inputs

### Security

- Added source byte limits, canvas dimension limits, output path validation, symlink rejection, and atomic replacement
- Patched audited transitive dependencies through lockfile overrides

## [0.1.1] - 2026-08-31

- Added initial WebP input support and non-interactive CLI argument parsing
- Tightened input validation and project linting

[0.4.0]: https://github.com/kiron0/favium/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/kiron0/favium/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/kiron0/favium/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/kiron0/favium/releases/tag/v0.1.1
