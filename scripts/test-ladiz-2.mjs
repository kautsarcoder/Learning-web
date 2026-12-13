// scripts/test-ladiz-2.mjs — mencari cara melewati batas ±30 detik gateway LadizAI. Tidak mencetak API key.
//   node scripts/test-ladiz-2.mjs
import "dotenv/config";
const url = `${process.env.LADIZ_BASE_URL}/chat/completions`;
const H = { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LADIZ_API_KEY}` };
const mk = (n) => `Buat JSON ARRAY berisi ${n} objek soal bahasa Arab Levantine (dialek Yordania) level B2-C1. Tiap objek: {"id":n,"type":"fill_blank","kalimat_arab":"kalimat 10-12 kata","latin":"transliterasi lengkap","arti_indonesia":"terjemahan","opsi":["4 pilihan"],"jawaban":0,"penjelasan":"penjelasan tata bahasa 2 kalimat"}. Balas HANYA JSON array.`;
const sec = (t0) => ((Date.now() - t0) / 1000).toFixed(1);

// A) non-stream, separuh ukuran (7 soal)
{
  const t0 = Date.now();
  try {
    const r = await fetch(url, { method: "POST", headers: H, body: JSON.stringify({ model: "ladiz-core", messages: [{ role: "user", content: mk(7) }], max_tokens: 8000, temperature: 0.2 }) });
    const txt = await r.text(); let info = "BUKAN JSON";
    try { const j = JSON.parse(txt); info = `OK JSON, ${j?.usage?.completion_tokens ?? "?"} token jawaban`; } catch {}
    console.log(`A. 7 soal, tanpa streaming\n   HTTP ${r.status} — ${sec(t0)}s — ${info}`);
  } catch (e) { console.log(`A. GAGAL — ${sec(t0)}s — ${e.code || e.message}`); }
}

// B) streaming, ukuran penuh (14 soal)
{
  const t0 = Date.now();
  try {
    const r = await fetch(url, { method: "POST", headers: H, body: JSON.stringify({ model: "ladiz-core", stream: true, messages: [{ role: "user", content: mk(14) }], max_tokens: 8000, temperature: 0.2 }) });
    const ct = r.headers.get("content-type") || "";
    if (!r.ok) { const t = await r.text(); console.log(`B. 14 soal, STREAMING\n   HTTP ${r.status} — ${sec(t0)}s — ${t.replace(/\s+/g, " ").slice(0, 80)}`); }
    else {
      let chars = 0, chunks = 0, buf = "";
      const dec = new TextDecoder();
      for await (const part of r.body) {
        buf += dec.decode(part, { stream: true }); chunks++;
        let i; while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
          try { chars += (JSON.parse(line.slice(5)).choices?.[0]?.delta?.content || "").length; } catch {}
        }
      }
      console.log(`B. 14 soal, STREAMING\n   HTTP ${r.status} (${ct.split(";")[0]}) — ${sec(t0)}s — selesai, ${chars} karakter jawaban diterima dalam ${chunks} potongan`);
    }
  } catch (e) { console.log(`B. GAGAL — ${sec(t0)}s — ${e.code || e.message}`); }
}
