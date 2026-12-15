import {
  assertCanvas,
  assertCanvasDimensions,
  createCanvasElement,
  get2dContext,
  releaseCanvas,
} from "./canvas";

export class CanvasResizer {
  private readonly levels: HTMLCanvasElement[];
  private readonly outputs = new Map<string, HTMLCanvasElement>();
  private readonly created = new Set<HTMLCanvasElement>();

  constructor(private readonly source: HTMLCanvasElement) {
    this.levels = [source];
  }

  public resize(width: number, height: number): HTMLCanvasElement {
    assertCanvasDimensions(width, height);

    const key = `${width}x${height}`;
    const cached = this.outputs.get(key);
    if (cached) return cached;

    let current = this.source;
    let level = 0;

    while (current.width / 2 >= width && current.height / 2 >= height) {
      level += 1;
      const next =
        this.levels[level] ??
        this.draw(
          current,
          Math.floor(current.width / 2),
          Math.floor(current.height / 2),
        );
      this.levels[level] = next;
      current = next;
    }

    const result =
      current.width === width && current.height === height
        ? current
        : this.draw(current, width, height);

    this.outputs.set(key, result);
    return result;
  }

  public release(keep?: HTMLCanvasElement): void {
    for (const canvas of this.created) {
      if (canvas !== keep) releaseCanvas(canvas);
    }
    this.created.clear();
    this.outputs.clear();
    this.levels.length = 1;
  }

  private draw(
    source: HTMLCanvasElement,
    width: number,
    height: number,
  ): HTMLCanvasElement {
    const canvas = createCanvasElement(width, height);
    const context = get2dContext(canvas);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, width, height);
    this.created.add(canvas);
    return canvas;
  }
}

export function withResizer<T>(
  canvas: HTMLCanvasElement,
  task: (resizer: CanvasResizer) => T,
): T {
  const resizer = new CanvasResizer(canvas);
  try {
    return task(resizer);
  } finally {
    resizer.release();
  }
}

class Resize {
  private readonly canvas: HTMLCanvasElement;

  /**
   * Creates an instance of Resize.
   * @param canvas - The source canvas element to resize.
   * @throws {TypeError} If the parameter is not an HTMLCanvasElement.
   */
  constructor(canvas: HTMLCanvasElement) {
    assertCanvas(canvas);
    this.canvas = canvas;
  }

  /**
   * Generates a resized canvas element with specified dimensions.
   * @param width - The desired width of the canvas.
   * @param height - The desired height of the canvas.
   * @returns The resized canvas element.
   * @throws {RangeError} If width or height is not a positive integer.
   */
  public resize(width: number, height: number): HTMLCanvasElement {
    const resizer = new CanvasResizer(this.canvas);
    let result: HTMLCanvasElement | undefined;
    try {
      result = resizer.resize(width, height);
      return result;
    } finally {
      resizer.release(result);
    }
  }
}

export default Resize;
