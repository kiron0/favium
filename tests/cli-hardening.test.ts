import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  collectImagesFromDirectory,
  generateArtifacts,
  getRasterDensity,
  isValidColor,
  loadImageFromPath,
  loadImageFromUrl,
  parseSizeList,
  redactUrl,
  sanitizeBaseName,
  type CliGenerationPlan,
  type LoadedImageSource,
} from "../src/cli/core.ts";

async function pngBuffer(size = 32): Promise<Buffer> {
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: "#2563eb",
    },
  })
    .png()
    .toBuffer();
}

function sourceFrom(buffer: Buffer, patch: Partial<LoadedImageSource> = {}) {
  return {
    kind: "custom-path",
    label: "logo.png",
    origin: "/tmp/logo.png",
    buffer,
    width: 32,
    height: 32,
    format: "png",
    sizeBytes: buffer.byteLength,
    suggestedBaseName: "logo",
    ...patch,
  } satisfies LoadedImageSource;
}

function planFor(
  outputDir: string,
  patch: Partial<CliGenerationPlan> = {},
): CliGenerationPlan {
  return {
    baseName: "favicon",
    outputDir,
    fit: "cover",
    background: "#ffffff",
    overwrite: false,
    icoSizes: [],
    pngOutputs: [{ size: 32, filename: "favicon-32x32.png", rel: "icon" }],
    htmlSnippet: false,
    manifest: false,
    manifestFilename: "manifest.webmanifest",
    ...patch,
  };
}

