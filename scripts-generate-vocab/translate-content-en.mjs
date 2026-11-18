// scripts/translate-content-en.mjs
//
//   node scripts/translate-content-en.mjs [--limit N]
//   node scripts/translate-content-en.mjs --preview 5          (terjemahkan 5 saja, TAMPILKAN hasilnya, tidak menyimpan)
//   node scripts/translate-content-en.mjs --redo word_order    (kosongkan content_en tipe itu, lalu terjemahkan ulang)
//   node scripts/translate-content-en.mjs --redo vocab,fill_blank,dialogue_complete
//   node scripts/translate-content-en.mjs --bagian 12                         (hanya Bagian 12)
//   node scripts/translate-content-en.mjs --bagian 11 --redo word_order,fill_blank,vocab   (perbaiki Bagian 11 saja)
//
// Isi vocab_items.arti_en dan exercises.content_en dari konten Indonesia yang SUDAH ADA.
//
// VERSI 2 — memperbaiki masalah grammar versi lama:
//   * SUSUN KATA (word_order, arah ke Indonesia) TIDAK lagi diterjemahkan per kata (itu menghasilkan
//     "I not want drink coffee" / "house big" dan membuat tile jawaban tidak cocok dengan bank).
//     Sekarang: KALIMAT UTUH diterjemahkan -> dipecah jadi tile Inggris. Bank = tile jawaban + pengecoh
//     (pengecoh diterjemahkan 1 kata, dibuang bila sama dengan tile jawaban). PROGRAM memastikan semua tile
//     jawaban ada di bank; urutan alternatif yang tile-nya tidak ada di bank dibuang.
//   * Konteks Arab (hanya untuk dibaca AI, tidak diubah) ikut dikirim supaya arti yang dipilih benar
//     ("sampai" = arrive atau until?).
//   * Prompt memuat aturan grammar (artikel, do/does, urutan kata sifat, tense) + penanda gender.
//   * Field arti kalimat baru dari generator Intermediate ikut diterjemahkan: content.meaning,
//     content.passageMeaning, dialogueLines[].meaning.
//   * Pemeriksaan hasil: opsi pilihan / pasangan matching yang jadi KEMBAR setelah diterjemahkan -> soal dilewati
//     (tidak disimpan rusak), dicoba lagi di run berikutnya.
//   * Tidak lagi berputar tanpa henti pada baris yang selalu gagal (pakai kursor id).
//
// PRINSIP (sama seperti sebelumnya): field BAHASA ARAB (kata_arab, latin, teks Arab, audio_url, correctIndex, ids,
// rightOrder) TIDAK PERNAH diubah. Konteks Arab dikirim hanya sebagai petunjuk baca.
//
//   fill_blank / dialogue_complete -> opsi 100% Arab; hanya field arti ("meaning") yang diterjemahkan
//   translate_choice               -> promptText
//   translate_write                -> text
//   word_order to_indonesian       -> kalimat utuh -> tile Inggris (lihat di atas)
//   word_order to_arabic           -> text (kalimat Indonesia referensi)
//   listen_choose / reading_comp.  -> question + options[].text TANPA latin
//   matching_pairs                 -> pairs[].right

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";

let supabase = null;
function db() {
  if (!supabase) supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  return supabase;
}

function cleanJson(text) {
  return text.replace(/```json|```/g, "").trim();
}

async function callLadiz(prompt, maxTokens = 4000, maxAttempts = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(`${process.env.LADIZ_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LADIZ_API_KEY}` },
        body: JSON.stringify({
          model: "ladiz-core",
          messages: [{ role: "user", content: prompt }],
          max_tokens: maxTokens,
          temperature: 0.2,
        }),
      });
      const json = await res.json();
      const content = json.choices?.[0]?.message?.content;
      if (content) return content;
      lastErr = new Error("Respons LadizAI tidak terduga: " + JSON.stringify(json).slice(0, 200));
    } catch (err) {
      lastErr = err;
    }
    if (attempt < maxAttempts) await new Promise((r) => setTimeout(r, 1200 * attempt));
  }
  throw lastErr || new Error("LadizAI tidak merespons.");
}

