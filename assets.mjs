import { readFile } from "node:fs/promises";
export const readAsset = (name) =>
  readFile(new URL("./dist/" + name, import.meta.url), "utf8");
