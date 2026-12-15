import { afterEach, describe, expect, it, vi } from "vitest";

import FaviconComposer from "../src/composer/favicon";
import BundleGenerator from "../src/generators/bundle";
import TextIconGenerator from "../src/generators/center";
import IcoGenerator from "../src/generators/ico";
import Resize from "../src/utils/resize";
import {
  createCanvas,
  decodeIco,
  getCanvasOperations,
} from "./support/fake-canvas";

function countCreatedCanvases(task: () => void): HTMLCanvasElement[] {
  const created: HTMLCanvasElement[] = [];
  const original = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tagName: string) => {
    const element = original(tagName);
    created.push(element as HTMLCanvasElement);
    return element;
  });
  task();
  return created;
}

describe("library hardening", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resamples from the original source on repeated resize calls", () => {
    const resize = new Resize(createCanvas(512, 512));

    resize.resize(16, 16);
    const large = resize.resize(256, 256);

    expect(large.width).toBe(256);
    expect(getCanvasOperations(large)).toContain("drawImage:512x512->256x256");
  });

  it("shares downscale steps across every size in a bundle", () => {
    const canvas = createCanvas(512, 512);

    const created = countCreatedCanvases(() => {
      new BundleGenerator(canvas).generate();
    });

    expect(created.length).toBeLessThanOrEqual(9);
  });

  it("releases intermediate canvases once encoding finishes", () => {
    const canvas = createCanvas(512, 512);

    const created = countCreatedCanvases(() => {
      new FaviconComposer(canvas).bundle();
    });

    expect(created.length).toBeGreaterThan(0);
    expect(created.every((item) => item.width === 0 && item.height === 0)).toBe(
      true,
    );
    expect(canvas.width).toBe(512);
  });

  it("keeps the canvas returned by the public resize API intact", () => {
    const created = countCreatedCanvases(() => {
      new Resize(createCanvas(512, 512)).resize(64, 64);
    });
    const returned = created.find((item) => item.width === 64);

    expect(returned).toBeDefined();
    expect(created.filter((item) => item.width === 0)).toHaveLength(2);
  });

  it("collapses duplicate ICO sizes into one directory entry", () => {
    const ico = new IcoGenerator(createCanvas(64, 64)).generate([16, 16, 32]);
    const view = new DataView(decodeIco(ico).buffer);

    expect(view.getUint16(4, true)).toBe(2);
  });

  it("rejects non-array ICO sizes with a TypeError", () => {
    expect(() =>
      new IcoGenerator(createCanvas()).generate("16" as unknown as number[]),
    ).toThrow(TypeError);
  });

  it("validates every bundle size before rendering anything", () => {
    const canvas = createCanvas(64, 64);

    const created = countCreatedCanvases(() => {
      expect(() =>
        new BundleGenerator(canvas).generate({ pngSizes: [32, 0] }),
      ).toThrow(RangeError);
    });

    expect(created).toHaveLength(0);
  });

  it("rejects non-object bundle options", () => {
    expect(() =>
      new BundleGenerator(createCanvas()).generate(
        null as unknown as Record<string, never>,
      ),
    ).toThrow("Bundle options must be an object");
  });

  it("treats undefined text icon options as defaults", () => {
    const generated = TextIconGenerator.generate({
      width: undefined,
      height: 32,
      fontSize: undefined,
    });

    expect(generated.width).toBe(128);
    expect(generated.height).toBe(32);
  });

  it("renders onto canvases without a style object", () => {
    const canvas = createCanvas(32, 32) as HTMLCanvasElement & {
      style?: unknown;
    };
    delete canvas.style;

    expect(() =>
      new TextIconGenerator(canvas).generate({ width: 16, height: 16 }),
    ).not.toThrow();
    expect(canvas.width).toBe(16);
  });

  it("bounds the glyph measurement canvas for huge fonts", () => {
    const created = countCreatedCanvases(() => {
      TextIconGenerator.generate({
        text: "Favium",
        width: 64,
        height: 64,
        fontSize: 100_000,
      });
    });
    const measure = getCanvasOperations(created[1]!);

    expect(created).toHaveLength(2);
    expect(
      measure.some((operation) => operation.startsWith("setTransform")),
    ).toBe(true);
  });

  it("explains missing DOM support instead of throwing a ReferenceError", () => {
    const globalObject = globalThis as { document?: unknown };
    const original = globalObject.document;
    delete globalObject.document;

    try {
      expect(() => TextIconGenerator.generate()).toThrow(
        "Favium requires a browser environment",
      );
    } finally {
      globalObject.document = original;
    }
  });
});