// ============================================================
// Lingkup --bagian 12 / --bagian 11,12  (units.order_index -> topics.unit_id -> levels.topic_id -> level.id)
// ============================================================
let SCOPE = null; // null = semua; array id level = hanya level itu
async function resolveScope(bagianList) {
  const { data: units, error: e1 } = await db().from("units").select("id, order_index").in("order_index", bagianList);
  if (e1) throw e1;
  if (!units?.length) throw new Error(`Bagian ${bagianList.join(",")} tidak ditemukan di tabel units.`);
  const { data: topics, error: e2 } = await db().from("topics").select("id").in("unit_id", units.map((u) => u.id));
  if (e2) throw new Error(`Gagal membaca topics.unit_id (${e2.message}). Cek nama kolom relasi topics -> units di Supabase.`);
  const { data: levels, error: e3 } = await db().from("levels").select("id").in("topic_id", (topics || []).map((t) => t.id));
  if (e3) throw e3;
  const ids = (levels || []).map((l) => l.id);
  if (!ids.length) throw new Error(`Bagian ${bagianList.join(",")} belum punya level/soal.`);
  console.log(`Lingkup: Bagian ${bagianList.join(", ")} → ${units.length} unit-row, ${topics.length} topic, ${ids.length} level.`);
  return ids;
}
const scoped = (q) => (SCOPE ? q.in("level_id", SCOPE) : q);

// ============================================================
// Terjemahan berbatch (AI hanya menerjemahkan string lepas; PROGRAM menyusun ulang strukturnya)
// ============================================================
const RULES = `ATURAN TERJEMAHAN (WAJIB):
1. Hasilkan Inggris Amerika yang NATURAL dan GRAMATIKAL untuk aplikasi belajar bahasa yang kasual. JANGAN terjemahan kata per kata:
   pakai artikel (a/an/the), bentuk do/does/don't, urutan kata sifat + kata benda (mis. "rumah besar" = "big house"), tense dan kata kerja bantu yang benar.
2. "context_ar" (bila ada) = teks Arab aslinya, HANYA petunjuk untuk memilih arti yang benar (mis. "sampai" = arrive atau until). JANGAN diterjemahkan atau ditulis ulang.
3. Penanda gender/jumlah dalam kurung dipertahankan dalam Inggris: (laki-laki)→(male), (perempuan)→(female), (pr)→(f), (lk)→(m), (jamak)→(plural).
4. Pertahankan tanda baca akhir (? ! .) dan huruf kapital awal KALIMAT. Kata tunggal / frasa pendek ditulis huruf kecil (kecuali nama).
5. Kata kerja TANPA subjek ("mengirim") → bentuk "to send". Dengan subjek ("mereka mengirim") → "they send". Pertahankan pemisah "/" bila ada beberapa arti.
6. Item bertanda "single_word": true → balas SATU kata Inggris yang paling umum (tanpa spasi) untuk tiap string.
7. Tiap id: array "strings" dengan JUMLAH & URUTAN sama persis (jangan digabung, dipecah, dihilangkan, atau ditambah).`;

async function translateBatch(items) {
  // items: [{ id, strings: [...], context_ar?: [...], single_word?: true }]
  const prompt = `Terjemahkan tiap string Bahasa Indonesia berikut ke Bahasa Inggris.

${RULES}

DATA (JSON):
${JSON.stringify(items)}

Balas HANYA JSON array, format PERSIS: [{ "id": "...", "strings": ["...(inggris)...", ...] }]`;
  const raw = await callLadiz(prompt, 4500);
  return JSON.parse(cleanJson(raw));
}

// ============================================================
// Susun kata arah ke Indonesia -> versi Inggris dari KALIMAT UTUH
// ============================================================
const PUNCT = /^[.,!?;:"“”()¿¡]+|[.,!?;:"“”()¿¡]+$/g;
export const splitTiles = (sentence) =>
  String(sentence || "").split(/\s+/).map((t) => t.replace(PUNCT, "")).filter(Boolean);
