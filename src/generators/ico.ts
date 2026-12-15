import { CanvasResizer, withResizer } from "../utils/resize";
import {
  assertCanvas,
  base64ToBytes,
  bytesToBase64,
  get2dContext,
} from "../utils/canvas";

const ICON_DIR_HEADER_SIZE = 6;
const ICON_DIR_ENTRY_SIZE = 16;
const BITMAP_INFO_HEADER_SIZE = 40;

/**
 * Generates ICO files from a canvas element, supporting multiple sizes.
 */
class Ico {
  private readonly canvas: HTMLCanvasElement;

  /**
   * Creates an instance of Ico.
   * @param canvas - The source canvas element to generate ICO from.
   * @throws {TypeError} If the parameter is not an HTMLCanvasElement.
   */
  constructor(canvas: HTMLCanvasElement) {
    assertCanvas(canvas);
    this.canvas = canvas;
  }

  /**
   * Generates an ICO file as a data URL with specified sizes.
   * @param sizes - Array of sizes (in pixels) for the ICO images (default: [16, 32, 48]).
   * @returns A data URL representing the ICO file.
   * @throws {RangeError} If any size is not a positive integer between 1 and 256.
   * @throws {Error} If the canvas context is unavailable.
   */
  public generate(sizes: number[] = [16, 32, 48]): string {
    const icoSizes = normalizeIcoSizes(sizes);
    return withResizer(this.canvas, (resizer) => encodeIco(resizer, icoSizes));
  }
}

export function normalizeIcoSizes(sizes: unknown): number[] {
  if (!Array.isArray(sizes)) {
    throw new TypeError("Sizes must be an array of integers");
  }

  if (sizes.length === 0) {
    throw new RangeError("At least one size must be provided");
  }

  if (
    !sizes.every(
      (size): size is number =>
        typeof size === "number" &&
        Number.isInteger(size) &&
        size > 0 &&
        size <= 256,
    )
  ) {
    throw new RangeError("Sizes must be positive integers between 1 and 256");
  }

  return [...new Set(sizes)];
}

export function encodeIco(resizer: CanvasResizer, sizes: number[]): string {
  const iconDirEntries: Uint8Array[] = [];
  const bitmapData: Uint8Array[] = [];
  let bitmapOffset = ICON_DIR_HEADER_SIZE + ICON_DIR_ENTRY_SIZE * sizes.length;

  for (const size of sizes) {
    const resizedCanvas = resizer.resize(size, size);
    const imageData =
      size >= 256
        ? createPngImageData(resizedCanvas)
        : concatBytes([
            createBitmapInfoHeader(size),
            createBitmapImageData(resizedCanvas),
          ]);

    iconDirEntries.push(
      createIconDirEntry(size, imageData.length, bitmapOffset),
    );
    bitmapData.push(imageData);
    bitmapOffset += imageData.length;
  }

  const binary = concatBytes([
    createIconDirHeader(sizes.length),
    ...iconDirEntries,
    ...bitmapData,
  ]);
  return `data:image/x-icon;base64,${bytesToBase64(binary)}`;
}

/**
 * Creates the icon directory header.
 * @param numImages - Number of images in the ICO file.
 * @returns Bytes for the header.
 */
function createIconDirHeader(numImages: number): Uint8Array {
  const bytes = new Uint8Array(ICON_DIR_HEADER_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0, true); // Reserved
  view.setUint16(2, 1, true); // ICO type
  view.setUint16(4, numImages, true); // Image count
  return bytes;
}

/**
 * Creates an icon directory entry.
 * @param size - Image size (width and height).
 * @param bitmapSize - Size of the bitmap data.
 * @param offset - Offset to the bitmap data.
 * @returns Bytes for the entry.
 */
function createIconDirEntry(
  size: number,
  bitmapSize: number,
  offset: number,
): Uint8Array {
  const bytes = new Uint8Array(ICON_DIR_ENTRY_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, size === 256 ? 0 : size); // Width
  view.setUint8(1, size === 256 ? 0 : size); // Height
  view.setUint8(2, 0); // Color count
  view.setUint8(3, 0); // Reserved
  view.setUint16(4, 1, true); // Color planes
  view.setUint16(6, 32, true); // Bits per pixel
  view.setUint32(8, bitmapSize, true); // Image size
  view.setUint32(12, offset, true); // Offset
  return bytes;
}

/**
 * Creates the bitmap info header.
 * @param size - Image size (width and height).
 * @returns Bytes for the header.
 */
function createBitmapInfoHeader(size: number): Uint8Array {
  const bytes = new Uint8Array(BITMAP_INFO_HEADER_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 40, true); // Header size
  view.setInt32(4, size, true); // Width
  view.setInt32(8, 2 * size, true); // Height (doubled for mask)
  view.setUint16(12, 1, true); // Color planes
  view.setUint16(14, 32, true); // Bits per pixel
  view.setUint32(16, 0, true); // Compression
  view.setUint32(20, 0, true); // Image size
  return bytes;
}

/**
 * Creates bitmap image data from a canvas.
 * @param canvas - The canvas to extract data from.
 * @returns Bytes of bitmap data.
 * @throws {Error} If the canvas context is unavailable.
 */
function createBitmapImageData(canvas: HTMLCanvasElement): Uint8Array {
  const ctx = get2dContext(canvas);

  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const rgbaData = imageData.data;
  const maskRowSize = Math.ceil(width / 32) * 4;
  const maskSize = maskRowSize * height;
  const pixelBytes = width * height * 4;
  const bitmap = new Uint8Array(pixelBytes + maskSize); // No transparency

  // Convert RGBA to BGRA and rotate
  for (let y = 0; y < height; y++) {
    const srcRow = y * width * 4;
    const destRow = (height - 1 - y) * width * 4;
    for (let x = 0; x < width * 4; x += 4) {
      const src = srcRow + x;
      const dest = destRow + x;
      bitmap[dest] = rgbaData[src + 2] ?? 0; // B
      bitmap[dest + 1] = rgbaData[src + 1] ?? 0; // G
      bitmap[dest + 2] = rgbaData[src] ?? 0; // R
      bitmap[dest + 3] = rgbaData[src + 3] ?? 0; // A
    }
  }

  return bitmap;
}

/**
 * Creates PNG-compressed image data for large ICO entries.
 */
function createPngImageData(canvas: HTMLCanvasElement): Uint8Array {
  const payload = canvas.toDataURL("image/png").split(",")[1];

  if (!payload) {
    throw new Error("Failed to serialize PNG data");
  }

  return base64ToBytes(payload);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const totalLength = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;

  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }

  return result;
}

export default Ico;
