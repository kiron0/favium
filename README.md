# Favium

Favium generates favicon assets from an `HTMLCanvasElement` in the browser. The same package includes a CLI that converts image files into complete favicon bundles.

Documentation and playground: [favium.js.org](https://favium.js.org)

## Features

- Generate multi-size ICO files from a canvas, with 256px entries stored as PNG
- Generate PNG favicons at any size up to `4096x4096`
- Produce the default favicon bundle or your own ICO and PNG size sets
- Create text-based icons with configurable colors, corners, fonts, and pixel ratio
- Browser imports keep Node.js dependencies out of your browser bundle
- CLI for local files, directories, and image URLs, including PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC, and TIFF sources
- CLI writes the HTML link tags and a web manifest that match the generated files

## Installation

```bash
npm install favium
```

This installs both the browser library and the CLI, including the native image processor `sharp`. Run the installed CLI with `npx favium`, or try the latest release without a project install:

```bash
npx favium@latest
```

Or install it globally to get the `favium` command:

```bash
npm install --global favium
```

## Quick Start

```ts
import { FaviconComposer } from "favium";

const canvas = document.createElement("canvas");
canvas.width = 512;
canvas.height = 512;

const ctx = canvas.getContext("2d");
if (!ctx) throw new Error("2D context unavailable");

ctx.fillStyle = "#2563eb";
ctx.fillRect(0, 0, 512, 512);

const favicon = new FaviconComposer(canvas);
const bundle = favicon.bundle();

console.log(bundle.ico);
console.log(bundle.png32);
console.log(bundle.png512);
console.log(bundle.pngs[180]);
```

## API

Top-level exports:

```ts
import {
  CanvasResize,
  FaviconComposer,
  IcoGenerator,
  ImageBundleGenerator,
  MAX_CANVAS_DIMENSION,
  MAX_CANVAS_PIXELS,
  PngGenerator,
  TextIconGenerator,
} from "favium";
```

### `FaviconComposer`

```ts
import { FaviconComposer } from "favium";

const favicon = new FaviconComposer(canvas);

const ico = favicon.ico([16, 32, 64, 256]);
const png = favicon.png(180);
const resized = favicon.resize(128);
const bundle = favicon.bundle();
const customBundle = favicon.bundle({
  icoSizes: [32, 64, 256],
  pngSizes: [64, 128, 256, 512],
});
```

`bundle()` returns the legacy named PNG fields plus a `pngs` size map:

```ts
{
  ico: string,
  pngs: Record<number, string>,
  png16: string,
  png32: string,
  png150: string,
  png180: string,
  png192: string,
  png512: string
}
```

When you pass custom bundle options, the result always includes:

```ts
{
  ico: string,
  pngs: Record<number, string>
}
```

Named fields such as `png32` or `png512` are also included when those standard sizes are part of `pngSizes`.

All sizes are validated before any rendering starts, so an invalid size throws without doing partial work.

### `IcoGenerator`

```ts
import { IcoGenerator } from "favium";

const ico = new IcoGenerator(canvas).generate([16, 32, 48, 256]);
```

Sizes must be integers from 1 to 256, and at least one is required. Duplicate sizes are collapsed into a single entry.

### `PngGenerator` and `CanvasResize`

```ts
import { CanvasResize, PngGenerator } from "favium";

const png = new PngGenerator(canvas).generate(192);
const resized = new CanvasResize(canvas).resize(64, 64);
```

`CanvasResize` never modifies the source canvas, so repeated `resize()` calls on one instance always resample from the original.

### `TextIconGenerator`

```ts
import { TextIconGenerator } from "favium";

const canvas = document.createElement("canvas");

new TextIconGenerator(canvas).generate({
  text: "F",
  width: 128,
  height: 128,
  backgroundColor: "#111827",
  fontColor: "#ffffff",
  cornerRadius: 24,
  pixelRatio: window.devicePixelRatio,
});
```

You can also create a new canvas directly:

```ts
const iconCanvas = TextIconGenerator.generate({
  text: "A",
  backgroundColor: "#dc2626",
});
```

If `pixelRatio` is omitted, Favium uses `window.devicePixelRatio` when available and falls back to `1`. Implicit ratios are capped when needed to keep the physical canvas within `4096x4096`; an explicitly oversized ratio throws. Options set to `undefined` fall back to their defaults.

## CLI

Run it interactively:

```bash
npx favium
```

The CLI can:

- scan the current directory for valid images, optionally recursively
- accept a local file or directory path
- download and validate an image URL
- generate `default`, `web-app`, `apple-android`, or fully custom icon sets
- choose the output directory, base filename, fit mode, overwrite behavior, HTML snippet, and web manifest
- retry prompts when an entered path, URL, color, or size list is invalid

By default, Favium writes generated assets into a same-name directory beside the source image:

```text
source: ./logo.png
output: ./logo/
```

Non-interactive examples:

```bash
npx favium --source ./logo.png --preset web-app --yes
```

```bash
npx favium --source ./logo.svg --output ./public --yes --force
```

Options:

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

`--yes` answers every optional prompt: it uses the `default` preset unless `--preset` is given and picks the image automatically when a `--source` directory holds exactly one. It never replaces existing files; generation stops with an error if any output already exists. Add `--force` to replace them, for example when re-running a build script. Without a terminal, any prompt that would be needed fails with an error instead of waiting for input.

### Presets

| Preset          | ICO sizes            | PNG files                                                                                                                                                                                            |
| --------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default`       | 16, 32, 48           | `favicon-16x16.png`, `favicon-32x32.png`, `mstile-150x150.png`, `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png`                                                   |
| `web-app`       | 16, 32, 48, 64, 256  | `favicon-16x16.png`, `favicon-32x32.png`, `<base>-64x64.png`, `<base>-128x128.png`, `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-256x256.png`, `android-chrome-512x512.png` |
| `apple-android` | 16, 32, 48           | `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png`                                                                                                                   |
| `custom`        | your list, up to 256 | `<base>-<size>x<size>.png` for each size you enter, up to 1024                                                                                                                                       |

Every preset also writes `<base>.ico`, a `<base>.html` file with the link tags, and `manifest.webmanifest` when 192 or 512 icons are part of the set. With `--yes`, the `custom` preset uses PNG sizes `16,32,64,128,180,192,256,512` and ICO sizes `16,32,48,64,256`.

### Sources and limits

- Supported inputs: PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC, and TIFF. Animated images use their first frame.
- Small SVG sources are rasterized at the largest requested size, so outputs stay sharp.
- Source files and downloads are limited to 25 MB. URLs must use http or https, and URLs containing credentials are rejected before any request is made.
- Recursive scans skip `node_modules` and hidden folders and stop after 1000 images or 8 levels.

### Safe output

- All files are rendered first, then written through a staging directory, so a failed run leaves no partial output.
- Without `--force` or the overwrite prompt, existing files are never touched.
- With overwrite enabled, existing files are backed up during the write and restored if anything fails. Directories with an output's name are never replaced.
- Base names are sanitized for filesystems, including Windows reserved names such as `con`.

## Requirements

- Node.js 22+ for the CLI
- Browser or browser-like runtime with `document`, `HTMLCanvasElement`, and `CanvasRenderingContext2D`
- Canvas content must be origin-clean for `getImageData()` and `toDataURL()` to succeed
- Canvas inputs and generated browser outputs are limited to `4096x4096` pixels

## Notes

- ICO generation uses PNG-compressed payloads for `256x256` entries to improve compatibility with common icon readers.
- Bundles share one progressive downscaling pass across all sizes and release intermediate canvases afterwards, which keeps memory low on mobile browsers.
- Calling the library without a DOM throws a clear error instead of a `ReferenceError`.
- The CLI uses Sharp and png-to-ico to generate real favicon files in Node.js.

## License

MIT © Toufiq Hasan Kiron

_"From canvas to favicon, your icon journey starts here."_ - Favium Motto