const norm = (s) => String(s).toLowerCase().trim();

// Kata bank Indonesia yang BUKAN bagian dari jawaban benar (multiset): itulah pengecoh.
export function findDistractors(content) {
  const pool = (content.correctWords || []).map(norm);
  const out = [];
  for (const w of content.wordBank || []) {
    const k = norm(w);
    const i = pool.indexOf(k);
    if (i >= 0) pool.splice(i, 1);
    else out.push(w);
  }
  return out;
}

const multisetHas = (bank, tiles) => {
  const pool = bank.map(norm);
  for (const t of tiles) {
    const i = pool.indexOf(norm(t));
    if (i < 0) return false;
    pool.splice(i, 1);
  }
  return true;
};

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// sentencesEn[0] = kalimat jawaban benar; sentencesEn[1..] = urutan alternatif (acceptedOrders[1..]).
// distractorsEn = terjemahan 1 kata untuk pengecoh (urutan sama dengan findDistractors).
// Kembalikan { correctWords, acceptedOrders, wordBank } atau lempar Error bila hasil tidak layak.
export function buildEnglishWordOrder(sentencesEn, distractorsEn) {
  const correct = splitTiles(sentencesEn[0]);
  if (correct.length < 2) throw new Error("kalimat jawaban Inggris terlalu pendek / kosong");
  const correctKeys = new Set(correct.map(norm));
  const seen = new Set();
  const distractors = [];
  for (const d of distractorsEn || []) {
    const w = splitTiles(d)[0];
    if (!w) continue;
    const k = norm(w);
    if (correctKeys.has(k) || seen.has(k)) continue; // pengecoh sama dengan tile jawaban -> buang
    seen.add(k);
    distractors.push(w);
  }
  const wordBank = shuffle([...correct, ...distractors]);
  const accepted = [correct];
  const sig = new Set([correct.map(norm).join(" ")]);
  for (const s of sentencesEn.slice(1)) {
    const tiles = splitTiles(s);
    const key = tiles.map(norm).join(" ");
    if (tiles.length < 2 || sig.has(key)) continue;
    if (!multisetHas(wordBank, tiles)) continue; // alternatif memakai tile yang tidak ada di bank -> buang
    sig.add(key);
    accepted.push(tiles);
  }
  if (!multisetHas(wordBank, correct)) throw new Error("tile jawaban tidak lengkap di bank"); // seharusnya mustahil
  return { correctWords: correct, acceptedOrders: accepted, wordBank };
}

// ============================================================
// Ekstraksi string yang perlu diterjemahkan
// ============================================================
// Kembalikan daftar { get, set, ctx } (ctx = teks Arab pendukung, hanya untuk dibaca AI).
function extractTranslatable(type, content) {
  const paths = [];
  const add = (getFn, setFn, ctx = "") => paths.push({ get: getFn, set: setFn, ctx });

  if (type === "translate_choice") {
    const right = content.options?.[content.correctIndex]?.text || "";
    if (typeof content.promptText === "string") add(() => content.promptText, (v) => (content.promptText = v), right);
  } else if (type === "translate_write") {
    if (typeof content.text === "string") add(() => content.text, (v) => (content.text = v), content.correctAnswer || "");
  } else if (type === "listen_choose" || type === "reading_comprehension") {
    if (type === "reading_comprehension" && typeof content.question === "string") {
      add(() => content.question, (v) => (content.question = v), content.passageText || "");
    }
    (content.options || []).forEach((opt, i) => {
      // TANPA "latin" = opsinya makna Indonesia (bukan kata Arab).
      if (opt && typeof opt.text === "string" && !opt.latin) {
        add(() => content.options[i].text, (v) => (content.options[i].text = v), content.passageText || content.audioText || "");
      }
    });
  } else if (type === "matching_pairs") {
    (content.pairs || []).forEach((p, i) => {
      if (typeof p.right === "string") add(() => content.pairs[i].right, (v) => (content.pairs[i].right = v), p.left || "");
    });
  } else if (type === "word_order" && content.direction === "to_arabic") {
    if (typeof content.text === "string") add(() => content.text, (v) => (content.text = v), (content.correctWords || []).join(" "));
  }

  // Arti kalimat (Indonesia) dari generator Intermediate — berlaku untuk SEMUA tipe.
  if (typeof content.meaning === "string" && content.meaning.trim()) {
    const full = [content.beforeBlank?.text, content.options?.[content.correctIndex]?.text, content.afterBlank?.text].filter(Boolean).join(" ");
    add(() => content.meaning, (v) => (content.meaning = v), full || content.audioText || content.passageText || "");
  }
  if (typeof content.passageMeaning === "string" && content.passageMeaning.trim()) {
    add(() => content.passageMeaning, (v) => (content.passageMeaning = v), content.passageText || "");
  }
  (content.dialogueLines || []).forEach((l, i) => {
    if (l && typeof l.meaning === "string" && l.meaning.trim()) {
      add(() => content.dialogueLines[i].meaning, (v) => (content.dialogueLines[i].meaning = v), l.text && l.text !== "___" ? l.text : "");
    }
  });
  return paths;
}

