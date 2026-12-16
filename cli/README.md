# favium-cli

CLI companion for [`favium`](https://www.npmjs.com/package/favium). Converts an image into a complete favicon bundle: a multi-size ICO, PNG icons, the HTML link tags, and a web manifest.

Documentation: [favium.js.org/docs/cli](https://favium.js.org/docs/cli)

## Usage

Interactive:

```bash
npx favium-cli
```

Non-interactive:

```bash
npx favium-cli --source ./logo.png --preset web-app --yes
```

Re-run over existing output:

```bash
npx favium-cli --source ./logo.svg --output ./public --yes --force
```

Install globally to get the `favium` command:

```bash
npm install --global favium-cli
```

## Options

```text
-h, --help       Show this help message
-v, --version    Show the current version
--source         Local file, local directory, or external image URL
--output         Output directory
--preset         default | web-app | apple-android | custom
--recursive      Recursively scan directories for valid images
-y, --yes        Accept defaults for every prompt (never replaces existing files)
-f, --force      Replace existing output files with the same names
```

`--yes` uses the `default` preset unless `--preset` is given and never replaces existing files. Add `--force` to overwrite. Without a terminal, any prompt that would be needed fails with an error instead of waiting for input.

## Presets

- `default`: `favicon-16x16.png`, `favicon-32x32.png`, `mstile-150x150.png`, `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png`, ICO with 16, 32, 48
- `web-app`: adds 64, 128, and 256 PNGs, ICO with 16, 32, 48, 64, 256
- `apple-android`: Apple touch icon and Android icons, ICO with 16, 32, 48
- `custom`: your own PNG sizes (up to 1024) and ICO sizes (up to 256)

Every preset also writes `<base>.ico`, `<base>.html` with the link tags, and `manifest.webmanifest` when 192 or 512 icons are included.

## Sources and safety

- Inputs: PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC, and TIFF. Animated images use their first frame, and small SVGs are rasterized at the largest requested size.
- Sources are limited to 25 MB. URLs must use http or https, and URLs with credentials are rejected.
- Output is staged and committed together, so a failed run leaves no partial files. Existing files are only replaced with `--force` or after confirming the overwrite prompt.

Requires Node.js 22 or newer.

## License

MIT © Toufiq Hasan Kiron
