import { readFileSync, writeFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("./package/package.json", "utf-8"));

// Generate the exports entries (support for .js and .ts)
const exports = pkg.exports;

for (const [key, value] of Object.entries(exports)) {
  const jsKey = key.replace(/\.ts$/, ".js");
  const jsValue = {
    types: value.replace(/^\.\//, "./build/").replace(/\.ts$/, ".d.ts"),
    import: value.replace(/^\.\//, "./build/").replace(/\.ts$/, ".js"),
  };
  pkg.exports[key] = jsValue;
  pkg.exports[jsKey] = jsValue;
}

// Binary
if (pkg.bin) {
  for (const [key, value] of Object.entries(pkg.bin)) {
    pkg.bin[key] = value.replace(/^\.\//, "./build/").replace(/\.ts$/, ".js");
  }
}

// Remove dev stuff
delete pkg.scripts;
delete pkg.devDependencies;
delete pkg.devEngines;

writeFileSync("./package/package.json", JSON.stringify(pkg, null, 2));
