// scripts/patch-app-nearmiss.mjs
// Soal SUSUN KATA (word_order: susun kalimat Arab ATAU terjemahannya) gaya Duolingo:
// kalau susunan kata "nyaris benar" (kurang/lebih/salah 1 kata, atau 2 kata bertukar tempat), pemeriksaan
// pertama TIDAK dihitung salah: muncul banner kuning "Nyaris! Coba lagi." + tombol LANJUTKAN, kata-katamu tetap
// di papan supaya bisa dibetulkan. Tidak mengurangi skor, tidak masuk riwayat salah, tidak diulang di antrean.
// Kesempatan ini hanya sekali per soal; PERIKSA kedua dinilai seperti biasa.
//   node scripts/patch-app-nearmiss.mjs               -> mengubah src/App.jsx  (backup: src/App.jsx.bak-nearmiss)
//   node scripts/patch-app-nearmiss.mjs path/App.jsx
// Aman dijalankan ulang. Berhenti tanpa mengubah apa pun kalau ada potongan kode yang tidak cocok persis 1x.
import fs from "fs";

const file = process.argv[2] || "src/App.jsx";
let src = fs.readFileSync(file, "utf8");

const EDITS = [
  {
    name: "state lessonNearMiss",
    marker: "const [lessonNearMiss, setLessonNearMiss]",
    find: "  const [lessonBuiltWords, setLessonBuiltWords] = useState([]);\n",
    to: "  const [lessonBuiltWords, setLessonBuiltWords] = useState([]);\n  // [NEARMISS] susunan kata nyaris benar -> banner kuning \"Nyaris! Coba lagi.\" (sekali per soal, tidak dihitung salah)\n  const [lessonNearMiss, setLessonNearMiss] = useState(false);\n  const nearMissUsedRef = useRef(false);\n",
  },
  {
    name: "reset per soal",
    marker: "setLessonNearMiss(false); nearMissUsedRef.current = false;",
    find: "    setLessonSelectedTileIdx(null); // batal seleksi tukar-posisi tiap pindah soal\n",
    to: "    setLessonSelectedTileIdx(null); // batal seleksi tukar-posisi tiap pindah soal\n    setLessonNearMiss(false); nearMissUsedRef.current = false;\n",
  },
  {
    name: "deteksi nyaris benar di checkBuiltAnswer",
    marker: "// [NEARMISS] jarak antar urutan kata",
    find: "    const correct = candidates.some((c) => JSON.stringify(c) === builtJson);\n    setLessonChecked(true);\n",
    to: `    const correct = candidates.some((c) => JSON.stringify(c) === builtJson);
    // [NEARMISS] jarak antar urutan kata (sisip/hapus/ganti 1 kata, atau 2 kata bertukar) <= 1 -> "Nyaris!"
    if (!correct && !nearMissUsedRef.current) {
      const wordDist = (a, b) => {
        const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
        for (let j = 1; j <= b.length; j++) d[0][j] = j;
        for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
          d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
        return d[a.length][b.length];
      };
      const close = built.length >= 2 && candidates.some((c) => Array.isArray(c) && c.length >= 3 && wordDist(built, c) <= 1);
      if (close) { nearMissUsedRef.current = true; setLessonNearMiss(true); sfx.play("tap"); return; }
    }
    setLessonChecked(true);
`,
  },
  {
    name: "tombol LANJUTKAN menutup banner",
    marker: "if (lessonNearMiss) { setLessonNearMiss(false); return; }",
    find: "    if (!lessonChecked) {\n      if (ex.type === \"word_order\") checkBuiltAnswer();\n",
    to: "    if (lessonNearMiss) { setLessonNearMiss(false); return; }\n    if (!lessonChecked) {\n      if (ex.type === \"word_order\") checkBuiltAnswer();\n",
  },
  {
    name: "warna bar bawah",
    marker: '"#fff4d6"',
    find: 'background: lessonChecked ? (lessonCorrect ? "#eaf7d9" : "#fdeceb") : "white" }}>',
    to: 'background: lessonNearMiss ? "#fff4d6" : lessonChecked ? (lessonCorrect ? "#eaf7d9" : "#fdeceb") : "white" }}>',
  },
  {
    name: "banner Nyaris!",
    marker: "ls-feedback-near",
    find: '            {lessonChecked && (\n              <div className={`ls-feedback ${lessonCorrect',
    to: '            {lessonNearMiss && !lessonChecked && (\n              <div className="ls-feedback ls-feedback-near" role="status" aria-live="polite" style={{ ...s.lessonFeedback, color: "#C98A00" }}>\n                {uiLang === "en" ? "Almost! Try again." : "Nyaris! Coba lagi."}\n              </div>\n            )}\n            {lessonChecked && (\n              <div className={`ls-feedback ${lessonCorrect',
  },
  {
    name: "label tombol",
    marker: "lessonNearMiss ? t(\"btnContinue\"",
    find: '{lessonChecked ? t("btnContinue", uiLang) : (isCheckStyleType',
    to: '{lessonNearMiss ? t("btnContinue", uiLang) : lessonChecked ? t("btnContinue", uiLang) : (isCheckStyleType',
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
fs.writeFileSync(file + ".bak-nearmiss", fs.readFileSync(file));
fs.writeFileSync(file, src);
console.log(`\nSelesai: ${applied} perubahan dipasang, ${skipped} dilewati. Backup: ${file}.bak-nearmiss`);
