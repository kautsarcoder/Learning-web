// scripts/patch-ladiz-stream.mjs
// callLadiz() memakai STREAMING (stream:true) supaya permintaan panjang tidak diputus gateway LadizAI di ±30 detik.
// Fungsi tetap mengembalikan string jawaban AI saja, jadi kode pemanggil tidak berubah. Kalau koneksi putus di
// tengah stream, diperlakukan seperti error gateway (dicoba ulang otomatis).
//   node scripts/patch-ladiz-stream.mjs                                   -> scripts-generate-vocab/generate-vocab-v2.mjs
//   node scripts/patch-ladiz-stream.mjs path/generate-vocab-v2.mjs
// Aman dijalankan ulang. Backup: <file>.bak-stream. Berhenti tanpa mengubah apa pun kalau potongan kode tidak cocok.
import fs from "fs";

const file = process.argv[2] || "scripts-generate-vocab/generate-vocab-v2.mjs";
let src = fs.readFileSync(file, "utf8");
if (src.includes("readLadizStream")) { console.log("Sudah terpasang, tidak ada yang diubah."); process.exit(0); }

const A_BODY = "        max_tokens: maxTokens,\n        temperature: 0.2,\n";
const A_JSON = "  const json = await res.json().catch(async () => {";
const A_FN = "async function callLadiz(prompt, maxTokens, attempt = 1) {";
for (const [s, what] of [[A_BODY, "body permintaan"], [A_JSON, "pembacaan respons"], [A_FN, "deklarasi callLadiz"]]) {
  const c = src.split(s).length - 1;
  if (c !== 1) { console.error(`✗ GAGAL: "${what}" ditemukan ${c}x (seharusnya 1x). Tidak ada file yang diubah. Kirim bagian callLadiz ke Claude.`); process.exit(1); }
}

// 1) minta streaming
src = src.replace(A_BODY, () => "        max_tokens: maxTokens,\n        temperature: 0.2,\n        stream: true, // [STREAM] cegah putus ±30 detik di gateway untuk jawaban panjang\n");

// 2) baca stream SSE -> bentuk respons biasa
src = src.replace(A_JSON, () =>
`  // [STREAM] kalau balasan berupa event-stream, kumpulkan potongan jawaban jadi 1 string
  const isSSE = res.ok && (res.headers.get("content-type") || "").includes("text/event-stream");
  const json = isSSE ? await readLadizStream(res) : await res.json().catch(async () => {`);

// 3) helper
{
  const at = src.indexOf(A_FN);
  const cut = src.slice(Math.max(0, at - 7), at) === "export " ? at - 7 : at; // jangan memisahkan "export" dari deklarasinya
  const helperText =
`// [STREAM] membaca balasan SSE OpenAI-compatible; mengembalikan { choices:[{message:{content}}] } atau tanda "bukan JSON" supaya di-retry.
async function readLadizStream(res) {
  const dec = new TextDecoder();
  let buf = "", content = "";
  try {
    for await (const part of res.body) {
      buf += dec.decode(part, { stream: true });
      let i;
      while ((i = buf.indexOf("\\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
        let ev; try { ev = JSON.parse(line.slice(5)); } catch { continue; }
        if (ev.error) return { __invalidJson: true, __status: res.status, __body: "error di tengah stream: " + JSON.stringify(ev.error).slice(0, 150) };
        content += ev.choices?.[0]?.delta?.content ?? "";
      }
    }
  } catch (e) {
    return { __invalidJson: true, __status: res.status, __body: "stream terputus: " + (e.code || e.message) };
  }
  if (!content) return { __invalidJson: true, __status: res.status, __body: "stream kosong" };
  return { choices: [{ message: { content } }] };
}
`;
  src = src.slice(0, cut) + helperText + src.slice(cut);
}

fs.writeFileSync(file + ".bak-stream", fs.readFileSync(file));
fs.writeFileSync(file, src);
console.log("✓ Terpasang. Backup:", file + ".bak-stream");
