export const MAX_CANVAS_DIMENSION = 4096;
export const MAX_CANVAS_PIXELS = MAX_CANVAS_DIMENSION * MAX_CANVAS_DIMENSION;

export function assertCanvas(
  value: unknown,
): asserts value is HTMLCanvasElement {
  if (
    typeof value !== "object" ||
    value === null ||
    !("width" in value) ||
    typeof value.width !== "number" ||
    !("height" in value) ||
    typeof value.height !== "number" ||
    !("getContext" in value) ||
    typeof value.getContext !== "function" ||
    !("toDataURL" in value) ||
    typeof value.toDataURL !== "function"
  ) {
    throw new TypeError("Parameter must be an HTMLCanvasElement");
  }

  assertCanvasDimensions(value.width, value.height);
}

export function assertCanvasDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    throw new RangeError("Width and height must be finite integers");
  }
  if (width <= 0 || height <= 0) {
    throw new RangeError("Width and height must be positive");
  }
  if (
    width > MAX_CANVAS_DIMENSION ||
    height > MAX_CANVAS_DIMENSION ||
    width * height > MAX_CANVAS_PIXELS
  ) {
    throw new RangeError(
      `Canvas dimensions must not exceed ${MAX_CANVAS_DIMENSION}x${MAX_CANVAS_DIMENSION}`,
    );
  }
}

export function createCanvasElement(
  width?: number,
  height?: number,
): HTMLCanvasElement {
  if (
    typeof document === "undefined" ||
    typeof document.createElement !== "function"
  ) {
    throw new Error(
      "Favium requires a browser environment with document.createElement",
    );
  }

  const canvas = document.createElement("canvas");
  if (width !== undefined) canvas.width = width;
  if (height !== undefined) canvas.height = height;
  return canvas;
}

export function get2dContext(
  canvas: HTMLCanvasElement,
): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Failed to get 2D context");
  }
  return context;
}

export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(offset, offset + chunkSize) as unknown as number[],
    );
  }

  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}
