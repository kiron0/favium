import { encodeIco, normalizeIcoSizes } from "./ico";
import {
  BundleGeneratorOptions,
  GeneratedImageBundle,
  ImageBundleOptions,
} from "../types";
import { encodePng } from "./png";
import { assertCanvas, assertCanvasDimensions } from "../utils/canvas";
import { withResizer } from "../utils/resize";

const DEFAULT_ICO_SIZES = [16, 32, 48];
const DEFAULT_PNG_SIZES = [16, 32, 150, 180, 192, 512];
const PNG_SIZE_KEYS: Partial<Record<number, keyof ImageBundleOptions>> = {
  16: "png16",
  32: "png32",
  150: "png150",
  180: "png180",
  192: "png192",
  512: "png512",
};

class Bundle {
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    assertCanvas(canvas);
    this.canvas = canvas;
  }

  /**
   * Generates a bundle of various image formats and sizes
   * @returns Object containing ICO and PNG data URLs
   */
  public generate(): ImageBundleOptions;
  public generate(options: BundleGeneratorOptions): GeneratedImageBundle;
  public generate(
    options: BundleGeneratorOptions = {},
  ): ImageBundleOptions | GeneratedImageBundle {
    assertOptionsObject(options);

    const icoSizes = normalizeIcoSizes(options.icoSizes ?? DEFAULT_ICO_SIZES);
    const pngSizes = normalizePngSizes(options.pngSizes ?? DEFAULT_PNG_SIZES);

    return withResizer(this.canvas, (resizer) => {
      const bundle: GeneratedImageBundle = {
        ico: encodeIco(resizer, icoSizes),
        pngs: {},
      };

      for (const size of pngSizes) {
        const png = encodePng(resizer, size);
        bundle.pngs[size] = png;

        const key = PNG_SIZE_KEYS[size];
        if (key) {
          bundle[key] = png;
        }
      }

      return bundle;
    });
  }
}

function assertOptionsObject(
  value: unknown,
): asserts value is BundleGeneratorOptions {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("Bundle options must be an object");
  }
}

function normalizePngSizes(sizes: unknown): number[] {
  if (!Array.isArray(sizes)) {
    throw new TypeError("PNG sizes must be an array of integers");
  }

  const values: number[] = [];
  for (const size of sizes as unknown[]) {
    if (typeof size !== "number") {
      throw new RangeError("Width and height must be finite integers");
    }
    assertCanvasDimensions(size, size);
    values.push(size);
  }

  return [...new Set(values)];
}

export default Bundle;
