// src/StackExercise.jsx
// Tipe soal "beberapa pertanyaan dalam SATU halaman" (gaya Duolingo) untuk Levantine Intermediate.
//
//   fill_pick     "Pilih kata yang hilang"   3 kalimat berumpang di satu daftar, pilihan kata dipakai bersama
//   fill_bank     "Lengkapi kalimat ini"     1 kalimat dengan 2+ rumpang, isi dengan mengetuk kata dari bank
//   picture_type  "Terjemahkan kata-kata ini" 3 kartu bergambar (karakter planet), ketik kata Arabnya
//   fill_wheel    "Isi bagian yang kosong"   3 kartu kalimat berumpang, pilih jawaban dengan roda gulir
//
// Satu baris tabel `exercises` = satu halaman = satu penilaian (benar hanya jika SEMUA bagian benar).
// Ekspor tambahan:
//   STACK_TYPES                   daftar tipe yang ditangani komponen ini
//   gradeStack(ex, value)         -> { correct, per:[bool], text }   (dipanggil App saat tombol PERIKSA)
//   WordContextHeader             blok kalimat + kata tersorot + tombol suara untuk soal `word_context`
//
// Props <StackExercise />:
//   ex        : { id, type, content }
//   checked   : boolean (App sudah menilai -> tampil hasil per bagian, input terkunci)
//   onChange  : ({ ready, value }) => void  — dipanggil setiap jawaban berubah; `ready` = tombol PERIKSA boleh aktif
//   playWord  : (teksArab) => void  — suara kata (opsional)
//
// Bentuk `value` (disimpan App, dikirim balik ke gradeStack):
//   fill_pick / fill_wheel : [indeksOpsi | null, ...]       per item
//   fill_bank              : [indeksBank | null, ...]       per rumpang
//   picture_type           : [teks, ...]                    per item
import React, { useEffect, useRef, useState } from "react";
import PlanetScene from "./PlanetScene";

export const STACK_TYPES = ["fill_pick", "fill_bank", "picture_type", "fill_wheel"];

const GREEN = "#58A700", RED = "#E0555A", BLUE = "#1CB0F6", PURPLE = "#A560E8", LINE = "#e3e9e6", INK = "#1a2421";
const hasArabic = (t) => /[؀-ۿ]/.test(t || "");

