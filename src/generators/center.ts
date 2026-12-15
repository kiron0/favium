import { TextIconGeneratorOptions } from "../types";
import {
  assertCanvas,
  assertCanvasDimensions,
  createCanvasElement,
  get2dContext,
  MAX_CANVAS_DIMENSION,
  releaseCanvas,
} from "../utils/canvas";

const MAX_MEASURE_DIMENSION = 2048;
const MAX_MEASURE_PIXELS = MAX_MEASURE_DIMENSION * MAX_MEASURE_DIMENSION;

export class TextIconGenerator {
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    assertCanvas(canvas);
    this.canvas = canvas;
  }

  /**
   * Generates an icon on the provided canvas with customizable corner radius and text.
   * @param options - Configuration options for the icon
   * @returns The generated canvas element
   * @throws {Error} If canvas context is unavailable or options are invalid
   */
  public generate(options: TextIconGeneratorOptions = {}): HTMLCanvasElement {
    const ctx = get2dContext(this.canvas);

    // Default options
    const defaults: Required<TextIconGeneratorOptions> = {
      width: 128,
      height: 128,
      text: "F",
      fontColor: "white",
      fontFamily: "Helvetica",
      fontSize: 64,
      fontWeight: "400",
      fontStyle: "normal",
      cornerRadius: 0, // 0 = square by default
      backgroundColor: "black",
      pixelRatio: this.getDefaultPixelRatio(),
    };

    // Merge options with defaults
    const {
      width,
      height,
      text,
      fontColor,
      fontFamily,
      fontSize,
      fontWeight,
      fontStyle,
      cornerRadius,
      backgroundColor,
      pixelRatio,
    } = {
      ...defaults,
      ...withoutUndefined(options),
    };

    // Input validation
    if (!Number.isFinite(width) || width <= 0)
      throw new Error("Width must be a positive number");
    if (!Number.isFinite(height) || height <= 0)
      throw new Error("Height must be a positive number");
    if (!Number.isFinite(fontSize) || fontSize <= 0)
      throw new Error("Font size must be a positive number");
    if (!Number.isFinite(cornerRadius) || cornerRadius < 0)
      throw new Error("Corner radius must be a non-negative number");
    if (
      typeof pixelRatio !== "number" ||
      !Number.isFinite(pixelRatio) ||
      pixelRatio <= 0
    ) {
      throw new Error("Pixel ratio must be a positive number");
    }

    const effectivePixelRatio =
      options.pixelRatio === undefined
        ? Math.min(
            pixelRatio,
            MAX_CANVAS_DIMENSION / width,
            MAX_CANVAS_DIMENSION / height,
          )
        : pixelRatio;
    const physicalWidth = Math.round(width * effectivePixelRatio);
    const physicalHeight = Math.round(height * effectivePixelRatio);
    try {
      assertCanvasDimensions(physicalWidth, physicalHeight);
    } catch {
      throw new RangeError(
        `Rendered canvas must not exceed ${MAX_CANVAS_DIMENSION}x${MAX_CANVAS_DIMENSION}`,
      );
    }

    // Set canvas size for high-DPI displays
    this.canvas.width = physicalWidth;
    this.canvas.height = physicalHeight;
    const style = (this.canvas as { style?: CSSStyleDeclaration }).style;
    if (style) {
      style.width = `${width}px`;
      style.height = `${height}px`;
    }
    ctx.setTransform(effectivePixelRatio, 0, 0, effectivePixelRatio, 0, 0);

    // Draw background with flexible corner radius
    this.drawBackground(ctx, width, height, cornerRadius, backgroundColor);

    // Draw text if provided
    if (text) {
      const font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;
      ctx.fillStyle = fontColor;
      ctx.font = font;
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = "center";

      const offsets = this.measureOffsets(ctx, text, fontSize);
      ctx.fillText(
        text,
        width / 2 + offsets.horizontal,
        height / 2 + offsets.vertical,
      );
    }

    return this.canvas;
  }

  /**
   * Draws the background with a specified corner radius.
   * @param ctx - Canvas 2D rendering context
   * @param width - Canvas width in logical pixels
   * @param height - Canvas height in logical pixels
   * @param cornerRadius - Corner radius in pixels (clamped to fit within bounds)
   * @param backgroundColor - Background fill color
   */
  private drawBackground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    cornerRadius: number,
    backgroundColor: string,
  ): void {
    ctx.fillStyle = backgroundColor;
    const maxRadius = Math.min(width, height) / 2;
    const clampedRadius = Math.min(cornerRadius, maxRadius); // Clamp to avoid exceeding bounds

    if (clampedRadius === 0) {
      // Square (no rounding)
      ctx.fillRect(0, 0, width, height);
    } else {
      // Rounded shape (circle if radius is max)
      ctx.beginPath();
      ctx.moveTo(clampedRadius, 0);
      ctx.arcTo(width, 0, width, height, clampedRadius);
      ctx.arcTo(width, height, 0, height, clampedRadius);
      ctx.arcTo(0, height, 0, 0, clampedRadius);
      ctx.arcTo(0, 0, width, 0, clampedRadius);
      ctx.closePath();
      ctx.fill();
    }
  }

  /**
   * Measures text offsets for precise centering by analyzing pixel data.
   * @param ctx - Canvas 2D rendering context with font settings applied
   * @param text - Text to measure
   * @param fontSize - Font size in pixels
   * @returns Vertical and horizontal offsets for centering
   * @throws {Error} If temporary canvas context is unavailable
   */
  private measureOffsets(
    ctx: CanvasRenderingContext2D,
    text: string,
    fontSize: number,
  ): { vertical: number; horizontal: number } {
    const naturalWidth = Math.max(1, 2 * ctx.measureText(text).width || 1);
    const naturalHeight = Math.max(1, 2 * fontSize);
    const scale = Math.min(
      1,
      MAX_MEASURE_DIMENSION / naturalWidth,
      MAX_MEASURE_DIMENSION / naturalHeight,
      Math.sqrt(MAX_MEASURE_PIXELS / (naturalWidth * naturalHeight)),
    );

    const tempCanvas = createCanvasElement(
      Math.max(1, Math.floor(naturalWidth * scale)),
      Math.max(1, Math.floor(naturalHeight * scale)),
    );

    try {
      const tempCtx = get2dContext(tempCanvas);
      const tempWidth = tempCanvas.width;
      const tempHeight = tempCanvas.height;

      tempCtx.font = ctx.font;
      tempCtx.textBaseline = "alphabetic";
      tempCtx.textAlign = "center";
      tempCtx.fillStyle = "white";
      if (scale < 1) {
        tempCtx.setTransform(scale, 0, 0, scale, 0, 0);
      }
      tempCtx.fillText(text, tempWidth / 2 / scale, tempHeight / 2 / scale);

      const data = tempCtx.getImageData(0, 0, tempWidth, tempHeight).data;
      const bounds = findOpaqueBounds(data, tempWidth, tempHeight);

      const canvasCenterY = tempHeight / 2;
      const canvasCenterX = tempWidth / 2;
      const textCenterY = bounds
        ? bounds.top + (bounds.bottom - bounds.top) / 2
        : canvasCenterY;
      const textCenterX = bounds
        ? bounds.left + (bounds.right - bounds.left) / 2
        : canvasCenterX;

      return {
        vertical: (canvasCenterY - textCenterY) / scale,
        horizontal: (canvasCenterX - textCenterX) / scale,
      };
    } finally {
      releaseCanvas(tempCanvas);
    }
  }

  /**
   * Static method to create and generate an icon on a new canvas.
   * @param options - Configuration options for the icon
   * @returns The generated canvas element
   */
  static generate(options: TextIconGeneratorOptions = {}): HTMLCanvasElement {
    const canvas = createCanvasElement();
    const generator = new TextIconGenerator(canvas);
    return generator.generate(options);
  }

  private getDefaultPixelRatio(): number {
    if (
      typeof globalThis.devicePixelRatio === "number" &&
      Number.isFinite(globalThis.devicePixelRatio) &&
      globalThis.devicePixelRatio > 0
    ) {
      return globalThis.devicePixelRatio;
    }

    return 1;
  }
}

function withoutUndefined(
  options: TextIconGeneratorOptions,
): TextIconGeneratorOptions {
  return Object.fromEntries(
    Object.entries(options).filter(([, value]) => value !== undefined),
  );
}

function findOpaqueBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): { top: number; bottom: number; left: number; right: number } | undefined {
  let top = -1;
  let bottom = -1;
  let left = width;
  let right = -1;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let first = -1;
    for (let x = 0; x < width; x++) {
      if (data[4 * (row + x)] === 255) {
        first = x;
        break;
      }
    }
    if (first === -1) continue;

    if (top === -1) top = y;
    bottom = y;
    if (first < left) left = first;

    for (let x = width - 1; x > right && x >= first; x--) {
      if (data[4 * (row + x)] === 255) {
        right = x;
        break;
      }
    }
  }

  return top === -1 ? undefined : { top, bottom, left, right };
}

export default TextIconGenerator;
