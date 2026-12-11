// api/unit-mistakes.js
// GET /api/unit-mistakes?user_id=xxx&level_ids=a,b,c,d,e&limit=8
//
// Dipakai bulatan REVIEW Levantine Intermediate: mengembalikan soal-soal ASLI (statis, sudah ada di tabel
// `exercises`) dari level-level 1 unit yang paling sering DIJAWAB SALAH oleh user ini -- tanpa AI, tanpa generate.
// Peringkat: salah - 0.5 x benar (jawaban benar sesudahnya "menebus" kesalahan); hanya yang nilainya > 0.
// Bentuk tiap baris sama dengan /api/exercises (termasuk vocab_ids), ditambah wrong_count.
// Read-only. Kalau user belum punya kesalahan di unit ini -> [] (frontend lalu memakai soal review bawaan).
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export default async function handler(req, res) {
  const { user_id, level_ids, limit } = req.query;
  const levelIds = String(level_ids || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!user_id || levelIds.length === 0) return res.status(400).json({ error: "user_id dan level_ids wajib diisi" });
  const max = Math.min(Math.max(parseInt(limit, 10) || 8, 1), 20);

  try {
    const { data: exRows, error: exErr } = await supabase
      .from("exercises")
      .select("*, exercise_vocab(vocab_id)")
      .in("level_id", levelIds);
    if (exErr) throw exErr;
    const byId = new Map((exRows || []).filter((r) => r.type !== "vocab_intro").map((r) => [r.id, r]));
    if (byId.size === 0) return res.status(200).json([]);

    // Ambil riwayat jawaban user untuk soal-soal ini (urut waktu bila kolom waktu ada).
    const ids = [...byId.keys()];
    let logs = null;
    for (const cols of ["exercise_id, is_correct, created_at", "exercise_id, is_correct"]) {
      const q = supabase.from("answer_log").select(cols).eq("user_id", user_id).in("exercise_id", ids);
      const { data, error } = await q;
      if (!error) { logs = data || []; break; }
    }
    if (!logs) return res.status(200).json([]);

    const stat = new Map();
    for (const l of logs) {
      const s = stat.get(l.exercise_id) || { wrong: 0, right: 0 };
      if (l.is_correct) s.right++; else s.wrong++;
      stat.set(l.exercise_id, s);
    }
    const ranked = [...stat.entries()]
      .map(([id, s]) => ({ id, wrong: s.wrong, score: s.wrong - 0.5 * s.right }))
      .filter((r) => r.wrong >= 1 && r.score > 0)
      .sort((a, b) => b.score - a.score || b.wrong - a.wrong)
      .slice(0, max);

    res.status(200).json(ranked.map((r) => {
      const row = byId.get(r.id);
      return { ...row, vocab_ids: (row.exercise_vocab || []).map((ev) => ev.vocab_id), exercise_vocab: undefined, wrong_count: r.wrong };
    }));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}
