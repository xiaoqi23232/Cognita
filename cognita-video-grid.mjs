/* ==========================================================================
   Cognita 2x2 Grid ("田"字四宫格) Video Viewer Engine
   - Extracts 4 key frames from a Bilibili video (via official public videoshot
     sprite sheet — zero video download!) or any local video file (via ffmpeg)
     and composes a single 1280x720 2x2 grid JPG with crisp white crosshairs.
   - Cuts vision token cost by 75% (1 image = 4 key timeline scenes).
   ========================================================================== */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function fmtSec(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export async function extractBvidFromText(text = "") {
  const s = String(text || "");
  const direct = s.match(/BV[0-9A-Za-z]{10}/);
  if (direct) return direct[0];
  const shortUrl = s.match(/https?:\/\/b23\.tv\/[0-9A-Za-z]+/i);
  if (shortUrl) {
    try {
      const r = await fetch(shortUrl[0], {
        method: "GET",
        redirect: "follow",
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(8000),
      });
      const m = String(r.url || "").match(/BV[0-9A-Za-z]{10}/);
      if (m) return m[0];
    } catch {}
  }
  return "";
}

function findFfmpegExe() {
  try {
    execFileSync("ffmpeg", ["-version"], { windowsHide: true, stdio: "ignore", timeout: 3000 });
    return "ffmpeg";
  } catch {
    const known = "C:\\Users\\xiaoqi\\.dsh\\plugins\\tools\\ffmpeg\\bin\\ffmpeg.exe";
    if (fs.existsSync(known)) return known;
    return "";
  }
}

function findFfprobeExe(ffmpegExe) {
  if (ffmpegExe && ffmpegExe.toLowerCase().endsWith("ffmpeg.exe")) {
    const cand = ffmpegExe.slice(0, -10) + "ffprobe.exe";
    if (fs.existsSync(cand)) return cand;
  }
  try {
    execFileSync("ffprobe", ["-version"], { windowsHide: true, stdio: "ignore", timeout: 3000 });
    return "ffprobe";
  } catch { return ""; }
}

async function fetchBiliMetaAndShots(bvid) {
  const viewRes = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`, {
    headers: { "User-Agent": UA, Referer: "https://www.bilibili.com/" },
    signal: AbortSignal.timeout(10000),
  });
  const viewJson = await viewRes.json();
  if (viewJson?.code !== 0 || !viewJson?.data) {
    throw new Error(viewJson?.message || `无法读取 B 站视频信息 (${bvid})`);
  }
  const d = viewJson.data;
  const meta = {
    bvid: d.bvid || bvid,
    cid: d.cid,
    title: String(d.title || "").trim(),
    owner: String(d.owner?.name || "").trim(),
    tname: String(d.tname || "").trim(),
    duration: Number(d.duration || 0),
    desc: String(d.desc || "").trim().slice(0, 260),
    coverUrl: String(d.pic || "").replace(/^http:/, "https:"),
    url: `https://www.bilibili.com/video/${d.bvid || bvid}`,
    stat: { view: d.stat?.view || 0, like: d.stat?.like || 0, danmaku: d.stat?.danmaku || 0 },
  };
  let shotData = null;
  if (d.cid) {
    try {
      const sr = await fetch(`https://api.bilibili.com/x/player/videoshot?bvid=${encodeURIComponent(meta.bvid)}&cid=${d.cid}&index=1`, {
        headers: { "User-Agent": UA, Referer: meta.url },
        signal: AbortSignal.timeout(10000),
      });
      const sj = await sr.json();
      if (sj?.code === 0 && Array.isArray(sj?.data?.image) && sj.data.image.length) {
        shotData = sj.data;
      }
    } catch {}
  }
  return { meta, shotData };
}

