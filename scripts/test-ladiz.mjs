// scripts/test-ladiz.mjs — tes gateway LadizAI dengan 3 ukuran permintaan (meniru generator). Tidak mencetak API key.
//   node scripts/test-ladiz.mjs
import "dotenv/config";

const url = `${process.env.LADIZ_BASE_URL}/chat/completions`;
console.log("URL =", url);

const longPrompt = "Buat JSON ARRAY berisi 12 objek, tiap objek {\"id\":nomor,\"kalimat_arab_levantine\":\"...\",\"arti\":\"...\"}. " +
  "Topik: percakapan sehari-hari tentang pekerjaan dan rencana. Balas HANYA JSON array. " + "Pertimbangkan konteks berikut. ".repeat(150);

const TESTS = [
  { name: "1. kecil (seperti Postman)", body: { messages: [{ role: "user", content: "hi" }], max_tokens: 5 } },
  { name: "2. sedang (temperature + max_tokens 8000)", body: { messages: [{ role: "user", content: "Sebutkan 3 warna dalam Arab Levantine. Balas JSON array." }], max_tokens: 8000, temperature: 0.2 } },
  { name: "3. berat (prompt panjang, jawaban panjang)", body: { messages: [{ role: "user", content: longPrompt }], max_tokens: 8000, temperature: 0.2 } },
  { name: "4. SANGAT BERAT (jawaban ~5000 token, seperti generate 1 segmen)", body: { messages: [{ role: "user", content: "Buat JSON ARRAY berisi 14 objek soal bahasa Arab Levantine (dialek Yordania) level B2-C1. Tiap objek: {\"id\":n,\"type\":\"fill_blank\",\"kalimat_arab\":\"kalimat 10-12 kata\",\"latin\":\"transliterasi lengkap\",\"arti_indonesia\":\"terjemahan\",\"opsi\":[\"4 pilihan\"],\"jawaban\":0,\"penjelasan\":\"penjelasan tata bahasa 2 kalimat\"}. Balas HANYA JSON array." }], max_tokens: 8000, temperature: 0.2 } },
];

for (const t of TESTS) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LADIZ_API_KEY}` },
      body: JSON.stringify({ model: "ladiz-core", ...t.body }),
    });
    const txt = await r.text();
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    let info = "";
    try { const j = JSON.parse(txt); info = `OK JSON, ${j?.usage?.total_tokens ?? "?"} token`; } catch { info = "BUKAN JSON: " + txt.replace(/\s+/g, " ").slice(0, 80); }
    console.log(`${t.name}\n   HTTP ${r.status} — ${sec}s — ${info}`);
  } catch (e) {
    console.log(`${t.name}\n   GAGAL — ${((Date.now() - t0) / 1000).toFixed(1)}s — ${e.code || e.message}`);
  }
}