function makeJob(row) {
  const cloned = JSON.parse(JSON.stringify(row.content));
  const job = { id: row.id, type: row.type, original: row.content, cloned, paths: [], wo: null };
  job.paths = extractTranslatable(row.type, cloned).filter((p) => typeof p.get() === "string" && p.get().trim());
  if (row.type === "word_order" && cloned.direction === "to_indonesian" && Array.isArray(cloned.correctWords) && cloned.correctWords.length) {
    const sentences = [cloned.correctWords.join(" ")];
    // acceptedOrders[0] = correctWords (aturan generator); sisanya alternatif
    (cloned.acceptedOrders || []).forEach((o, i) => { if (Array.isArray(o) && !(i === 0 && o.join(" ") === sentences[0])) sentences.push(o.join(" ")); });
    job.wo = { sentences, distractors: findDistractors(cloned), ar: cloned.text || cloned.audioText || "" };
  }
  return job;
}

// Pemeriksaan hasil: opsi / pasangan yang jadi kembar -> gagal.
function validateResult(job) {
  const c = job.cloned;
  const dup = (arr) => new Set(arr.map(norm)).size !== arr.length;
  if (job.type === "listen_choose" || job.type === "reading_comprehension") {
    const opts = (c.options || []).filter((o) => o && !o.latin).map((o) => o.text);
    if (opts.length > 1 && dup(opts)) throw new Error("opsi jawaban jadi kembar setelah diterjemahkan");
  }
  if (job.type === "matching_pairs") {
    const rights = (c.pairs || []).map((p) => p.right);
    if (rights.length > 1 && dup(rights)) throw new Error("pasangan matching jadi kembar setelah diterjemahkan");
  }
  for (const p of job.paths) if (typeof p.get() !== "string" || !p.get().trim()) throw new Error("terjemahan kosong");
}

