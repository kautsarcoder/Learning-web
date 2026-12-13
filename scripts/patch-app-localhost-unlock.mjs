// scripts/patch-app-localhost-unlock.mjs
// Di LOCALHOST saja (localhost / 127.0.0.1) SEMUA bulatan Levantine terbuka untuk testing:
//   - bulatan level yang "terkunci" (belum ada soal / practice-review sebelum ada lesson) jadi bisa diklik
//   - mahkota review unit & matahari review Bagian terbuka walau unit/Bagian belum selesai
// Di production (domain asli) TIDAK berubah sama sekali: pakai isLocalDev() yang sudah ada di App.jsx.
//   node scripts/patch-app-localhost-unlock.mjs               -> mengubah src/App.jsx  (backup: src/App.jsx.bak-unlock)
//   node scripts/patch-app-localhost-unlock.mjs path/App.jsx
// Aman dijalankan ulang. Berhenti tanpa mengubah apa pun kalau ada potongan kode yang tidak cocok persis 1x.
import fs from "fs";

const file = process.argv[2] || "src/App.jsx";
let src = fs.readFileSync(file, "utf8");

const EDITS = [
  {
    name: "bulatan level tidak terkunci di localhost",
    marker: 'status: isLocalDev() && status === "locked" ? "current" : status,',
    find: "              return { id: l.id, type: l.node_type, status, reps: 0, segmentsDone: [] };",
    to: '              // [UNLOCK-LOCALHOST] di localhost semua bulatan terbuka (production tidak berubah)\n              return { id: l.id, type: l.node_type, status: isLocalDev() && status === "locked" ? "current" : status, reps: 0, segmentsDone: [] };',
  },
  {
    name: "mahkota review unit terbuka di localhost",
    marker: "const unitDone = isUnitDone(unit) || isLocalDev();",
    find: "const unitDone = isUnitDone(unit);",
    to: "const unitDone = isUnitDone(unit) || isLocalDev(); // [UNLOCK-LOCALHOST]",
  },
  {
    name: "matahari review Bagian terbuka di localhost",
    marker: "const isBagianDone = bagian.progress >= 100 || isLocalDev();",
    find: "const isBagianDone = bagian.progress >= 100;",
    to: "const isBagianDone = bagian.progress >= 100 || isLocalDev(); // [UNLOCK-LOCALHOST]",
  },
];

let applied = 0, skipped = 0;
for (const e of EDITS) {
  if (src.includes(e.marker)) { console.log(`- lewati (sudah terpasang): ${e.name}`); skipped++; continue; }
  const n = src.split(e.find).length - 1;
  if (n !== 1) {
    console.error(`✗ GAGAL pada "${e.name}": potongan kode yang dicari ditemukan ${n}x (harus tepat 1x). Tidak ada file yang diubah.`);
    console.error("  Kirim bagian itu ke Claude supaya patch disesuaikan dengan App.jsx kamu.");
    process.exit(1);
  }
  src = src.replace(e.find, () => e.to);
  console.log(`✓ ${e.name}`);
  applied++;
}
if (applied === 0) { console.log("Tidak ada yang perlu diubah."); process.exit(0); }
fs.writeFileSync(file + ".bak-unlock", fs.readFileSync(file));
fs.writeFileSync(file, src);
console.log(`\nSelesai: ${applied} perubahan dipasang, ${skipped} dilewati. Backup: ${file}.bak-unlock`);
