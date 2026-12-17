import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const dir = "assets/vendor";
await mkdir(dir, { recursive: true });
const sources = await Promise.all(["stage", "room", "portal"].map(name => readFile(`assets/${name}.js`, "utf8")));
const symbols = [...new Set(Array.from(sources.join("\n").matchAll(/\bTHREE\.(\w+)/g), m => m[1]))];
const modules = [
  "postprocessing/EffectComposer", "postprocessing/Pass", "postprocessing/ShaderPass",
  "postprocessing/UnrealBloomPass", "postprocessing/OutputPass", "lines/LineSegments2",
  "lines/LineSegmentsGeometry", "lines/LineMaterial", "loaders/SVGLoader", "loaders/GLTFLoader",
  "objects/Reflector"
];
const contents = [
  `export { ${symbols.join(",")} } from "three";`,
  ...modules.map(path => `export * from "three/examples/jsm/${path}.js";`)
].join("\n");
const bundle = { bundle: true, format: "esm", target: "es2020", minify: true, legalComments: "inline" };
await build({ ...bundle, stdin: { contents, resolveDir: process.cwd() }, outfile: `${dir}/three-r170.js` });
await build({ ...bundle, entryPoints: ["lenis"], outfile: `${dir}/lenis-1.1.13.js` });
await build({ ...bundle, entryPoints: ["three/examples/jsm/libs/meshopt_decoder.module.js"], outfile: `${dir}/meshopt-r170.js` });
const read = path => readFile(`node_modules/${path}`, "utf8");
const mit = await read("three/LICENSE");
const meshopt = mit.replace(/Copyright .*/, "Copyright (C) 2016-2022, by Arseny Kapoulkine (arseny.kapoulkine@gmail.com)");
await writeFile(`${dir}/LICENSES.txt`, `three.js r170\n${mit}\nmeshoptimizer 0.18\n${meshopt}\nLenis 1.1.13\n${await read("lenis/LICENSE")}`);
