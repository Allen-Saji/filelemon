import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, extname } from "node:path";

const root = dirname(
  createRequire(import.meta.url).resolve("pdfjs-dist/package.json"),
);
const types = {
  ".wasm": "application/wasm",
  ".js": "text/javascript",
  ".ttf": "font/ttf",
};
export async function getStaticPaths() {
  const paths = [];
  for (const dir of ["standard_fonts", "cmaps", "wasm", "iccs"]) {
    for (const file of await readdir(join(root, dir))) {
      if (file.startsWith("quickjs")) continue;
      paths.push({ params: { path: dir + "/" + file } });
    }
  }
  return paths;
}
export const GET = async ({ params }) => {
  const key = params.path;
  const bytes = await readFile(join(root, key));
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": types[extname(key)] || "application/octet-stream",
    },
  });
};
