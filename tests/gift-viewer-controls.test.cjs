const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const viewer = fs.readFileSync(
  path.join(__dirname, "..", "lib", "gift-viewer-html.ts"),
  "utf8",
);

test("3D gift models only rotate horizontally", () => {
  const objViewer = viewer.slice(
    viewer.indexOf("function buildObjViewerHtml"),
    viewer.indexOf("function buildGltfViewerHtml"),
  );
  const gltfViewer = viewer.slice(
    viewer.indexOf("function buildGltfViewerHtml"),
    viewer.indexOf("export function buildGiftViewerHtml"),
  );

  for (const source of [objViewer, gltfViewer]) {
    assert.match(source, /controls\.enableRotate = true/);
    assert.match(source, /controls\.enablePan = false/);
    assert.match(source, /controls\.enableZoom = false/);
    assert.match(source, /controls\.minPolarAngle = Math\.PI \/ 2/);
    assert.match(source, /controls\.maxPolarAngle = Math\.PI \/ 2/);
    assert.doesNotMatch(source, /controls\.enablePan = true/);
    assert.doesNotMatch(source, /controls\.enableZoom = true/);
  }
});