describe("cli hardening", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["_logo", "logo"],
    [".hidden-icon", "hidden-icon"],
    ["logo.", "logo"],
    ["CON", "favicon-con"],
    ["lpt1.backup", "favicon-lpt1.backup"],
    ["a".repeat(200), "a".repeat(64)],
  ])("sanitizes %j into a name the plan validator accepts", (input, output) => {
    const sanitized = sanitizeBaseName(input);

    expect(sanitized).toBe(output);
    expect(sanitized).toMatch(/^[a-z0-9][a-z0-9._-]*$/);
  });

  it("accepts only plain integers in size lists", () => {
    expect(parseSizeList("16px, 1e3, 0x20, 32, 48.5, 64")).toEqual([32, 64]);
  });

  it("skips dependency and hidden folders during recursive scans", async () => {
    const directory = await mkdtemp(join(tmpdir(), "favium-scan-"));
    await mkdir(join(directory, "node_modules", "pkg"), { recursive: true });
    await mkdir(join(directory, ".git"), { recursive: true });
    await mkdir(join(directory, "assets"), { recursive: true });
    await writeFile(join(directory, "node_modules", "pkg", "a.png"), "x");
    await writeFile(join(directory, ".git", "b.png"), "x");
    await writeFile(join(directory, "assets", "c.png"), "x");

    const files = await collectImagesFromDirectory(directory, true);

    expect(files.map((filePath) => basename(filePath))).toEqual(["c.png"]);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "keeps scanning when a nested folder is unreadable",
    async () => {
      const directory = await mkdtemp(join(tmpdir(), "favium-scan-locked-"));
      const locked = join(directory, "locked");
      await mkdir(locked);
      await writeFile(join(directory, "root.png"), "x");
      await chmod(locked, 0o000);

      try {
        const files = await collectImagesFromDirectory(directory, true);
        expect(files.map((filePath) => basename(filePath))).toEqual([
          "root.png",
        ]);
      } finally {
        await chmod(locked, 0o755);
      }
    },
  );

  it("rejects directories passed as image files", async () => {
    const directory = await mkdtemp(join(tmpdir(), "favium-not-file-"));

    await expect(loadImageFromPath(directory)).rejects.toThrow(
      "Not a regular file",
    );
  });

  it("rejects credentialed URLs without contacting the network", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const error = await loadImageFromUrl(
      "https://user:secret@example.com/logo.png",
    ).catch((caught: unknown) => caught);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      "Image URLs must not include credentials",
    );
  });

  it("keeps query secrets out of network error messages and labels", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new TypeError("fetch failed: https://cdn.example.com/a.png?token=abc"),
    );

    const error = await loadImageFromUrl(
      "https://cdn.example.com/a.png?token=abc",
    ).catch((caught: unknown) => caught);

    expect((error as Error).message).toBe(
      "Failed to fetch image from https://cdn.example.com/a.png: network error",
    );
    expect(redactUrl("https://u:p@cdn.example.com/a.png?token=abc#x")).toBe(
      "https://cdn.example.com/a.png",
    );
  });

  it("labels URL sources without their query string", async () => {
    const buffer = await pngBuffer(16);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array(buffer), {
        headers: { "content-type": "Image/PNG" },
      }),
    );

    const source = await loadImageFromUrl(
      "https://cdn.example.com/brand/logo.png?signature=abc",
    );

    expect(source.label).toBe("https://cdn.example.com/brand/logo.png");
    expect(source.suggestedBaseName).toBe("logo");
  });

  it("validates colors the renderer can parse", () => {
    expect(isValidColor("#fff")).toBe(true);
    expect(isValidColor("transparent")).toBe(true);
    expect(isValidColor("not-a-color")).toBe(false);
    expect(isValidColor("")).toBe(false);
  });

  it("rasterizes small SVG sources at the largest requested size", () => {
    expect(
      getRasterDensity({ format: "svg", width: 24, height: 24 }, 512),
    ).toBe(1536);
    expect(
      getRasterDensity({ format: "svg", width: 1024, height: 1024 }, 512),
    ).toBeUndefined();
    expect(
      getRasterDensity({ format: "png", width: 24, height: 24 }, 512),
    ).toBeUndefined();
    expect(
      getRasterDensity({ format: "svg", width: 10, height: 1000 }, 512),
    ).toBeCloseTo(72 * (8192 / 1000));
    expect(
      getRasterDensity({ format: "svg", width: 10, height: 10_000 }, 512),
    ).toBeUndefined();
  });

  it("renders crisp PNGs from a tiny SVG source", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "favium-svg-"));
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect width="8" height="16" fill="#000"/><rect x="8" width="8" height="16" fill="#fff"/></svg>',
    );

    await generateArtifacts(
      sourceFrom(svg, { format: "svg", width: 16, height: 16 }),
      planFor(outputDir, {
        pngOutputs: [{ size: 512, filename: "icon-512.png" }],
      }),
    );

    const { data, info } = await sharp(
      await readFile(join(outputDir, "icon-512.png")),
    )
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const row = 256 * info.width * info.channels;
    const nearEdge = data[row + 250 * info.channels];

    expect(info.width).toBe(512);
    expect(nearEdge).toBeLessThan(10);
  });

  it("does not create the output directory when rendering fails", async () => {
    const parent = await mkdtemp(join(tmpdir(), "favium-no-dir-"));
    const outputDir = join(parent, "out");

    await expect(
      generateArtifacts(
        sourceFrom(Buffer.from("not an image")),
        planFor(outputDir, { overwrite: true }),
      ),
    ).rejects.toThrow();
    expect(await readdir(parent)).toEqual([]);
  });

  it("refuses to replace a directory even when overwriting", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "favium-dir-target-"));
    const targetDir = join(outputDir, "favicon-32x32.png");
    await mkdir(targetDir);
    await writeFile(join(targetDir, "keep.txt"), "keep");

    await expect(
      generateArtifacts(
        sourceFrom(await pngBuffer()),
        planFor(outputDir, { overwrite: true }),
      ),
    ).rejects.toThrow("Refusing to replace directory");
    expect(await readFile(join(targetDir, "keep.txt"), "utf8")).toBe("keep");
    expect((await readdir(outputDir)).sort()).toEqual(["favicon-32x32.png"]);
  });

  it("reuses one decode for every requested size", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "favium-many-"));
    const sizes = [16, 32, 48, 64, 128, 256];

    const artifacts = await generateArtifacts(
      sourceFrom(await pngBuffer(600), { width: 600, height: 600 }),
      planFor(outputDir, {
        icoSizes: [16, 32, 48, 256],
        pngOutputs: sizes.map((size) => ({
          size,
          filename: `icon-${size}.png`,
        })),
      }),
    );

    expect(artifacts).toHaveLength(sizes.length + 1);
    for (const size of sizes) {
      const metadata = await sharp(
        join(outputDir, `icon-${size}.png`),
      ).metadata();
      expect(metadata.width).toBe(size);
      expect(metadata.height).toBe(size);
    }
  });
});
