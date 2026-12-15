import {
  confirm,
  intro,
  isCancel,
  note,
  outro,
  select,
  spinner,
  text,
} from "@clack/prompts";
import type { CANCEL_SYMBOL, Option } from "@clack/prompts";
import { readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { relative, resolve } from "node:path";

import {
  collectImagesFromDirectory,
  generateArtifacts,
  getPresetBlueprint,
  getSuggestedOutputDirectory,
  isExternalImageUrl,
  isValidColor,
  loadImageFromPath,
  loadImageFromUrl,
  parseSizeList,
  sanitizeBaseName,
  summarizePlan,
  type CliGenerationPlan,
  type CliPreset,
  type FitMode,
  type LoadedImageSource,
  type ManifestOptions,
} from "./core";
import { parseCliArgs, type CliArgs } from "./args";

let hasExitedGracefully = false;
const packageVersion = getPackageVersion();

async function main(): Promise<void> {
  let args: CliArgs;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Invalid arguments");
    process.exitCode = 1;
    return;
  }

  if (args.help) {
    printHelp();
    return;
  }

  if (args.version) {
    console.log(`favium ${packageVersion}`);
    return;
  }

  intro("Favium CLI");

  try {
    const source = await resolveSource(args);
    note(
      [
        `Source: ${source.label}`,
        `Image: ${source.width}x${source.height}`,
        `Format: ${source.format}`,
      ].join("\n"),
      "Selected image",
    );

    const outputDir = await resolveOutputDirectory(source, args);
    const baseName = await resolveBaseName(source, args.yes);
    const preset = await resolvePreset(args);
    const fit = await resolveFitMode(args.yes);
    const background =
      fit === "contain"
        ? await promptColor("Background color for padding", "#ffffff")
        : "#000000";
    const overwrite =
      args.force ||
      (!args.yes &&
        (await promptConfirm("Overwrite existing files if needed?", false)));
    const blueprint = await resolveBlueprint(baseName, preset, args.yes);
    const htmlSnippet = args.yes
      ? blueprint.htmlSnippet
      : await promptConfirm(
          "Generate an HTML snippet file?",
          blueprint.htmlSnippet,
        );
    const manifest =
      args.yes || !blueprint.manifest
        ? blueprint.manifest
        : await promptConfirm("Generate a web manifest file?", true);

    const plan: CliGenerationPlan = {
      baseName,
      outputDir,
      fit,
      background,
      overwrite,
      icoSizes: blueprint.icoSizes,
      pngOutputs: blueprint.pngOutputs,
      htmlSnippet,
      manifest,
      manifestFilename: blueprint.manifestFilename,
      manifestOptions: manifest
        ? await resolveManifestOptions(baseName, args.yes)
        : undefined,
    };

    note(summarizePlan(source, plan), "Plan");

    if (!args.yes) {
      const approved = await promptConfirm("Generate these assets now?", true);
      if (!approved) {
        exitGracefully();
      }
    }

    const progress = spinner();
    progress.start("Generating favicon assets");
    let artifacts: Awaited<ReturnType<typeof generateArtifacts>>;
    try {
      artifacts = await generateArtifacts(source, plan);
    } catch (error) {
      progress.error("Generation failed");
      throw error;
    }
    progress.stop("Assets generated");

    note(
      artifacts
        .map((artifact) => `- ${artifact.type}: ${artifact.filePath}`)
        .join("\n"),
      "Written files",
    );
    outro(`Done. ${artifacts.length} file(s) created.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    outro(
      message.startsWith("Refusing to overwrite existing file")
        ? `${message}. Pass --force to replace existing files.`
        : message,
    );
    process.exitCode = 1;
  }
}

function getPackageVersion(): string {
  try {
    const packageJsonPath = resolve(__dirname, "..", "package.json");
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
      version?: string;
    };

    return packageJson.version ?? "unknown";
  } catch {
    return "unknown";
  }
}

async function resolveSource(args: CliArgs): Promise<LoadedImageSource> {
  if (args.source) {
    return resolveExplicitSource(args.source, args.recursive, args.yes);
  }

  while (true) {
    const sourceMode = await promptSelect(
      "Where should the source image come from?",
      [
        { label: "Pick from current directory", value: "current-dir" },
        { label: "Use a custom local path", value: "custom-path" },
        { label: "Use an external image URL", value: "external-url" },
      ],
    );

    try {
      if (sourceMode === "current-dir") {
        const recursive =
          args.recursive ||
          (await promptConfirm("Scan subdirectories too?", false));
        const files = await collectImagesFromDirectory(
          process.cwd(),
          recursive,
        );

        if (files.length === 0) {
          note(
            "No valid image files were found in the current directory. Try another source.",
            "No images found",
          );
          continue;
        }

        const selected = await promptSelect(
          "Select an image file",
          files.map((filePath) => ({
            label: relative(process.cwd(), filePath),
            value: filePath,
          })),
        );

        const source = await loadImageFromPath(selected);
        source.kind = "current-dir";
        return source;
      }

      if (sourceMode === "custom-path") {
        return await promptLocalImageSource();
      }

      return await promptExternalImageSource();
    } catch (error) {
      note(
        error instanceof Error
          ? error.message
          : "Failed to resolve the selected source.",
        "Source rejected",
      );
    }
  }
}

async function resolveExplicitSource(
  sourceValue: string,
  recursive: boolean,
  yes = false,
): Promise<LoadedImageSource> {
  if (isExternalImageUrl(sourceValue)) {
    return loadImageFromUrl(sourceValue);
  }

  const absolutePath = resolve(sourceValue);
  const details = await stat(absolutePath);

  if (details.isDirectory()) {
    const files = await collectImagesFromDirectory(absolutePath, recursive);
    if (files.length === 0) {
      throw new Error(
        `No valid image files found in directory: ${absolutePath}`,
      );
    }

    const [onlyFile] = files;
    const selected =
      yes && files.length === 1 && onlyFile
        ? onlyFile
        : await promptSelect(
            "Select an image file",
            files.map((filePath) => ({
              label: relative(absolutePath, filePath),
              value: filePath,
            })),
          );

    return loadImageFromPath(selected);
  }

  return loadImageFromPath(absolutePath);
}

async function resolveOutputDirectory(
  source: LoadedImageSource,
  args: CliArgs,
): Promise<string> {
  if (args.output) {
    return resolve(args.output);
  }

  const suggestedDirectory = getSuggestedOutputDirectory(source);

  if (args.yes) {
    return suggestedDirectory;
  }

  const options = [
    {
      label: `Create "${source.suggestedBaseName}" directory (Recommended)`,
      value: suggestedDirectory,
    },
    { label: "Current working directory", value: process.cwd() },
  ];

  if (source.directory) {
    options.push({
      label: `Same directory as source (${source.directory})`,
      value: source.directory,
    });
  }

  options.push({ label: "Custom directory", value: "__custom__" });

  const selection = await promptSelect(
    "Where should the generated files be written?",
    options,
  );

  if (selection === "__custom__") {
    return resolve(await promptText("Enter output directory", process.cwd()));
  }

  return resolve(selection);
}

async function resolveBaseName(
  source: LoadedImageSource,
  yes: boolean,
): Promise<string> {
  if (yes) {
    return sanitizeBaseName(source.suggestedBaseName);
  }

  return sanitizeBaseName(
    await promptText(
      "Base filename for generated assets",
      source.suggestedBaseName,
    ),
  );
}

async function resolvePreset(args: CliArgs): Promise<CliPreset> {
  if (args.preset) {
    return args.preset;
  }

  if (args.yes) {
    return "default";
  }

  return promptSelect("Choose an output preset", [
    { label: "Default favicon set", value: "default" },
    { label: "Rich web app set", value: "web-app" },
    { label: "Apple + Android essentials", value: "apple-android" },
    { label: "Custom size set", value: "custom" },
  ]);
}

async function resolveFitMode(yes: boolean): Promise<FitMode> {
  if (yes) return "cover";

  return promptSelect("How should images be fit into square outputs?", [
    { label: "Cover and crop to fill the square", value: "cover" },
    { label: "Contain and pad the square", value: "contain" },
  ]);
}

const DEFAULT_CUSTOM_PNG_SIZES = "16,32,64,128,180,192,256,512";
const DEFAULT_CUSTOM_ICO_SIZES = "16,32,48,64,256";

async function resolveBlueprint(
  baseName: string,
  preset: CliPreset,
  yes: boolean,
) {
  if (preset !== "custom") {
    return getPresetBlueprint(preset, baseName);
  }

  if (yes) {
    return getPresetBlueprint(
      "custom",
      baseName,
      parseSizeList(DEFAULT_CUSTOM_PNG_SIZES),
      parseSizeList(DEFAULT_CUSTOM_ICO_SIZES),
    );
  }

  while (true) {
    const defaultPngSizes = await promptText(
      "PNG sizes (comma-separated)",
      DEFAULT_CUSTOM_PNG_SIZES,
    );
    const defaultIcoSizes = await promptText(
      "ICO sizes (comma-separated, max 256)",
      DEFAULT_CUSTOM_ICO_SIZES,
    );

    const pngSizes = parseSizeList(defaultPngSizes);
    const icoSizes = parseSizeList(defaultIcoSizes).filter(
      (size) => size <= 256,
    );

    if (pngSizes.length === 0) {
      note(
        "At least one valid PNG size must be provided.",
        "Invalid PNG sizes",
      );
      continue;
    }

    return getPresetBlueprint("custom", baseName, pngSizes, icoSizes);
  }
}

async function resolveManifestOptions(
  baseName: string,
  yes: boolean,
): Promise<ManifestOptions> {
  if (yes) {
    return {
      name: baseName,
      shortName: baseName,
      backgroundColor: "#ffffff",
      themeColor: "#111827",
      display: "standalone",
      startUrl: "/",
    };
  }

  const name = (await promptText("Manifest app name", baseName)) || baseName;
  const shortName = (await promptText("Manifest short name", name)) || name;
  const themeColor = await promptColor("Theme color", "#111827");
  const backgroundColor = await promptColor("Background color", "#ffffff");
  const startUrl = (await promptText("Start URL", "/")) || "/";
  const display = await promptSelect<ManifestOptions["display"]>(
    "Display mode",
    [
      { label: "Standalone", value: "standalone" },
      { label: "Minimal UI", value: "minimal-ui" },
      { label: "Fullscreen", value: "fullscreen" },
      { label: "Browser", value: "browser" },
    ],
  );

  return {
    name,
    shortName,
    backgroundColor,
    themeColor,
    display,
    startUrl,
  };
}

async function promptExternalImageSource(): Promise<LoadedImageSource> {
  while (true) {
    const url = await promptText("Enter an image URL", "https://");

    if (!isExternalImageUrl(url)) {
      note("Please enter a valid http or https image URL.", "Invalid URL");
      continue;
    }

    try {
      return await loadImageFromUrl(url);
    } catch (error) {
      note(
        error instanceof Error
          ? error.message
          : "Failed to load the image URL.",
        "URL rejected",
      );
    }
  }
}

async function promptLocalImageSource(): Promise<LoadedImageSource> {
  while (true) {
    const inputPath = await promptText(
      "Enter a file or directory path",
      process.cwd(),
    );

    try {
      return await resolveExplicitSource(inputPath, true);
    } catch (error) {
      note(
        error instanceof Error
          ? error.message
          : "Failed to resolve the local image path.",
        "Path rejected",
      );
    }
  }
}

async function promptText(
  message: string,
  initialValue: string,
): Promise<string> {
  assertInteractive(message);
  const value = unwrapPrompt(
    await text({
      message,
      initialValue,
    }),
  ) as string | undefined;
  return (value ?? "").trim();
}

async function promptColor(
  message: string,
  initialValue: string,
): Promise<string> {
  while (true) {
    const value = await promptText(message, initialValue);
    if (isValidColor(value)) return value;
    note(
      "Use a CSS color such as #ffffff, rgb(0 0 0), or transparent.",
      "Invalid color",
    );
  }
}

async function promptConfirm(
  message: string,
  initialValue: boolean,
): Promise<boolean> {
  assertInteractive(message);
  return unwrapPrompt(
    await confirm({
      message,
      initialValue,
    }),
  );
}

async function promptSelect<T extends string>(
  message: string,
  options: Option<T>[],
): Promise<T> {
  assertInteractive(message);
  return unwrapPrompt(
    await select({
      message,
      options,
    }),
  );
}

function unwrapPrompt<T>(value: T | typeof CANCEL_SYMBOL): T {
  if (isCancel(value)) {
    exitGracefully();
  }

  return value;
}

function assertInteractive(message: string): void {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error(
      `Input required but no interactive terminal is available: ${message}. Pass --source, --preset, and --yes to run non-interactively.`,
    );
  }
}

function exitGracefully(): never {
  if (!hasExitedGracefully) {
    hasExitedGracefully = true;
    process.stdout.write("Thanks for using favium\n");
  }

  process.exit(0);
}

function printHelp(): void {
  console.log(`favium

Interactive favicon generator for terminal workflows.

Usage:
  favium
  favium --source ./logo.png --output ./public --preset web-app --yes

Options:
  -h, --help       Show this help message
  -v, --version    Show the current version
  --source         Local file, local directory, or external image URL
  --output         Output directory
  --preset         default | web-app | apple-android | custom
  --recursive      Recursively scan directories for valid images
  -y, --yes        Accept defaults for every prompt (never replaces existing files)
  -f, --force      Replace existing output files with the same names
`);
}

void main();

process.on("SIGINT", () => {
  exitGracefully();
});
