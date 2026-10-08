// Reproducible ustar archive of the complete modified host source for GPL recipients.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const files = [
  "package.json", "package-lock.json", "tsconfig.json", "vite.config.ts",
  "index.html", "README.md", "public/doom/GPL-2.0.txt",
];
function collect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) collect(path);
    else if (entry.isFile()) files.push(path);
  }
}
collect("src");
collect("scripts");
const blocks = [];
for (const path of files.sort()) {
  const data = readFileSync(path);
  const header = Buffer.alloc(512);
  const name = `badge-doom-host/${path}`;
  if (Buffer.byteLength(name) > 100) throw new Error(`Source path too long: ${path}`);
  header.write(name, 0);
  const octal = (value, offset, length) => header.write(value.toString(8).padStart(length - 1, "0") + "\0", offset);
  octal(0o644, 100, 8);
  octal(0, 108, 8); octal(0, 116, 8);
  octal(data.length, 124, 12); octal(0, 136, 12);
  header.fill(32, 148, 156);
  header.write("0", 156);
  header.write("ustar\0", 257); header.write("00", 263);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(checksum.toString(8).padStart(6, "0") + "\0 ", 148);
  blocks.push(header, data, Buffer.alloc((512 - data.length % 512) % 512));
}
blocks.push(Buffer.alloc(1024));
writeFileSync("public/doom/integration-source.tar", Buffer.concat(blocks));
console.log(`Packaged ${files.length} corresponding host source files.`);