// ============================================================
// VOCAB
// ============================================================
async function translateVocab(limit, preview) {
  console.log("\n=== Terjemahin arti vocab_items ke Inggris (arti_en) ===");
  let done = 0, failed = 0, lastId = null;
  while (done + failed < limit) {
    let q = scoped(db().from("vocab_items").select("id, arti, kata_arab, latin").is("arti_en", null)).order("id").limit(Math.min(30, limit - done - failed));
    if (lastId !== null) q = q.gt("id", lastId);
    const { data: rows, error } = await q;
    if (error) throw error;
    if (!rows || rows.length === 0) break;
    lastId = rows[rows.length - 1].id;
    try {
      const results = await translateBatch([{
        id: "vocab",
        strings: rows.map((r) => r.arti),
        context_ar: rows.map((r) => `${r.kata_arab} (${r.latin})`),
      }]);
      const out = results.find((r) => r.id === "vocab")?.strings;
      if (!out || out.length !== rows.length) throw new Error(`jumlah terjemahan tidak cocok (${out?.length ?? 0}/${rows.length})`);
      for (let i = 0; i < rows.length; i++) {
        const tr = typeof out[i] === "string" ? out[i].trim() : "";
        if (!tr) { failed++; continue; }
        if (preview) { console.log(`  ${rows[i].kata_arab} | ${rows[i].arti}  →  ${tr}`); done++; continue; }
        const { error: updErr } = await db().from("vocab_items").update({ arti_en: tr }).eq("id", rows[i].id);
        if (updErr) { failed++; continue; }
        done++;
      }
      console.log(`  ✓ Batch ${rows.length} kata diproses (total ${done} berhasil, ${failed} gagal)`);
    } catch (err) {
      failed += rows.length;
      console.warn(`  ⚠ Batch vocab gagal: ${err.message}`);
      if (failed >= 150 && done === 0) { console.error("Terlalu banyak gagal beruntun tanpa 1 pun berhasil, berhenti."); break; }
    }
  }
  return { done, failed };
}

// ============================================================
// EXERCISES
// ============================================================
async function translateExercises(limit, preview) {
  console.log("\n=== Terjemahin isi soal ke Inggris (content_en) ===");
  let done = 0, failed = 0, lastId = null;
  while (done + failed < limit) {
    let q = scoped(db().from("exercises").select("id, type, content").is("content_en", null)).order("id").limit(Math.min(12, limit - done - failed));
    if (lastId !== null) q = q.gt("id", lastId);
    const { data: rows, error } = await q;
    if (error) throw error;
    if (!rows || rows.length === 0) break;
    lastId = rows[rows.length - 1].id;

    const jobs = rows.map(makeJob);

    // Tipe tanpa teks Indonesia sama sekali: salin langsung (tanpa AI).
    const copyJobs = jobs.filter((j) => j.paths.length === 0 && !j.wo);
    for (const j of copyJobs) {
      if (preview) { done++; continue; }
      const { error: updErr } = await db().from("exercises").update({ content_en: j.cloned }).eq("id", j.id);
      if (updErr) failed++; else done++;
    }

    const aiJobs = jobs.filter((j) => j.paths.length > 0 || j.wo);
    if (aiJobs.length > 0) {
      const items = [];
      for (const j of aiJobs) {
        if (j.paths.length) items.push({ id: j.id, strings: j.paths.map((p) => p.get()), context_ar: j.paths.map((p) => p.ctx) });
        if (j.wo) {
          items.push({ id: `${j.id}#s`, strings: j.wo.sentences, context_ar: j.wo.sentences.map(() => j.wo.ar) });
          if (j.wo.distractors.length) items.push({ id: `${j.id}#w`, single_word: true, strings: j.wo.distractors, context_ar: j.wo.distractors.map(() => j.wo.ar) });
        }
      }
      let byId;
      try {
        byId = new Map((await translateBatch(items)).map((r) => [String(r.id), r.strings]));
      } catch (err) {
        failed += aiJobs.length;
        console.warn(`  ⚠ Batch soal gagal total: ${err.message}`);
        if (failed >= 150 && done === 0) { console.error("Terlalu banyak gagal beruntun tanpa 1 pun berhasil, berhenti."); break; }
        continue;
      }
      for (const j of aiJobs) {
        try {
          if (j.paths.length) {
            const tr = byId.get(String(j.id));
            if (!tr || tr.length !== j.paths.length) throw new Error(`jumlah terjemahan tidak cocok (dapat ${tr?.length ?? 0}, butuh ${j.paths.length})`);
            j.paths.forEach((p, i) => p.set(String(tr[i]).trim()));
          }
          if (j.wo) {
            const s = byId.get(`${j.id}#s`);
            const w = j.wo.distractors.length ? byId.get(`${j.id}#w`) : [];
            if (!s || s.length !== j.wo.sentences.length) throw new Error("terjemahan kalimat susun-kata tidak cocok");
            if (j.wo.distractors.length && (!w || w.length !== j.wo.distractors.length)) throw new Error("terjemahan pengecoh tidak cocok");
            const built = buildEnglishWordOrder(s.map(String), (w || []).map(String));
            j.cloned.correctWords = built.correctWords;
            j.cloned.acceptedOrders = built.acceptedOrders;
            j.cloned.wordBank = built.wordBank;
          }
          validateResult(j);
          if (preview) {
            console.log(`  [${j.type}] ${j.id}`);
            if (j.wo) console.log(`     ${j.original.correctWords.join(" ")}  →  ${j.cloned.correctWords.join(" ")}   | bank: ${j.cloned.wordBank.join(", ")}`);
            for (const p of j.paths) console.log(`     ${p.ctx ? `(${p.ctx.slice(0, 30)}) ` : ""}→ ${p.get()}`);
            done++;
            continue;
          }
          const { error: updErr } = await db().from("exercises").update({ content_en: j.cloned }).eq("id", j.id);
          if (updErr) throw new Error(updErr.message);
          done++;
        } catch (err) {
          failed++;
          console.warn(`  ⚠ Exercise ${j.id} (${j.type}) dilewati: ${err.message} — dicoba lagi di run berikutnya.`);
        }
      }
    }
    console.log(`  Progres: ${done} berhasil, ${failed} gagal`);
    if (failed >= 150 && done === 0) { console.error("Terlalu banyak gagal beruntun tanpa 1 pun berhasil, berhenti."); break; }
  }
  return { done, failed };
}

