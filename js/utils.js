import { REPORT_FORM_BASE_URL, SRS_INTERVALS_DAYS } from "./config.js";

export const $ = (id) => document.getElementById(id);

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatSubSup(escaped) {
  let s = escaped;
  s = s.replace(/([A-Za-z0-9\u0370-\u03FF\)])_\{([^}]+)\}/g, "$1<sub>$2</sub>");
  s = s.replace(/([A-Za-z0-9\u0370-\u03FF\)])\^\{([^}]+)\}/g, "$1<sup>$2</sup>");
  s = s.replace(/([A-Za-z0-9\u0370-\u03FF\)])_([A-Za-z0-9+\-]{1,3})(?![A-Za-z0-9_])/g, "$1<sub>$2</sub>");
  s = s.replace(/([A-Za-z0-9\u0370-\u03FF\)])\^([+\-]?[A-Za-z0-9]{1,3})(?![A-Za-z0-9^])/g, "$1<sup>$2</sup>");
  return s;
}

/**
 * Safely renders text with optional KaTeX ($...$, $$...$$, \(...\), \[...\])
 * and falls back cleanly to escaped HTML + <sub>/<sup> formatting if KaTeX
 * is unavailable (e.g. first offline load) or fails to parse.
 */
export function formatRichText(str) {
  const raw = String(str ?? "").replace(/\\n/g, "\n");
  const katexLib = typeof window !== "undefined" ? window.katex : null;

  if (!katexLib) {
    return formatSubSup(escapeHtml(raw));
  }

  const mathRegex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:\\.|[^$\\])+(?<!\s)\$)/g;
  let lastIdx = 0;
  let out = "";
  let match;

  while ((match = mathRegex.exec(raw)) !== null) {
    out += formatSubSup(escapeHtml(raw.slice(lastIdx, match.index)));
    const token = match[0];
    let displayMode = false;
    let tex = "";
    if (token.startsWith("$$") && token.endsWith("$$")) {
      displayMode = true;
      tex = token.slice(2, -2);
    } else if (token.startsWith("\\[") && token.endsWith("\\]")) {
      displayMode = true;
      tex = token.slice(2, -2);
    } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
      tex = token.slice(2, -2);
    } else {
      tex = token.slice(1, -1);
    }

    try {
      out += katexLib.renderToString(tex, {
        displayMode,
        throwOnError: true,
        strict: "ignore",
        trust: false
      });
    } catch {
      out += formatSubSup(escapeHtml(token));
    }
    lastIdx = mathRegex.lastIndex;
  }

  out += formatSubSup(escapeHtml(raw.slice(lastIdx)));
  return out;
}

export function buildReportUrl(questionId = "") {
  if (REPORT_FORM_BASE_URL.includes("entry.")) {
    return `${REPORT_FORM_BASE_URL}${questionId ? encodeURIComponent(questionId) : ""}`;
  }
  return REPORT_FORM_BASE_URL;
}