export async function buildBiliVideoGrid(bvid, { outDir }) {
  fs.mkdirSync(outDir, { recursive: true });
  const { meta, shotData } = await fetchBiliMetaAndShots(bvid);
  const ffmpeg = findFfmpegExe();
  const outFile = path.join(outDir, `grid_${meta.bvid}_${Date.now()}.jpg`);

  if (shotData && ffmpeg) {
    const xLen = Number(shotData.img_x_len || 10);
    const yLen = Number(shotData.img_y_len || 10);
    const w = Number(shotData.img_x_size || 160);
    const h = Number(shotData.img_y_size || 90);
    const perSheet = xLen * yLen;
    const idxArr = Array.isArray(shotData.index) && shotData.index.length
      ? shotData.index
      : Array.from({ length: Math.min(perSheet * shotData.image.length, 40) }, (_, i) => Math.round((meta.duration * i) / 40));
    const totalFrames = Math.min(idxArr.length, perSheet * shotData.image.length);
    const ratios = [0.15, 0.40, 0.65, 0.88];
    const picks = ratios.map((r) => Math.min(Math.max(0, totalFrames - 1), Math.floor(totalFrames * r)));

    // Download only the unique sprite sheets needed for the 4 picks
    const sheetCache = new Map();
    const tmpFiles = [];
    try {
      for (const fIdx of picks) {
        const sIdx = Math.floor(fIdx / perSheet);
        if (!sheetCache.has(sIdx)) {
          let imgUrl = String(shotData.image[sIdx] || "");
          if (imgUrl.startsWith("//")) imgUrl = `https:${imgUrl}`;
          const ir = await fetch(imgUrl, {
            headers: { "User-Agent": UA, Referer: meta.url },
            signal: AbortSignal.timeout(12000),
          });
          if (!ir.ok) throw new Error(`下载视频分镜图失败 HTTP ${ir.status}`);
          const buf = Buffer.from(await ir.arrayBuffer());
          const fp = path.join(outDir, `_tmp_sheet_${meta.bvid}_${sIdx}_${Date.now()}.jpg`);
          fs.writeFileSync(fp, buf);
          sheetCache.set(sIdx, fp);
          tmpFiles.push(fp);
        }
      }

      const inputs = [];
      const filters = [];
      const timestamps = [];
      for (let i = 0; i < 4; i++) {
        const fIdx = picks[i];
        const sIdx = Math.floor(fIdx / perSheet);
        const localIdx = fIdx % perSheet;
        const col = localIdx % xLen;
        const row = Math.floor(localIdx / xLen);
        const cx = col * w;
        const cy = row * h;
        timestamps.push(fmtSec(idxArr[fIdx] ?? Math.round(meta.duration * ratios[i])));
        inputs.push("-i", sheetCache.get(sIdx));
        // Crop each tile -> upscale cleanly to 640x360 with crisp 4px white divider border
        filters.push(`[${i}:v]crop=${w}:${h}:${cx}:${cy},scale=640:360:flags=lanczos,pad=644:364:2:2:white[t${i}]`);
      }
      const fc = `${filters.join(";")};[t0][t1]hstack=inputs=2[top];[t2][t3]hstack=inputs=2[bot];[top][bot]vstack=inputs=2[v]`;
      execFileSync(ffmpeg, ["-y", ...inputs, "-filter_complex", fc, "-map", "[v]", "-frames:v", "1", "-q:v", "3", outFile], {
        windowsHide: true,
        stdio: "ignore",
        timeout: 15000,
      });

      if (fs.existsSync(outFile) && fs.statSync(outFile).size > 1000) {
        return {
          ok: true,
          mode: "bilibili_2x2_grid",
          meta,
          gridPath: outFile,
          gridFilename: path.basename(outFile),
          timestamps,
          dataUrl: `data:image/jpeg;base64,${fs.readFileSync(outFile).toString("base64")}`,
        };
      }
    } finally {
      for (const f of tmpFiles) { try { fs.unlinkSync(f); } catch {} }
    }
  }

  // Fallback: download video cover image if videoshot unavailable
  if (meta.coverUrl) {
    try {
      const cr = await fetch(meta.coverUrl, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
      if (cr.ok) {
        const buf = Buffer.from(await cr.arrayBuffer());
        fs.writeFileSync(outFile, buf);
        return {
          ok: true,
          mode: "bilibili_cover_fallback",
          meta,
          gridPath: outFile,
          gridFilename: path.basename(outFile),
          timestamps: ["封面"],
          dataUrl: `data:image/jpeg;base64,${buf.toString("base64")}`,
        };
      }
    } catch {}
  }

  return { ok: true, mode: "bilibili_meta_only", meta, gridPath: "", gridFilename: "", timestamps: [], dataUrl: "" };
}

export async function buildLocalVideoGrid(videoPath, { outDir }) {
  const abs = path.resolve(String(videoPath || "").trim());
  if (!abs || !fs.existsSync(abs)) throw new Error(`视频文件不存在：${abs}`);
  const ffmpeg = findFfmpegExe();
  if (!ffmpeg) throw new Error("未检测到 ffmpeg，无法抽取本地视频四宫格");
  fs.mkdirSync(outDir, { recursive: true });

  let duration = 20;
  const ffprobe = findFfprobeExe(ffmpeg);
  if (ffprobe) {
    try {
      const out = execFileSync(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", abs], {
        windowsHide: true,
        encoding: "utf8",
        timeout: 6000,
      }).trim();
      const d = Number(out);
      if (Number.isFinite(d) && d > 0.5) duration = d;
    } catch {}
  }

  const ratios = [0.15, 0.40, 0.65, 0.88];
  const timestamps = ratios.map((r) => fmtSec(duration * r));
  const outFile = path.join(outDir, `grid_local_${Date.now()}.jpg`);
  const inputs = [];
  const filters = [];
  for (let i = 0; i < 4; i++) {
    const ss = Math.max(0, +(duration * ratios[i]).toFixed(2));
    inputs.push("-ss", String(ss), "-i", abs);
    filters.push(`[${i}:v]scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2:black,pad=644:364:2:2:white[t${i}]`);
  }
  const fc = `${filters.join(";")};[t0][t1]hstack=inputs=2[top];[t2][t3]hstack=inputs=2[bot];[top][bot]vstack=inputs=2[v]`;
  execFileSync(ffmpeg, ["-y", ...inputs, "-filter_complex", fc, "-map", "[v]", "-frames:v", "1", "-q:v", "3", outFile], {
    windowsHide: true,
    stdio: "ignore",
    timeout: 25000,
  });

  if (!fs.existsSync(outFile)) throw new Error("ffmpeg 四宫格拼图生成失败");
  return {
    ok: true,
    mode: "local_2x2_grid",
    meta: { title: path.basename(abs), duration: Math.round(duration), url: abs },
    gridPath: outFile,
    gridFilename: path.basename(outFile),
    timestamps,
    dataUrl: `data:image/jpeg;base64,${fs.readFileSync(outFile).toString("base64")}`,
  };
}