// ---------- normalisasi & penilaian ----------
const normAr = (t) => String(t || "")
  .replace(/[ً-ْٰـ]/g, "")
  .replace(/[آأإ]/g, "ا")
  .replace(/[.,!?;:؟،؛"'()-]/g, " ")
  .replace(/\s+/g, " ")
  .trim();
const normLatin = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

const optionsOf = (c, it) => (Array.isArray(it?.options) && it.options.length ? it.options : c.options) || [];
const optText = (o) => (typeof o === "string" ? o : o?.text || "");
const acceptedIdx = (it) => (Array.isArray(it?.acceptedIndices) && it.acceptedIndices.length ? it.acceptedIndices : [it?.correctIndex]);

function typedOk(it, typed) {
  const t = String(typed || "").trim();
  if (!t) return false;
  const answers = [it.answer, ...(Array.isArray(it.acceptedAnswers) ? it.acceptedAnswers : [])].filter(Boolean);
  if (hasArabic(t)) return answers.some((a) => normAr(a) && normAr(a) === normAr(t));
  // diketik latin: cocokkan dengan transliterasi `latin` (+ `acceptedLatin`)
  const lat = [it.latin, ...(Array.isArray(it.acceptedLatin) ? it.acceptedLatin : [])].filter(Boolean);
  return lat.some((l) => normLatin(l) && normLatin(l) === normLatin(t));
}

export function gradeStack(ex, value) {
  const c = ex?.content || {};
  const v = Array.isArray(value) ? value : [];
  let per = [], text = "";
  if (ex.type === "fill_pick" || ex.type === "fill_wheel") {
    const items = c.items || [];
    per = items.map((it, i) => acceptedIdx(it).includes(v[i]));
    text = items.map((it) => optText(optionsOf(c, it)[it.correctIndex])).join(" | ");
  } else if (ex.type === "fill_bank") {
    const blanks = c.blanks || [];
    per = blanks.map((b, i) => {
      const w = v[i] == null ? "" : optText((c.bank || [])[v[i]]);
      const ok = [b.answer, ...(Array.isArray(b.accepted) ? b.accepted : [])].filter(Boolean);
      return !!w && ok.some((a) => normAr(a) === normAr(w));
    });
    text = blanks.map((b) => b.answer).join(" | ");
  } else if (ex.type === "picture_type") {
    const items = c.items || [];
    per = items.map((it, i) => typedOk(it, v[i]));
    text = items.map((it) => it.answer).join(" | ");
  }
  return { correct: per.length > 0 && per.every(Boolean), per, text };
}

function isReady(ex, value, confirmed) {
  const c = ex?.content || {};
  const v = Array.isArray(value) ? value : [];
  if (ex.type === "fill_pick") return (c.items || []).length > 0 && (c.items || []).every((_, i) => v[i] != null);
  if (ex.type === "fill_bank") return (c.blanks || []).length > 0 && (c.blanks || []).every((_, i) => v[i] != null);
  // picture_type / fill_wheel: semua kartu sudah "dikonfirmasi"
  return (c.items || []).length > 0 && confirmed >= (c.items || []).length;
}

// ---------- potongan tampilan kecil ----------
function Speaker({ onClick, size = 44 }) {
  return (
    <button type="button" onClick={onClick} aria-label="Play" style={{ width: size, height: size, borderRadius: size / 3, border: `1.5px solid ${LINE}`, background: "white", cursor: "pointer", fontSize: size * 0.45, flexShrink: 0, padding: 0 }}>
      🔊
    </button>
  );
}

const arFont = { fontFamily: "'Amiri','Noto Naskh Arabic','Traditional Arabic',serif" };

// Kalimat Arab dengan rumpang di posisi yang benar. `fill` = isi rumpang (teks) atau null.
function Sentence({ before, after, fill, fillColor, active, onBlankClick, size = 21 }) {
  const blank = (
    <span
      onClick={onBlankClick}
      style={{
        display: "inline-block", minWidth: 54, height: size + 6, lineHeight: `${size + 4}px`, textAlign: "center",
        borderBottom: `2px solid ${fill ? "transparent" : active ? BLUE : "#b7c0bc"}`, cursor: onBlankClick ? "pointer" : "default",
        color: fillColor || INK, fontWeight: 700, padding: "0 4px", borderRadius: 6,
        background: fill ? "rgba(165,96,232,0.10)" : "transparent",
      }}
    >
      {fill || ""}
    </span>
  );
  return (
    <div dir="rtl" lang="ar" style={{ ...arFont, fontSize: size, lineHeight: 1.9, color: INK, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px" }}>
      {before?.text ? <span>{before.text}</span> : null}
      {blank}
      {after?.text ? <span>{after.text}</span> : null}
    </div>
  );
}

const latinLine = (before, after) =>
  (before?.latin || after?.latin) ? (
    <div style={{ fontSize: 12.5, color: "#8a9692", marginTop: 1 }}>{[before?.latin, "___", after?.latin].filter(Boolean).join(" ")}</div>
  ) : null;

const verdict = (ok) => (
  <span style={{ fontWeight: 800, fontSize: 13, color: ok ? GREEN : RED }}>{ok ? "✓" : "✕"}</span>
);

// ============================================================
// Komponen utama
// ============================================================
export default function StackExercise({ ex, checked, onChange, playWord }) {
  const c = ex.content || {};
  const [value, setValue] = useState(() => {
    const n = ex.type === "fill_bank" ? (c.blanks || []).length : (c.items || []).length;
    return ex.type === "picture_type" ? Array(n).fill("") : Array(n).fill(null);
  });
  const [confirmed, setConfirmed] = useState(0); // untuk tipe kartu bertumpuk: berapa kartu yang sudah dikonfirmasi
  const [active, setActive] = useState(0);       // fill_pick: item yang sedang diisi
  const ready = isReady(ex, value, confirmed);
  const valueKey = JSON.stringify(value);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (onChange) onChange({ ready, value }); }, [ready, valueKey]);

  const setAt = (i, v) => setValue((arr) => arr.map((x, j) => (j === i ? v : x)));
  const play = (t) => { if (playWord && hasArabic(t)) playWord(t); };
  const grade = checked ? gradeStack(ex, value) : null;

  // ------------------------------------------------------------
  // fill_pick
  // ------------------------------------------------------------
  if (ex.type === "fill_pick") {
    const items = c.items || [];
    const opts = c.options || [];
    const pick = (oi) => {
      if (checked) return;
      play(optText(opts[oi]));
      setAt(active, oi);
      const next = items.findIndex((_, i) => i !== active && value[i] == null);
      if (next >= 0) setActive(next);
    };
    return (
      <div>
        <div style={{ border: `1.5px solid ${LINE}`, borderRadius: 16, background: "white", overflow: "hidden", marginBottom: 26 }}>
          {items.map((it, i) => {
            const chosen = value[i] != null ? optText(opts[value[i]]) : null;
            const ok = grade ? grade.per[i] : null;
            return (
              <div
                key={i}
                onClick={() => !checked && setActive(i)}
                style={{
                  padding: "12px 16px", borderTop: i ? `1.5px solid ${LINE}` : "none", cursor: checked ? "default" : "pointer",
                  background: !checked && active === i ? "#f3f9ff" : ok === true ? "#f1fae5" : ok === false ? "#fdeceb" : "white",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ flex: 1 }}>
                    <Sentence before={it.beforeBlank} after={it.afterBlank} fill={chosen} fillColor={checked ? (ok ? GREEN : RED) : PURPLE} active={!checked && active === i} />
                    {latinLine(it.beforeBlank, it.afterBlank)}
                  </div>
                  {checked && verdict(ok)}
                </div>
                {checked && ok === false && (
                  <div dir="rtl" style={{ ...arFont, fontSize: 15, color: GREEN, fontWeight: 700, marginTop: 2 }}>{optText(optionsOf(c, it)[it.correctIndex])}</div>
                )}
                {checked && it.meaning && <div style={{ fontSize: 12.5, color: "#6a7772", marginTop: 2 }}>{it.meaning}</div>}
              </div>
            );
          })}
        </div>
        {!checked && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {opts.map((o, oi) => (
              <button key={oi} type="button" onClick={() => pick(oi)} dir="rtl"
                style={{ ...arFont, borderStyle: "solid", borderColor: LINE, borderWidth: "1.5px 1.5px 3px 1.5px", borderRadius: 14, background: "white", padding: "12px 16px", fontSize: 21, color: INK, cursor: "pointer" }}>
                {o.latin && <span dir="ltr" style={{ display: "block", fontSize: 12, color: "#8a9692", fontFamily: "system-ui, sans-serif" }}>{o.latin}</span>}
                {optText(o)}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------
  // fill_bank
  // ------------------------------------------------------------
  if (ex.type === "fill_bank") {
    const segs = c.segments || [];
    const bank = c.bank || [];
    const used = new Set(value.filter((x) => x != null));
    const place = (bi) => {
      if (checked || used.has(bi)) return;
      const slot = value.findIndex((x) => x == null);
      if (slot < 0) return;
      play(optText(bank[bi]));
      setAt(slot, bi);
    };
    const unplace = (slot) => { if (!checked && value[slot] != null) setAt(slot, null); };
    return (
      <div>
        <div style={{ border: `1.5px solid ${LINE}`, borderRadius: 16, background: "white", padding: "16px 18px", marginBottom: 30 }}>
          <div dir="rtl" lang="ar" style={{ ...arFont, fontSize: 22, lineHeight: 2.2, color: INK, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px" }}>
            {segs.map((sg, i) => {
              if (sg.blank == null) return <span key={i}>{sg.text}</span>;
              const slot = sg.blank;
              const w = value[slot] != null ? optText(bank[value[slot]]) : "";
              const ok = grade ? grade.per[slot] : null;
              return (
                <span key={i} onClick={() => unplace(slot)}
                  style={{
                    display: "inline-block", minWidth: 64, textAlign: "center", padding: "0 8px", borderRadius: 8, cursor: checked ? "default" : w ? "pointer" : "default",
                    borderStyle: "solid", borderColor: w ? (ok === true ? GREEN : ok === false ? RED : LINE) : "#b7c0bc",
                    borderWidth: w ? "1.5px" : "0 0 2px 0",
                    background: ok === true ? "#f1fae5" : ok === false ? "#fdeceb" : w ? "white" : "transparent", color: INK, fontWeight: 700,
                    height: 40, lineHeight: "38px",
                  }}>
                  {w}
                </span>
              );
            })}
          </div>
          {checked && grade && !grade.correct && (
            <div dir="rtl" style={{ ...arFont, fontSize: 16, color: GREEN, fontWeight: 700, marginTop: 6 }}>{grade.text.split(" | ").join(" ، ")}</div>
          )}
          {checked && c.meaning && <div style={{ fontSize: 13, color: "#6a7772", marginTop: 6 }}>{c.meaning}</div>}
        </div>
        {!checked && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
            {bank.map((b, bi) => (
              <button key={bi} type="button" onClick={() => place(bi)} disabled={used.has(bi)} dir="rtl"
                style={{ ...arFont, borderStyle: "solid", borderColor: used.has(bi) ? "transparent" : LINE, borderWidth: "1.5px 1.5px 3px 1.5px", borderRadius: 12, padding: "9px 18px", fontSize: 21, cursor: used.has(bi) ? "default" : "pointer",
                  background: used.has(bi) ? "#eef1ef" : "white", color: used.has(bi) ? "transparent" : INK, minWidth: 64 }}>
                {optText(b)}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------
  // picture_type & fill_wheel : kartu bertumpuk
  // ------------------------------------------------------------
  const items = c.items || [];
  const n = items.length;

  if (checked) {
    // Ringkasan hasil per kartu
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
        {items.map((it, i) => {
          const ok = grade.per[i];
          const mine = ex.type === "picture_type" ? value[i] : optText(optionsOf(c, it)[value[i]]);
          return (
            <div key={i} style={{ border: `1.5px solid ${ok ? "#bfe39a" : "#f3c6c3"}`, background: ok ? "#f1fae5" : "#fdeceb", borderRadius: 14, padding: "10px 14px", display: "flex", alignItems: "center", gap: 12 }}>
              {ex.type === "picture_type" && it.scene && <div style={{ flexShrink: 0 }}><PlanetScene {...it.scene} size={54} /></div>}
              <div style={{ flex: 1, minWidth: 0 }}>
                {ex.type === "picture_type" ? (
                  <div style={{ fontSize: 14, color: "#5b6863" }}>{it.meaning}</div>
                ) : (
                  <Sentence before={it.beforeBlank} after={it.afterBlank} fill={optText(optionsOf(c, it)[it.correctIndex])} fillColor={GREEN} size={18} />
                )}
                {!ok && (
                  <div style={{ fontSize: 13.5, marginTop: 2 }}>
                    <span style={{ color: RED, textDecoration: "line-through" }} dir="auto">{mine || "—"}</span>
                    {ex.type === "picture_type" && <span dir="rtl" style={{ ...arFont, color: GREEN, fontWeight: 700, fontSize: 17, marginInlineStart: 10 }}>{it.answer}</span>}
                  </div>
                )}
                {ex.type === "picture_type" && ok && <div dir="rtl" style={{ ...arFont, color: GREEN, fontWeight: 700, fontSize: 18 }}>{it.answer}{it.latin ? <span dir="ltr" style={{ fontSize: 12, color: "#8a9692", marginInlineStart: 8, fontFamily: "system-ui,sans-serif", fontWeight: 400 }}>{it.latin}</span> : null}</div>}
                {ex.type === "fill_wheel" && it.meaning && <div style={{ fontSize: 12.5, color: "#6a7772" }}>{it.meaning}</div>}
              </div>
              {verdict(ok)}
            </div>
          );
        })}
      </div>
    );
  }

  const step = Math.min(confirmed, n - 1);
  const it = items[step];
  const done = confirmed >= n;

  const dots = (
    <div style={{ display: "flex", justifyContent: "center", gap: 6, marginBottom: 14 }}>
      {items.map((_, i) => (
        <span key={i} style={{ width: 8, height: 8, borderRadius: 99, background: i < confirmed ? GREEN : i === step ? BLUE : "#d9dfdc" }} />
      ))}
    </div>
  );
  const peek = (
    <>
      <div style={{ position: "absolute", left: 14, right: 14, top: -8, height: 20, borderRadius: 16, border: `1.5px solid ${LINE}`, background: "white", zIndex: 0 }} />
      {n - confirmed > 2 && <div style={{ position: "absolute", left: 24, right: 24, top: -15, height: 20, borderRadius: 16, border: `1.5px solid ${LINE}`, background: "white", zIndex: 0 }} />}
    </>
  );

  if (done) {
    return <div style={{ textAlign: "center", color: "#6a7772", fontSize: 14, padding: "30px 0" }}>✓ {n}/{n}</div>;
  }

  if (ex.type === "picture_type") {
    return (
      <div>
        {dots}
        <div style={{ position: "relative", marginBottom: 22 }} key={`pt-${step}`}>
          {peek}
          <div style={{ position: "relative", zIndex: 1, border: `1.5px solid ${LINE}`, borderRadius: 18, background: "white", padding: "18px 16px 14px", textAlign: "center" }}>
            {it.scene ? <PlanetScene {...it.scene} size={130} /> : <div style={{ fontSize: 60 }}>{it.emoji || "❓"}</div>}
            <div style={{ fontSize: 17, fontWeight: 700, color: INK, marginTop: 4 }}>{it.meaning}</div>
          </div>
        </div>
        <TypeBox
          key={`tb-${step}`}
          placeholder={c.placeholder || "Ketik Arab / latin"}
          initial={value[step]}
          last={step === n - 1}
          onConfirm={(txt) => { setAt(step, txt); setConfirmed(step + 1); }}
        />
      </div>
    );
  }

  // fill_wheel
  const opts = optionsOf(c, it);
  return (
    <div>
      {dots}
      <WheelCard
        key={`wc-${step}`}
        item={it}
        options={opts}
        last={step === n - 1}
        peek={peek}
        mascot={it.scene || c.mascot}
        onPreview={(i) => play(optText(opts[i]))}
        onConfirm={(i) => { setAt(step, i); setConfirmed(step + 1); }}
      />
    </div>
  );
}

// ---------- kotak ketik (picture_type) ----------
function TypeBox({ placeholder, initial, last, onConfirm }) {
  const [txt, setTxt] = useState(initial || "");
  const can = txt.trim().length > 0;
  const go = () => { if (can) onConfirm(txt.trim()); };
  return (
    <div style={{ display: "flex", gap: 8 }}>
      <input
        autoFocus
        value={txt}
        onChange={(e) => setTxt(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") go(); }}
        placeholder={placeholder}
        autoCapitalize="off" autoCorrect="off" spellCheck={false}
        style={{ flex: 1, minWidth: 0, border: `1.5px solid ${LINE}`, borderRadius: 14, fontSize: 18, padding: "12px 14px", outline: "none", boxSizing: "border-box" }}
      />
      <button type="button" onClick={go} disabled={!can}
        style={{ border: "none", borderRadius: 14, padding: "0 16px", fontWeight: 800, fontSize: 14, cursor: can ? "pointer" : "default", background: can ? BLUE : "#e5e5e5", color: can ? "white" : "#aaa", whiteSpace: "nowrap" }}>
        {last ? "Selesai" : "Lanjut ›"}
      </button>
    </div>
  );
}

// ---------- kartu + roda gulir (fill_wheel) ----------
function WheelCard({ item, options, last, peek, mascot, onPreview, onConfirm }) {
  const [idx, setIdx] = useState(0);
  const chosen = optText(options[idx]);
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <div style={{ flexShrink: 0 }}>{mascot && typeof mascot === "object" ? <PlanetScene {...mascot} size={84} /> : <PlanetScene mood="happy" size={84} />}</div>
        {item.meaning && (
          <div style={{ position: "relative", border: `1.5px solid ${LINE}`, borderRadius: 14, padding: "10px 14px", fontSize: 15, color: "#3d4742", background: "white", lineHeight: 1.45 }}>
            {item.meaning}
          </div>
        )}
      </div>
      <div style={{ position: "relative", marginBottom: 14 }}>
        {peek}
        <div style={{ position: "relative", zIndex: 1, border: `1.5px solid ${LINE}`, borderRadius: 18, background: "white", padding: "18px 18px" }}>
          <Sentence before={item.beforeBlank} after={item.afterBlank} fill={chosen} fillColor={BLUE} />
          {latinLine(item.beforeBlank, item.afterBlank)}
        </div>
      </div>
      <Wheel options={options} index={idx} onIndex={(i) => { setIdx(i); onPreview && onPreview(i); }} />
      <button type="button" onClick={() => onConfirm(idx)}
        style={{ width: "100%", marginTop: 12, border: "none", borderRadius: 14, padding: "12px 0", fontWeight: 800, fontSize: 14, cursor: "pointer", background: BLUE, color: "white" }}>
        {last ? "Selesai" : "Lanjut ›"}
      </button>
    </div>
  );
}

const ROW_H = 54;
function Wheel({ options, index, onIndex }) {
  const ref = useRef(null);
  const timer = useRef(null);
  const onScroll = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = ref.current; if (!el) return;
      const i = Math.max(0, Math.min(options.length - 1, Math.round(el.scrollTop / ROW_H)));
      if (i !== index) onIndex(i);
    }, 90);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const tap = (i) => {
    onIndex(i);
    try { ref.current.scrollTo({ top: i * ROW_H, behavior: "smooth" }); } catch (e) { if (ref.current) ref.current.scrollTop = i * ROW_H; }
  };
  return (
    <div style={{ position: "relative", height: ROW_H * 3 }}>
      <style>{".ls-wheel::-webkit-scrollbar{display:none}"}</style>
      <div style={{ position: "absolute", left: 0, right: 0, top: ROW_H, height: ROW_H, borderRadius: 14, border: `2px solid ${BLUE}`, background: "#e8f6fe", pointerEvents: "none" }} />
      <div
        ref={ref}
        className="ls-wheel"
        onScroll={onScroll}
        style={{ position: "relative", height: "100%", overflowY: "auto", scrollSnapType: "y mandatory", scrollbarWidth: "none", WebkitOverflowScrolling: "touch", padding: `${ROW_H}px 0`, boxSizing: "border-box" }}
      >
        {options.map((o, i) => (
          <div key={i} onClick={() => tap(i)} dir="rtl"
            style={{ ...arFont, height: ROW_H, scrollSnapAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, cursor: "pointer",
              color: i === index ? INK : "#9aa5a0", opacity: i === index ? 1 : 0.55, fontWeight: i === index ? 700 : 400, transition: "opacity .15s" }}>
            {optText(o)}
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================
// word_context ("“كتاب” artinya…") — header untuk soal pilihan biasa
// content: { sentence:{text,latin}, target:"kata di dalam kalimat", options:[{text}], correctIndex }
// ============================================================
export function WordContextHeader({ content, playWord }) {
  const s = content?.sentence || {};
  const text = s.text || "";
  const target = content?.target || "";
  const at = target ? text.indexOf(target) : -1;
  const body = at < 0 ? text : null;
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 26 }}>
      <Speaker onClick={() => playWord && playWord(text)} />
      <div style={{ flex: 1 }}>
        <div dir="rtl" lang="ar" style={{ ...arFont, fontSize: 22, lineHeight: 1.9, color: INK, textAlign: "right" }}>
          {body != null ? body : (
            <>
              {text.slice(0, at)}
              <span style={{ color: PURPLE, fontWeight: 700 }}>{target}</span>
              {text.slice(at + target.length)}
            </>
          )}
        </div>
        {s.latin && <div style={{ fontSize: 12.5, color: "#8a9692" }}>{s.latin}</div>}
      </div>
    </div>
  );
}