export function formatElapsed(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const secPart = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(secPart).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(secPart).padStart(2, "0")}`;
}

export function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function parseNumericInput(raw) {
  let s = String(raw || "")
    .trim()
    .replace(/,/g, "")
    .replace(/\s+/g, "")
    .replace(/×10\^/gi, "e")
    .replace(/x10\^/gi, "e")
    .replace(/EXP/gi, "e");
  if (!s) return NaN;
  if (/^[+-]?\d+(\.\d+)?\/[+-]?\d+(\.\d+)?$/.test(s)) {
    const [num, den] = s.split("/").map(Number);
    return den !== 0 ? num / den : NaN;
  }
  return Number(s);
}

/**
 * Normalize a mastery entry while staying backward-compatible with v3 data.
 */
export function normalizeMasteryEntry(entry) {
  const m = entry && typeof entry === "object" ? entry : {};
  const correct = Math.max(0, Number(m.correct) || 0);
  const wrong = Math.max(0, Number(m.wrong) || 0);
  const mastered = Boolean(m.mastered);
  const attempted = Boolean(m.attempted) || mastered || correct > 0 || wrong > 0;
  const starred = Boolean(m.starred);
  const lastAnsweredAt = Math.max(0, Number(m.lastAnsweredAt) || 0);
  const metaUpdatedAt = Math.max(0, Number(m.metaUpdatedAt) || lastAnsweredAt);
  const streak = typeof m.streak === "number"
    ? Math.max(0, Math.floor(m.streak))
    : (mastered ? Math.max(2, correct) : 0);
  const intervalDays = typeof m.intervalDays === "number"
    ? Math.max(0, m.intervalDays)
    : (mastered ? SRS_INTERVALS_DAYS[Math.min(streak, SRS_INTERVALS_DAYS.length - 1)] : 0);
  const nextReviewAt = Math.max(0, Number(m.nextReviewAt) || 0);
  const mistakeTag = typeof m.mistakeTag === "string" ? m.mistakeTag : "";
  const note = typeof m.note === "string" ? m.note : "";
  const avgTimeSec = typeof m.avgTimeSec === "number" && Number.isFinite(m.avgTimeSec) ? m.avgTimeSec : null;
  const timeCount = Math.max(0, Number(m.timeCount) || 0);

  return {
    correct,
    wrong,
    mastered,
    attempted,
    starred,
    streak,
    intervalDays,
    nextReviewAt,
    mistakeTag,
    note,
    avgTimeSec,
    timeCount,
    lastAnsweredAt,
    metaUpdatedAt
  };
}

/**
 * Fixed merge logic: latest timestamp wins for `mastered` / `streak` / SRS fields
 * so getting a question wrong on another device correctly un-masters it.
 * Metadata edits (starred / mistakeTag / note) merge by `metaUpdatedAt`.
 */
export function mergeMasteryMaps(baseMap, incomingMap) {
  const merged = {};
  const base = baseMap && typeof baseMap === "object" ? baseMap : {};
  const inc = incomingMap && typeof incomingMap === "object" ? incomingMap : {};
  const keys = new Set([...Object.keys(base), ...Object.keys(inc)]);

  keys.forEach((qId) => {
    const b = normalizeMasteryEntry(base[qId]);
    const i = normalizeMasteryEntry(inc[qId]);
    const latestAnsIsInc = i.lastAnsweredAt >= b.lastAnsweredAt;
    const latestMetaIsInc = i.metaUpdatedAt >= b.metaUpdatedAt;

    const timeCount = Math.max(b.timeCount, i.timeCount);
    let avgTimeSec = null;
    if (b.avgTimeSec !== null && i.avgTimeSec !== null) {
      avgTimeSec = latestAnsIsInc ? i.avgTimeSec : b.avgTimeSec;
    } else {
      avgTimeSec = b.avgTimeSec ?? i.avgTimeSec;
    }

    merged[qId] = {
      correct: Math.max(b.correct, i.correct),
      wrong: Math.max(b.wrong, i.wrong),
      mastered: latestAnsIsInc ? i.mastered : b.mastered,
      attempted: b.attempted || i.attempted,
      streak: latestAnsIsInc ? i.streak : b.streak,
      intervalDays: latestAnsIsInc ? i.intervalDays : b.intervalDays,
      nextReviewAt: latestAnsIsInc ? i.nextReviewAt : b.nextReviewAt,
      starred: latestMetaIsInc ? i.starred : b.starred,
      mistakeTag: latestMetaIsInc ? (i.mistakeTag || "") : (b.mistakeTag || ""),
      note: latestMetaIsInc ? (i.note || "") : (b.note || ""),
      avgTimeSec,
      timeCount,
      lastAnsweredAt: Math.max(b.lastAnsweredAt, i.lastAnsweredAt),
      metaUpdatedAt: Math.max(b.metaUpdatedAt, i.metaUpdatedAt)
    };
  });

  return merged;
}

export function mergeHistoryArrays(baseArr, incomingArr) {
  const map = new Map();
  [...(Array.isArray(baseArr) ? baseArr : []), ...(Array.isArray(incomingArr) ? incomingArr : [])].forEach((h) => {
    if (!h || typeof h !== "object") return;
    const key = `${h.subjectId || ""}_${h.completedAt || 0}_${h.total || 0}_${h.correct || 0}`;
    if (!map.has(key)) map.set(key, h);
  });
  return [...map.values()].sort((a, b) => (a.completedAt || 0) - (b.completedAt || 0)).slice(-120);
}

/**
 * Safely prepares an inline SVG diagram or data-URI raster image for display.
 * Returns { html, kind } or null.
 */
export function buildDiagramMarkup(rawDiagram, imgId = "") {
  const raw = typeof rawDiagram === "string" ? rawDiagram.trim() : "";
  if (!raw) return null;

  // Raster image data URL (PNG/JPG/WebP) or relative/https image path
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(raw) || /^https?:\/\//i.test(raw) || /^\.\/[A-Za-z0-9_./-]+$/.test(raw)) {
    const idAttr = imgId ? ` id="${escapeHtml(imgId)}"` : "";
    return {
      kind: "image",
      html: `<img${idAttr} src="${escapeHtml(raw)}" alt="Question diagram" class="block mx-auto max-w-full h-auto pointer-events-none select-none" />`
    };
  }

  const unescaped = raw
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .trim();

  if (unescaped.toLowerCase().includes("<svg")) {
    let svgStr = unescaped;
    if (!/xmlns=/i.test(svgStr)) {
      svgStr = svgStr.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const parser = new DOMParser();
    const docSvg = parser.parseFromString(svgStr, "image/svg+xml");
    const svgNode = docSvg.querySelector("svg");
    if (svgNode && svgNode.children.length > 0 && !docSvg.querySelector("parsererror")) {
      // Strip any scripts / event handlers inside SVG for extra safety
      svgNode.querySelectorAll("script, foreignObject").forEach((el) => el.remove());
      svgNode.querySelectorAll("*").forEach((el) => {
        [...el.attributes].forEach((attr) => {
          if (/^on/i.test(attr.name) || (attr.name === "href" && /^\s*javascript:/i.test(attr.value))) {
            el.removeAttribute(attr.name);
          }
        });
      });
      const cleanSvg = new XMLSerializer().serializeToString(svgNode);
      const vb = (svgNode.getAttribute("viewBox") || "").trim().split(/\s+/).map(Number);
      const wAttr = vb.length === 4 && vb[2] > 0 ? ` width="${Math.min(520, vb[2])}"` : "";
      const hAttr = vb.length === 4 && vb[2] > 0 && vb[3] > 0
        ? ` height="${Math.round((Math.min(520, vb[2]) * vb[3]) / vb[2])}"`
        : "";
      const idAttr = imgId ? ` id="${escapeHtml(imgId)}"` : "";
      const dataUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(cleanSvg);
      return {
        kind: "svg",
        html: `<img${idAttr} src="${dataUrl}" alt="Question diagram"${wAttr}${hAttr} class="block mx-auto max-w-full h-auto pointer-events-none select-none" />`
      };
    }
    return {
      kind: "error",
      html: `<p class="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Diagram data is empty or corrupted. Please check the SVG markup.</p>`
    };
  }
  return null;
}

export function showToast(msg, isError = false) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.className = `fixed bottom-5 right-5 z-[60] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold shadow-lg transition ${
    isError ? "bg-rose-600 text-white" : "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
  }`;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3000);
}

export function downloadJsonFile(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
