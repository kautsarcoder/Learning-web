// scripts/patch-ladiz-retry.mjs
// Membuat callLadiz() tahan gateway LadizAI yang kadang membalas 503 saat permintaan datang beruntun:
//   - jeda minimal 3 detik antar-permintaan (tidak menembak gateway beruntun)
//   - backoff panjang saat error 503/502/429/bukan-JSON: 5s, 10s, 20s, 40s, 60s, 60s (sebelumnya cuma 2s, 4s, 6s)
//   - 7 percobaan per permintaan (sebelumnya 5)
//   node scripts/patch-ladiz-retry.mjs                                   -> scripts-generate-vocab/generate-vocab-v2.mjs
//   node scripts/patch-ladiz-retry.mjs path/generate-vocab-v2.mjs
// Aman dijalankan ulang. Backup: <file>.bak-retry. Berhenti tanpa mengubah apa pun kalau potongan kode tidak cocok.
import fs from "fs";

const file = process.argv[2] || "scripts-generate-vocab/generate-vocab-v2.mjs";
let src = fs.readFileSync(file, "utf8");
if (src.includes("ladizBackoffMs")) { console.log("Sudah terpasang, tidak ada yang diubah."); process.exit(0); }

const must = (s, n, what) => {
  const c = src.split(s).length - 1;
  if (c !== n) { console.error(`✗ GAGAL: "${what}" ditemukan ${c}x (seharusnya ${n}x). Tidak ada file yang diubah. Kirim bagian callLadiz ke Claude.`); process.exit(1); }
};

must("async function callLadiz(prompt, maxTokens, attempt = 1) {\n  const model = \"ladiz-core\";\n  const maxAttempts = 5;\n", 1, "awal callLadiz");
must("2000 * attempt", 3, "backoff 2000 * attempt");

// Sisipkan helper SEBELUM deklarasi (termasuk kata "export" kalau ada), supaya callLadiz tetap ter-export.
{
  const DECL = "async function callLadiz(prompt, maxTokens, attempt = 1) {\n  const model = \"ladiz-core\";\n  const maxAttempts = 5;\n";
  const at = src.indexOf(DECL);
  const hasExport = src.slice(Math.max(0, at - 7), at) === "export ";
  const cut = hasExport ? at - 7 : at;
  const helper = `// [RETRY] jeda antar-permintaan + backoff panjang untuk gateway yang kadang 503 saat permintaan beruntun.
let _ladizLastCall = 0;
const LADIZ_MIN_GAP_MS = 3000;
const ladizBackoffMs = (attempt) => Math.min(60000, 5000 * 2 ** (attempt - 1)); // 5s, 10s, 20s, 40s, 60s, 60s
`;
  const decl = (hasExport ? "export " : "") + `async function callLadiz(prompt, maxTokens, attempt = 1) {
  const model = "ladiz-core";
  const maxAttempts = 7;
  { const wait = _ladizLastCall + LADIZ_MIN_GAP_MS - Date.now(); if (wait > 0) await sleep(wait); _ladizLastCall = Date.now(); }
`;
  src = src.slice(0, cut) + helper + decl + src.slice(at + DECL.length);
}
src = src.split("2000 * attempt").join("ladizBackoffMs(attempt)");
fs.writeFileSync(file + ".bak-retry", fs.readFileSync(file));
fs.writeFileSync(file, src);
console.log("✓ Terpasang. Backup:", file + ".bak-retry");
