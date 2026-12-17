// Build a single console-uploadable SAM template with the Vite output in Lambda.
import { readFile, writeFile, readdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { transformWithEsbuild } from "vite";
import assert from "node:assert/strict";
const files = [
  "index.html",
  ...(await readdir("dist/assets")).map((x) => "assets/" + x),
];
const assets = {};
for (const file of files) {
  assert(/^(index\.html|assets\/[\w-]+\.(js|css))$/.test(file));
  assets[file] = gzipSync(await readFile("dist/" + file)).toString("base64");
}
const source = (await readFile("api.mjs", "utf8")).replace(
  'import { readAsset } from "./assets.mjs";',
  `
import {gunzipSync} from "node:zlib";
const assets = ${JSON.stringify(assets)};
function readAsset(name) {
  if (!Object.hasOwn(assets,name)) throw Object.assign(new Error("Missing asset"),{code:"ENOENT"});
  return gunzipSync(Buffer.from(assets[name],"base64")).toString("utf8");
}`,
);
assert(!source.includes("./assets.mjs"));
const { code } = await transformWithEsbuild(source, "api.js", {
  format: "cjs",
  target: "node24",
  platform: "node",
  sourcemap: false,
});
const yaml = (await readFile("template.yaml", "utf8"))
  .replace("Handler: api.handler", "Handler: index.handler")
  .replace(
    "CodeUri: .stage/",
    () =>
      "InlineCode: |\n" +
      code
        .trimEnd()
        .split("\n")
        .map((line) => "        " + line)
        .join("\n"),
  );
assert(
  yaml.includes("InlineCode: |") &&
    yaml.includes("Handler: index.handler") &&
    Buffer.byteLength(yaml) < 1000000,
);
await writeFile("dist/BlanketRun-Mumbai.yaml", yaml);
console.log("CloudFormation upload ready:", Buffer.byteLength(yaml), "bytes");
