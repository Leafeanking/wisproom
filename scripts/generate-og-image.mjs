import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const WIDTH = 1200;
const HEIGHT = 630;
const htmlPath = path.resolve("scripts/og-card.html");
const outPath = path.resolve("public/og-image.png");

function readPngSize(buffer) {
  // PNG signature is 8 bytes, followed by IHDR length (4), "IHDR" (4), width (4), height (4)
  if (buffer.length < 24 || buffer.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("Generated file is not a valid PNG with an IHDR chunk");
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
  });

  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await page.screenshot({ path: outPath, type: "png" });
} finally {
  await browser?.close();
}

const bytes = fs.readFileSync(outPath);
const { width, height } = readPngSize(bytes);
if (width !== WIDTH || height !== HEIGHT) {
  throw new Error(
    `Expected ${WIDTH}x${HEIGHT} PNG, got ${width}x${height} at ${outPath}`
  );
}

console.log(
  `Generated ${path.relative(process.cwd(), outPath)} (${width}x${height}, ${(
    bytes.length / 1024
  ).toFixed(1)} KB)`
);
