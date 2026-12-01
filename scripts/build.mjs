// Bundle the three browser screens (TypeScript + three.js + the film's engine) into public/dist.
//   node scripts/build.mjs           one build
//   node scripts/build.mjs --watch   rebuild on change
import * as esbuild from "esbuild";

const watch = process.argv.includes("--watch");
const opts = {
  entryPoints: { screen: "client/screen/main.ts", phone: "client/phone/main.ts", host: "client/host/main.ts" },
  outdir: "public/dist",
  bundle: true,
  format: "esm",
  target: "es2020",
  minify: !watch,
  sourcemap: true,
  logLevel: "info",
  legalComments: "none",
};
if (watch) await (await esbuild.context(opts)).watch();
else await esbuild.build(opts);
