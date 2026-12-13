// scripts/patch-ladiz-fix-export.mjs
// Memulihkan generate-vocab-v2.mjs yang rusak oleh versi lama patch-ladiz-retry/stream
// (error: "does not provide an export named 'callLadiz'"): mengembalikan `export` ke callLadiz.
//   node scripts/patch-ladiz-fix-export.mjs                   -> scripts-generate-vocab/generate-vocab-v2.mjs
// Aman dijalankan ulang. Backup: <file>.bak-fixexport
import fs from "fs";
const file = process.argv[2] || "scripts-generate-vocab/generate-vocab-v2.mjs";
let src = fs.readFileSync(file, "utf8");
const before = src;
src = src.replace(/export (\/\/ \[(?:RETRY|STREAM)\])/g, "$1");                                   // "export" nyasar ke komentar
src = src.replace(/(^|\n)async function callLadiz\(/, "$1export async function callLadiz(");       // pulihkan export
if (!/export async function callLadiz\(/.test(src)) { console.error("✗ callLadiz tidak ditemukan; tidak ada yang diubah."); process.exit(1); }
if (src === before) { console.log("Sudah benar, tidak ada yang diubah."); process.exit(0); }
fs.writeFileSync(file + ".bak-fixexport", before);
fs.writeFileSync(file, src);
console.log("✓ Dipulihkan: callLadiz kembali ter-export. Backup:", file + ".bak-fixexport");