// ============================================================
// --redo : kosongkan terjemahan lama supaya dibuat ulang
// ============================================================
async function redo(list) {
  for (const what of list) {
    if (what === "vocab") {
      const { count, error } = await scoped(db().from("vocab_items").update({ arti_en: null }, { count: "exact" }).not("arti_en", "is", null));
      if (error) throw error;
      console.log(`--redo vocab: ${count ?? "?"} arti_en dikosongkan.`);
    } else {
      const { count, error } = await scoped(db().from("exercises").update({ content_en: null }, { count: "exact" }).eq("type", what).not("content_en", "is", null));
      if (error) throw error;
      console.log(`--redo ${what}: ${count ?? "?"} content_en dikosongkan.`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const val = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const previewN = val("--preview") ? Number(val("--preview")) : 0;
  const limit = previewN || (val("--limit") ? Number(val("--limit")) : Infinity);
  const preview = previewN > 0;

  if (val("--bagian")) {
    const list = val("--bagian").split(",").map((x) => Number(x.trim())).filter((n) => Number.isInteger(n) && n > 0);
    if (!list.length) throw new Error("--bagian harus angka, mis. --bagian 12 atau --bagian 11,12");
    SCOPE = await resolveScope(list);
  }
  if (val("--redo") && !SCOPE) console.warn("⚠ --redo tanpa --bagian akan mengosongkan SEMUA Bagian.");

  if (val("--redo")) {
    if (preview) throw new Error("--redo tidak bisa digabung dengan --preview.");
    await redo(val("--redo").split(",").map((s) => s.trim()).filter(Boolean));
  }

  const vocabResult = await translateVocab(preview ? Math.min(previewN, 10) : limit, preview);
  const exResult = await translateExercises(limit, preview);

  console.log(`\n=== SELESAI${preview ? " (PREVIEW — tidak ada yang disimpan)" : ""} ===`);
  console.log(`Vocab (arti_en): ${vocabResult.done} berhasil, ${vocabResult.failed} gagal.`);
  console.log(`Exercises (content_en): ${exResult.done} berhasil, ${exResult.failed} gagal.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error("Gagal:", err);
    // [FIX WINDOWS] JANGAN process.exit(1): exit paksa selagi koneksi masih menutup bikin Node crash
    // ('Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)') dan menimpa error asli.
    process.exitCode = 1;
  });
}
