// scripts/patch-app-review.mjs
// Bulatan 4 (latihan) & 5 (review) Levantine INTERMEDIATE jadi STATIS (soal tersimpan dari generator, bukan adaptif),
// dan bulatan REVIEW memunculkan lagi soal asli di unit itu yang paling sering dijawab SALAH oleh user (login):
//   soal-soal itu ditaruh di depan (paling sering salah dulu), sisanya diisi soal review statis bawaan; jumlah soal
//   per sesi tetap. Tamu / user tanpa kesalahan -> soal review bawaan seperti biasa.
// Butuh endpoint baru api/unit-mistakes.js (taruh di folder api/ lalu deploy).
// Bagian 1-10 (Beginner) TIDAK berubah: practice/review di sana tetap adaptif.
//   node scripts/patch-app-review.mjs               -> mengubah src/App.jsx  (backup: src/App.jsx.bak-review)
//   node scripts/patch-app-review.mjs path/App.jsx
// Aman dijalankan ulang. Berhenti tanpa mengubah apa pun kalau ada potongan kode yang tidak cocok persis 1x.
import fs from "fs";

const file = process.argv[2] || "src/App.jsx";
let src = fs.readFileSync(file, "utf8");

const EDITS = [
  {
    name: "status practice/review Intermediate = statis",
    marker: 'levelOfBagian(bagian.orderIndex) !== "intermediate";',
    find: 'const isAdaptiveType = l.node_type === "practice" || l.node_type === "review";',
    to: 'const isAdaptiveType = (l.node_type === "practice" || l.node_type === "review") && levelOfBagian(bagian.orderIndex) !== "intermediate";',
  },
  {
    name: "startLesson: tandai bulatan statis Intermediate",
    marker: "const staticCircle = !!bagian",
    find: '    const segmentNumber = (level.type === "practice" || level.type === "review") ? undefined : nextSegmentFor(level);\n    let levelWithSegment = segmentNumber ? { ...level, segmentNumber } : level;\n',
    to: '    // [REVIEW] Intermediate: practice (bulatan 4) & review (bulatan 5) STATIS, 1 segmen.\n    const staticCircle = !!bagian && levelOfBagian(bagian.orderIndex) === "intermediate" && (level.type === "practice" || level.type === "review");\n    const segmentNumber = staticCircle ? 1 : ((level.type === "practice" || level.type === "review") ? undefined : nextSegmentFor(level));\n    let levelWithSegment = segmentNumber ? { ...level, segmentNumber } : level;\n    if (staticCircle) levelWithSegment = { ...levelWithSegment, staticCircle: true, unitLevelIds: ((unit && unit.levels) || []).map((l) => l.id) };\n',
  },
  {
    name: "getExercisesForLevel: jangan adaptif untuk bulatan statis",
    marker: "&& !level.staticCircle) {",
    find: '      if (level.type === "practice" || level.type === "review") {\n        if (!currentUser?.id) {',
    to: '      if ((level.type === "practice" || level.type === "review") && !level.staticCircle) {\n        if (!currentUser?.id) {',
  },
  {
    name: "review statis: tanpa cache + soal sering-salah di depan",
    marker: "const personalizedReview",
    find: '      const cacheKey = `ls_exercises_cache_v2_${level.id}_seg${segmentNumber}`;',
    to: '      // [REVIEW] review Intermediate (user login) dipersonalisasi tiap dimainkan -> jangan dipakai cache sesi.\n      const personalizedReview = !!(level.staticCircle && level.type === "review" && currentUser?.id);\n      const cacheKey = `ls_exercises_cache_v2_${level.id}_seg${segmentNumber}${personalizedReview ? "_p" + Date.now() : ""}`;',
  },
  {
    name: "review statis: ambil soal yang sering salah",
    marker: "/api/unit-mistakes?user_id=",
    find: '      const rows = await apiGet(`/api/exercises?level_id=${level.id}&segment_number=${segmentNumber}`);\n      const result = (rows || [])',
    to: `      let rows = await apiGet(\`/api/exercises?level_id=\${level.id}&segment_number=\${segmentNumber}\`);
      if (personalizedReview) {
        try {
          const weak = await apiGet(\`/api/unit-mistakes?user_id=\${currentUser.id}&level_ids=\${(level.unitLevelIds || [level.id]).join(",")}&limit=8\`);
          if (Array.isArray(weak) && weak.length > 0) {
            const base = rows || [];
            const weakIds = new Set(weak.map((w) => w.id));
            const total = Math.max(base.length, weak.length);
            // paling sering salah dulu (order_index negatif), sisanya soal review bawaan sampai jumlah sesi tetap
            rows = [...weak.map((w, i) => ({ ...w, order_index: -1000 + i })), ...base.filter((r) => !weakIds.has(r.id))].slice(0, total);
          }
        } catch (e) { console.warn("unit-mistakes gagal, pakai soal review bawaan:", e.message); }
      }
      const result = (rows || [])`,
  },
  {
    name: "review statis: jangan simpan ke cache sesi",
    marker: "if (typeof window !== \"undefined\" && !personalizedReview) {",
    find: '      if (typeof window !== "undefined") {\n        try { window.sessionStorage.setItem(cacheKey, JSON.stringify(result)); } catch (e) { /* storage penuh, gak masalah */ }\n      }\n      return result;\n    },\n\n    // Soal "Review Vocabularies" 1 Unit.',
    to: '      if (typeof window !== "undefined" && !personalizedReview) {\n        try { window.sessionStorage.setItem(cacheKey, JSON.stringify(result)); } catch (e) { /* storage penuh, gak masalah */ }\n      }\n      return result;\n    },\n\n    // Soal "Review Vocabularies" 1 Unit.',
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
fs.writeFileSync(file + ".bak-review", fs.readFileSync(file));
fs.writeFileSync(file, src);
console.log(`\nSelesai: ${applied} perubahan dipasang, ${skipped} dilewati. Backup: ${file}.bak-review`);
