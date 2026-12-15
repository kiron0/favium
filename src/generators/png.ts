import { CanvasResizer, withResizer } from "../utils/resize";
import { assertCanvas, assertCanvasDimensions } from "../utils/canvas";

class Png {
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    assertCanvas(canvas);
    this.canvas = canvas;
  }

  /**
   * Generates a PNG image of specified size
   * @param size - Size in pixels (width and height)
   * @returns Data URL of PNG image
   */
  public generate(size: number): string {
    assertCanvasDimensions(size, size);

    return withResizer(this.canvas, (resizer) => encodePng(resizer, size));
  }
}

export function encodePng(resizer: CanvasResizer, size: number): string {
  return resizer.resize(size, size).toDataURL("image/png");
}

export default Png;
