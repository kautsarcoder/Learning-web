// scripts/patch-app-v3.mjs  (menggantikan patch-app-stack.mjs; aman walau patch lama sudah dijalankan)
// Memasang ke src/App.jsx: (1) tipe soal gaya Duolingo baru, (2) isian "Lengkapi kalimat" yang dinilai saat PERIKSA
// (bukan langsung salah saat diketuk), (3) bulatan "latihan unit sebelumnya" (practice) Intermediate yang statis.
// [lama] Memasang tipe soal gaya Duolingo baru ke src/App.jsx (otomatis, aman: backup + berhenti kalau ada bagian yang tidak cocok).
//   node scripts/patch-app-v3.mjs               -> mengubah src/App.jsx  (backup: src/App.jsx.bak-stack)
//   node scripts/patch-app-v3.mjs path/App.jsx
// Aman dijalankan ulang: bagian yang sudah terpasang dilewati.
import fs from "fs";

const file = process.argv[2] || "src/App.jsx";
let src = fs.readFileSync(file, "utf8");

const EDITS = [
  {
    name: "import StackExercise",
    marker: 'import StackExercise,',
    find: 'import WordOrderBoard from "./WordOrderBoard";',
    to: 'import WordOrderBoard from "./WordOrderBoard";\nimport StackExercise, { STACK_TYPES, gradeStack, WordContextHeader } from "./StackExercise";',
  },
  {
    name: "word_context sebagai soal pilihan",
    marker: '"reading_comprehension", "word_context"]',
    find: 'const CHOICE_TYPES = ["translate_choice", "word_choice", "fill_blank", "listen_choose", "listen_complete", "dialogue_complete", "read_respond", "reading_comprehension"];',
    to: 'const CHOICE_TYPES = ["translate_choice", "word_choice", "fill_blank", "listen_choose", "listen_complete", "dialogue_complete", "read_respond", "reading_comprehension", "word_context"];',
  },
  {
    name: "state lessonStack",
    marker: "const [lessonStack,",
    find: 'const [lessonTextAnswer, setLessonTextAnswer] = useState("");',
    to: 'const [lessonTextAnswer, setLessonTextAnswer] = useState("");\n  const [lessonStack, setLessonStack] = useState({ ready: false, value: null }); // soal gaya Duolingo (StackExercise)\n  const [lessonMatchTextMode, setLessonMatchTextMode] = useState(false); // matching suara -> tampil teks',
  },
  {
    name: "reset state per soal",
    marker: "setLessonStack({ ready: false",
    find: '    setLessonTextAnswer("");\n    setLessonChecked(false);',
    to: '    setLessonTextAnswer("");\n    setLessonStack({ ready: false, value: null });\n    setLessonMatchTextMode(false);\n    setLessonChecked(false);',
  },
  {
    name: "fungsi checkStackAnswer",
    marker: "const checkStackAnswer",
    find: '  // Matching pairs: tap satu kartu kiri, lalu satu kartu kanan.',
    to: `  // Soal gaya Duolingo (beberapa pertanyaan dalam 1 halaman): benar hanya jika SEMUA bagian benar.
  const checkStackAnswer = () => {
    const ex = currentExercise();
    const g = gradeStack(ex, lessonStack.value);
    setLessonChecked(true);
    setLessonCorrect(g.correct);
    sfx.play(g.correct ? "correct" : "wrong");
    recordAnswer(ex, g.correct, g.text);
    if (g.correct) setLessonScore((sc) => sc + 1);
    else if ((ex._retryCount || 0) < 2) requeueMistake(ex);
  };

  // Matching pairs: tap satu kartu kiri, lalu satu kartu kanan.`,
  },
  {
    name: "tombol utama aktif",
    marker: "STACK_TYPES.includes(ex.type)) return lessonStack",
    find: '    if (lessonChecked) return true;\n    if (CHOICE_TYPES.includes(ex.type)) return lessonSelected !== null;',
    to: '    if (lessonChecked) return true;\n    if (STACK_TYPES.includes(ex.type)) return lessonStack.ready;\n    if (CHOICE_TYPES.includes(ex.type)) return lessonSelected !== null;',
  },
  {
    name: "tombol utama = periksa",
    marker: "checkStackAnswer();",
    find: '      else if (ex.type === "translate_write" || ex.type === "listen_type") checkTextAnswer();',
    to: '      else if (ex.type === "translate_write" || ex.type === "listen_type") checkTextAnswer();\n      else if (STACK_TYPES.includes(ex.type)) checkStackAnswer();',
  },
  {
    name: "label tombol PERIKSA",
    marker: "|| STACK_TYPES.includes(ex.type);",
    find: 'const isCheckStyleType = ex.type === "word_order" || ex.type === "translate_write" || ex.type === "listen_type";',
    to: 'const isCheckStyleType = ex.type === "word_order" || ex.type === "translate_write" || ex.type === "listen_type" || STACK_TYPES.includes(ex.type);',
  },
  {
    name: "tampilan word_context + StackExercise",
    marker: "<WordContextHeader",
    find: '          {ex.type === "translate_choice" && (',
    to: `          {ex.type === "word_context" && (
            <WordContextHeader content={ex.content} playWord={playWordAudio} />
          )}

          {STACK_TYPES.includes(ex.type) && (
            <StackExercise key={\`\${ex.id}-\${ex._retryCount || 0}-\${lessonIndex}\`} ex={ex} checked={lessonChecked} onChange={setLessonStack} playWord={playWordAudio} />
          )}

          {ex.type === "translate_choice" && (`,
  },
  {
    name: "matching suara: ketuk kiri memutar audio",
    marker: "ex.content.leftAudio && !lessonMatchTextMode) playWordAudio",
    find: 'onClick={() => tapMatchLeft(p.id)}',
    to: 'onClick={() => { if (ex.content.leftAudio && !lessonMatchTextMode) playWordAudio(p.left); tapMatchLeft(p.id); }}',
  },
  {
    name: "matching suara: isi kartu kiri",
    marker: "ex.content.leftAudio && !lessonMatchTextMode ? (",
    find: '                    <div style={s.lessonOptionLatin}>{p.leftLatin}</div>\n                    <div dir="rtl">{p.left}</div>',
    to: `                    {ex.content.leftAudio && !lessonMatchTextMode ? (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 28 }} aria-label="Audio">
                        <span style={{ fontSize: 18 }}>🔊</span>
                        <svg width="64" height="22" viewBox="0 0 64 22" aria-hidden="true">
                          {[4, 9, 14, 8, 17, 11, 6, 13, 9, 5].map((h, i) => (<rect key={i} x={i * 6.4 + 1} y={11 - h / 2} width="3" height={h} rx="1.5" fill="#1CB0F6" />))}
                        </svg>
                      </div>
                    ) : (
                      <>
                        <div style={s.lessonOptionLatin}>{p.leftLatin}</div>
                        <div dir="rtl">{p.left}</div>
                      </>
                    )}`,
  },
  {
    name: "matching suara: tombol 'tak bisa dengar'",
    marker: "setLessonMatchTextMode(true)",
    find: '          {isChoice && (\n            <div>',
    to: `          {ex.type === "matching_pairs" && ex.content.leftAudio && !lessonMatchTextMode && (
            <div style={{ textAlign: "center", marginTop: 14 }}>
              <button type="button" onClick={() => setLessonMatchTextMode(true)} style={{ background: "none", border: "none", color: "#8a9692", fontWeight: 700, fontSize: 12.5, letterSpacing: 0.4, cursor: "pointer" }}>
                TAK BISA DENGAR SEKARANG
              </button>
            </div>
          )}

          {isChoice && (
            <div>`,
  },
  {
    name: "bulatan practice Intermediate statis",
    optional: true,
    marker: '(l.node_type === "review" || l.node_type === "practice") && exerciseCount > 0',
    find: 'const staticReview = l.node_type === "review" && exerciseCount > 0 && bagian.orderIndex > BEGINNER_BAGIAN_COUNT;',
    to: 'const staticReview = (l.node_type === "review" || l.node_type === "practice") && exerciseCount > 0 && bagian.orderIndex > BEGINNER_BAGIAN_COUNT;',
  },
  {
    name: "daftar tipe isian (dinilai saat PERIKSA)",
    marker: "const DEFERRED_CHOICE_TYPES",
    find: '  const CHOICE_TYPES = [',
    to: '  const DEFERRED_CHOICE_TYPES = ["fill_blank"]; // ketuk kata -> mengisi rumpang; dinilai saat PERIKSA, bukan langsung\n  const CHOICE_TYPES = [',
  },
  {
    name: "selectChoice: isian tidak langsung dinilai",
    marker: "const checkDeferredChoice",
    find: '  const selectChoice = (idx) => {\n    if (lessonChecked) return;\n    const ex = currentExercise();',
    to: `  // Isian "Lengkapi kalimat ini": jawaban baru dinilai saat tombol PERIKSA ditekan.
  const checkDeferredChoice = () => {
    const ex = currentExercise();
    const idx = lessonSelected;
    if (idx === null || lessonChecked) return;
    const correct = getAcceptedIndices(ex).includes(idx);
    setLessonChecked(true);
    setLessonCorrect(correct);
    sfx.play(correct ? "correct" : "wrong");
    recordAnswer(ex, correct, ex.content.options?.[idx]?.text ?? String(idx));
    if (correct) setLessonScore((sc) => sc + 1);
    else if ((ex._retryCount || 0) < 2) requeueMistake(ex);
  };

  const selectChoice = (idx) => {
    if (lessonChecked) return;
    const ex = currentExercise();
    if (DEFERRED_CHOICE_TYPES.includes(ex.type)) { setLessonSelected((cur) => (cur === idx ? null : idx)); return; }`,
  },
  {
    name: "tombol utama memeriksa isian",
    marker: "checkDeferredChoice();",
    find: '      else if (ex.type === "translate_write" || ex.type === "listen_type") checkTextAnswer();',
    to: '      else if (ex.type === "translate_write" || ex.type === "listen_type") checkTextAnswer();\n      else if (DEFERRED_CHOICE_TYPES.includes(ex.type)) checkDeferredChoice();',
  },
  {
    name: "label PERIKSA untuk isian",
    marker: "const isDeferredChoice",
    find: '    const isCheckStyleType = ',
    to: '    const isDeferredChoice = DEFERRED_CHOICE_TYPES.includes(ex.type);\n    const isCheckStyleType = isDeferredChoice || ',
  },
  {
    name: "rumpang terisi kata pilihan",
    marker: "if (!lessonChecked) setLessonSelected(null)",
    find: `                  {ex.content.beforeBlank?.text && renderClickableArabic(ex.content.beforeBlank.text, "before")}
                  <span style={s.lessonBlank} />
                  {ex.content.afterBlank?.text && renderClickableArabic(ex.content.afterBlank.text, "after")}`,
    to: `                  {ex.content.beforeBlank?.text && renderClickableArabic(ex.content.beforeBlank.text, "before")}
                  {(() => {
                    const chosen = lessonSelected !== null ? ex.content.options?.[lessonSelected] : null;
                    if (!chosen) return <span style={{ ...s.lessonBlank, minWidth: 70 }} />;
                    const col = lessonChecked ? (lessonCorrect ? "#6bb58a" : "#e58a8a") : "#d9dfdc";
                    const bg = lessonChecked ? (lessonCorrect ? "#ecf7f0" : "#fdf0ef") : "white";
                    return (
                      <span role="button" onClick={() => { if (!lessonChecked) setLessonSelected(null); }}
                        style={{ display: "inline-block", padding: "0 12px", borderRadius: 10, borderStyle: "solid", borderWidth: "1.5px 1.5px 3px 1.5px", borderColor: col, background: bg, cursor: lessonChecked ? "default" : "pointer", lineHeight: 1.7 }}>
                        {chosen.text}
                      </span>
                    );
                  })()}
                  {ex.content.afterBlank?.text && renderClickableArabic(ex.content.afterBlank.text, "after")}`,
  },
  {
    name: "bank kata (chip) untuk isian",
    marker: "{isChoice && !isDeferredChoice && (",
    find: '          {isChoice && (',
    to: `          {isDeferredChoice && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center", marginTop: 36 }}>
              {ex.content.options.map((opt, i) => {
                const used = lessonSelected === i;
                return (
                  <button key={i} type="button" disabled={lessonChecked || used}
                    onClick={() => { sfx.play("tap"); selectChoice(i); if (opt.text) playWordAudio(opt.text); }}
                    style={{ minWidth: 72, padding: "8px 18px", borderRadius: 14, borderStyle: "solid", borderWidth: "1.5px 1.5px 3px 1.5px", borderColor: used ? "transparent" : "#e3e9e6", background: used ? "#eef1ef" : "white", color: used ? "transparent" : "#1a2421", cursor: used || lessonChecked ? "default" : "pointer", fontSize: 21 }}>
                    {opt.latin && <div style={{ ...s.lessonOptionLatin, color: used ? "transparent" : undefined }}>{opt.latin}</div>}
                    <div dir="rtl">{opt.text}</div>
                  </button>
                );
              })}
            </div>
          )}

          {isChoice && !isDeferredChoice && (`,
  },
];

let applied = 0, skipped = 0;
for (const e of EDITS) {
  if (src.includes(e.marker)) { console.log(`- lewati (sudah terpasang): ${e.name}`); skipped++; continue; }
  const n = src.split(e.find).length - 1;
  if (n === 0 && e.optional) { console.warn(`! dilewati (bagian ini belum ada di App.jsx-mu, pasang dulu PATCH-App-intermediate.md): ${e.name}`); skipped++; continue; }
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
fs.writeFileSync(file + ".bak-stack", fs.readFileSync(file));
fs.writeFileSync(file, src);
console.log(`\nSelesai: ${applied} perubahan dipasang, ${skipped} dilewati. Backup: ${file}.bak-stack`);
