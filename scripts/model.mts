/**
 * npm run model
 *
 * Fusion 360 export → web-ready GLB for <model-viewer> (PROMPT.md §4.1).
 *
 *   1. Convert assets-src/models/gt27.(fbx|obj|glb|gltf) to GLB
 *      (FBX: FBX2glTF, bundled with the `fbx2gltf` package; OBJ: obj2gltf).
 *   2. Optimise with gltf-transform: the same steps as `gltf-transform optimize`
 *      (dedup, weld, simplify, prune, sparse, WebP textures ≤ 2K, meshopt), except
 *      that material names are kept unique and meshes/nodes are never joined,
 *      flattened or palette-merged, because livery swaps, hotspots and an exploded
 *      view rely on named bodies and materials (DECISIONS.md #29).
 *   3. Report size (target ≤ 6 MB), triangle count, node and material names, and
 *      suggested hotspot positions from node names.
 *   4. Render a poster image with model-viewer in headless Chromium.
 *   5. Point data/vehicle.json at the files (modelPath, posterPath, empty hotspots).
 *
 * Flags: --in <file> --out <file.glb> --no-data --no-poster
 *        --expect-nodes a,b --expect-materials c,d   (used by model:selftest)
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { NodeIO, type Document } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, getBounds, meshopt, prune, resample, simplify, sparse, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const root = path.resolve(import.meta.dirname, "..");
const TARGET_BYTES = 6 * 1024 * 1024;

// ── args ─────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const outPath = path.resolve(root, opt("out") ?? "public/models/gt27.glb");
const updateData = !flag("no-data");
const renderPoster = !flag("no-poster");
const work = path.join(root, ".tmp/model-work");

function fail(msg: string): never {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}

async function findInput(): Promise<string> {
  const given = opt("in");
  if (given) {
    const p = path.resolve(root, given);
    if (!existsSync(p)) fail(`Input not found: ${p}`);
    return p;
  }
  const dir = path.join(root, "assets-src/models");
  const files = existsSync(dir) ? (await readdir(dir)).filter((f) => /\.(fbx|obj|glb|gltf)$/i.test(f)) : [];
  const preferred = files.find((f) => /^gt27\./i.test(f)) ?? (files.length === 1 ? files[0] : undefined);
  if (!preferred) {
    fail(
      files.length
        ? `Several model files in assets-src/models (${files.join(", ")}). Rename the one to use to gt27.fbx (or .obj / .glb).`
        : "No model yet. Export GT27 from Fusion 360 as FBX (or OBJ) to assets-src/models/gt27.fbx, then rerun npm run model.",
    );
  }
  return path.join(dir, preferred);
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(cmd)} exited ${code}\n${out}`))));
  });
}

// ── 1. convert ───────────────────────────────────────────────────────────────
async function toGlb(input: string): Promise<string> {
  const ext = path.extname(input).toLowerCase();
  const raw = path.join(work, "raw.glb");
  if (ext === ".glb" || ext === ".gltf") return input;

  const blenderHelp =
    "Conversion failed. Please export a GLB from Blender instead: import the FBX, then File → Export → glTF 2.0, " +
    "Format: glTF Binary (.glb), and save it as assets-src/models/gt27.glb. Then rerun npm run model.";

  if (ext === ".fbx") {
    const bin = { win32: "Windows_NT/FBX2glTF.exe", darwin: "Darwin/FBX2glTF", linux: "Linux/FBX2glTF" }[process.platform as string];
    const tool = bin && path.join(root, "node_modules/fbx2gltf/bin", bin);
    if (!tool || !existsSync(tool)) fail(`FBX2glTF isn't available for ${process.platform}. ${blenderHelp}`);
    try {
      const log = await run(tool, ["--binary", "--pbr-metallic-roughness", "--compute-normals", "missing", "--input", input, "--output", raw.replace(/\.glb$/, "")]);
      const warnings = log.split("\n").filter((l) => /warning/i.test(l));
      if (warnings.length) console.log(`  FBX2glTF warnings:\n    ${warnings.slice(0, 5).join("\n    ")}`);
    } catch (e) {
      fail(`${(e as Error).message}\n\n${blenderHelp}`);
    }
  } else if (ext === ".obj") {
    try {
      const { default: obj2gltf } = await import("obj2gltf");
      const glb: Buffer = await obj2gltf(input, { binary: true });
      await writeFile(raw, glb);
    } catch (e) {
      fail(`${(e as Error).message}\n\n${blenderHelp}`);
    }
  } else {
    fail(`Unsupported model type ${ext}. Use FBX, OBJ or GLB.`);
  }
  if (!existsSync(raw)) fail(blenderHelp);
  return raw;
}

// ── 2. optimise ──────────────────────────────────────────────────────────────
async function makeIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
}

async function optimise(io: NodeIO, input: string, aggressive: boolean): Promise<Document> {
  const doc = await io.read(input);
  await doc.transform(
    dedup({ keepUniqueNames: true }),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, error: aggressive ? 0.001 : 0.0001, ratio: aggressive ? 0.5 : 0 }),
    resample(),
    prune({ keepAttributes: false, keepIndices: false, keepLeaves: false, keepSolidTextures: false }),
    sparse(),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [2048, 2048] }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  return doc;
}

// ── 3. report ────────────────────────────────────────────────────────────────
const HOTSPOT_HINTS: Record<string, RegExp> = {
  motor: /motor/i,
  battery: /batt|pack|accumulator/i,
  suspension: /susp|damper|shock|a[-_ ]?arm|wishbone|trailing/i,
  brakes: /brake|caliper|rotor|disc/i,
  chassis: /chassis|frame|roll[-_ ]?cage|cage/i,
  cockpit: /cockpit|seat|steering|wheel_s/i,
};

function report(doc: Document) {
  const rootNode = doc.getRoot();
  let triangles = 0;
  for (const mesh of rootNode.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue; // TRIANGLES
      const count = prim.getIndices()?.getCount() ?? prim.getAttribute("POSITION")?.getCount() ?? 0;
      triangles += Math.floor(count / 3);
    }
  const meshNodes = rootNode.listNodes().filter((n) => n.getMesh());
  const materials = rootNode.listMaterials().map((m) => m.getName() || "(unnamed)");
  const suggestions: Record<string, string> = {};
  for (const [key, re] of Object.entries(HOTSPOT_HINTS)) {
    const hit = meshNodes.find((n) => re.test(n.getName()));
    if (hit) {
      const b = getBounds(hit);
      const c = b.min.map((v, i) => ((v + b.max[i]) / 2).toFixed(3));
      suggestions[key] = `${c[0]}m ${c[1]}m ${c[2]}m`;
    }
  }
  const scene = getBounds(rootNode.listScenes()[0]);
  return { triangles, nodes: meshNodes.map((n) => n.getName() || "(unnamed)"), materials, suggestions, bounds: scene };
}

// ── 4. poster ────────────────────────────────────────────────────────────────
async function poster(glbFile: string, out: string) {
  const mv = await readFile(path.join(root, "node_modules/@google/model-viewer/dist/model-viewer.min.js"));
  const glb = await readFile(glbFile);
  const decoder = await readFile(path.join(root, "node_modules/meshoptimizer/meshopt_decoder.cjs"));
  // model-viewer only enables meshopt decoding once meshoptDecoderLocation is set.
  const html = `<!doctype html><html><body style="margin:0;background:transparent">
<script>self.ModelViewerElement = { meshoptDecoderLocation: "/meshopt.js" };</script>
<script type="module" src="/mv.js"></script>
<model-viewer id="mv" src="/model.glb" camera-orbit="-35deg 72deg auto" shadow-intensity="1" exposure="1.05"
  interaction-prompt="none" style="width:1200px;height:900px;background:transparent"></model-viewer>
</body></html>`;
  const server = createServer((req, res) => {
    if (req.url === "/mv.js") res.writeHead(200, { "content-type": "text/javascript" }).end(mv);
    else if (req.url === "/meshopt.js") res.writeHead(200, { "content-type": "text/javascript" }).end(decoder);
    else if (req.url === "/model.glb") res.writeHead(200, { "content-type": "model/gltf-binary" }).end(glb);
    else res.writeHead(200, { "content-type": "text/html" }).end(html);
  });
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as { port: number }).port;
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({
    timeout: 60_000,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    page.setDefaultTimeout(90_000);
    await page.goto(`http://localhost:${port}/`);
    const render = page.evaluate(async () => {
      const el = document.getElementById("mv") as HTMLElement & { loaded: boolean; toDataURL(type: string, q: number): string };
      await customElements.whenDefined("model-viewer");
      if (!el.loaded) await new Promise((r, j) => {
        el.addEventListener("load", r, { once: true });
        el.addEventListener("error", (e) => j(new Error(String((e as unknown as CustomEvent<{ type?: string }>).detail?.type ?? "load error"))), { once: true });
      });
      await new Promise((r) => setTimeout(r, 800)); // let shadows / environment settle
      return el.toDataURL("image/png", 1);
    });
    const dataUrl = await Promise.race([
      render,
      new Promise<never>((_, j) => setTimeout(() => j(new Error("timed out after 90 s rendering the poster")), 90_000)),
    ]);
    const png = Buffer.from(dataUrl.split(",")[1], "base64");
    await sharp(png).trim({ threshold: 1 }).resize({ width: 800, height: 600, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 72, alphaQuality: 80 }).toFile(out);
  } finally {
    await browser.close();
    server.close();
  }
}

// ── 5. data ──────────────────────────────────────────────────────────────────
async function updateVehicleJson(modelUrl: string, posterUrl: string | null, suggestions: Record<string, string>) {
  const file = path.join(root, "data/vehicle.json");
  const json = JSON.parse(await readFile(file, "utf8"));
  json.modelPath = modelUrl;
  if (posterUrl) json.posterPath = posterUrl;
  const filled: string[] = [];
  for (const h of json.hotspots as { key: string; position: string | null }[]) {
    if (h.position === null && suggestions[h.key]) {
      h.position = suggestions[h.key];
      filled.push(h.key);
    }
  }
  await writeFile(file, JSON.stringify(json, null, 2) + "\n");
  return filled;
}

// ── main ─────────────────────────────────────────────────────────────────────
const t0 = Date.now();
const input = await findInput();
console.log(`▸ Model: ${path.relative(root, input)}`);
await rm(work, { recursive: true, force: true });
await mkdir(work, { recursive: true });
await mkdir(path.dirname(outPath), { recursive: true });
// The site loads this decoder for meshopt-compressed models (see vehicle-viewer.tsx).
await mkdir(path.join(root, "public/vendor"), { recursive: true });
await copyFile(path.join(root, "node_modules/meshoptimizer/meshopt_decoder.cjs"), path.join(root, "public/vendor/meshopt_decoder.js"));

const raw = await toGlb(input);
console.log(`▸ Converted to GLB (${((await stat(raw)).size / 1024 / 1024).toFixed(2)} MB before optimising)`);

const io = await makeIO();
let doc = await optimise(io, raw, false);
let bytes = (await io.writeBinary(doc)).byteLength;
if (bytes > TARGET_BYTES) {
  console.log(`  ${(bytes / 1024 / 1024).toFixed(2)} MB is over the 6 MB target, so simplifying harder…`);
  doc = await optimise(io, raw, true);
  bytes = (await io.writeBinary(doc)).byteLength;
}
await io.write(outPath, doc);
const r = report(doc);

console.log(`\n✔ ${path.relative(root, outPath)}`);
console.log(`  Size:      ${(bytes / 1024 / 1024).toFixed(2)} MB ${bytes <= TARGET_BYTES ? "(within 6 MB)" : "⚠ still over 6 MB: hide more internal parts in Fusion and re-export"}`);
console.log(`  Triangles: ${r.triangles.toLocaleString("en-IN")}`);
console.log(`  Mesh nodes (${r.nodes.length}): ${r.nodes.slice(0, 40).join(", ")}${r.nodes.length > 40 ? " …" : ""}`);
console.log(`  Materials (${r.materials.length}): ${r.materials.join(", ")}`);
console.log(`  Bounds (m): min ${r.bounds.min.map((v) => v.toFixed(2)).join(", ")} · max ${r.bounds.max.map((v) => v.toFixed(2)).join(", ")}`);
if (Object.keys(r.suggestions).length) {
  console.log("  Hotspot suggestions from node names:");
  for (const [k, v] of Object.entries(r.suggestions)) console.log(`    ${k.padEnd(11)} ${v}`);
}

// Expectations (self-test)
const expectNodes = opt("expect-nodes")?.split(",") ?? [];
const expectMaterials = opt("expect-materials")?.split(",") ?? [];
const missing = [...expectNodes.filter((n) => !r.nodes.includes(n)), ...expectMaterials.filter((m) => !r.materials.includes(m))];
if (missing.length) fail(`Expected names missing after optimisation: ${missing.join(", ")}`);
if (r.triangles === 0) fail("The optimised model has no triangles. Check that the export includes visible bodies.");

let posterUrl: string | null = null;
if (renderPoster) {
  const posterFile = outPath.replace(/\.glb$/, "-poster.webp");
  try {
    await poster(outPath, posterFile);
    posterUrl = "/" + path.relative(path.join(root, "public"), posterFile).replace(/\\/g, "/");
    console.log(`✔ Poster: ${path.relative(root, posterFile)} (${((await stat(posterFile)).size / 1024).toFixed(0)} KB)`);
  } catch (e) {
    console.warn(`⚠ Poster render failed (${(e as Error).message.split("\n")[0]}). The viewer will use the photo or a plain panel instead.`);
  }
}

if (updateData) {
  const modelUrl = "/" + path.relative(path.join(root, "public"), outPath).replace(/\\/g, "/");
  const filled = await updateVehicleJson(modelUrl, posterUrl, r.suggestions);
  console.log(`✔ data/vehicle.json → modelPath ${modelUrl}${posterUrl ? `, posterPath ${posterUrl}` : ""}`);
  if (filled.length) console.log(`  Filled empty hotspot positions for: ${filled.join(", ")} (check them on /gt27 and adjust)`);
  console.log("\nNext: npm run seed, then look at /gt27. Add liveries' material names (above) to data/variants.json.");
}
if (input !== raw) await copyFile(raw, path.join(work, "converted-before-optimise.glb")).catch(() => {});
console.log(`\nDone in ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
