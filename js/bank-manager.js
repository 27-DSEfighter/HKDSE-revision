import { MISTAKE_TAGS, STORAGE_KEYS } from "./config.js";
import { isCloudReady } from "./firebase-sync.js";
import { t } from "./i18n.js";
import {
  ensureTopicExists,
  getActiveSubject,
  getSubjectQuestions,
  isQuestionDue,
  saveState,
  state
} from "./state.js";
import {
  $,
  buildDiagramMarkup,
  downloadJsonFile,
  escapeHtml,
  formatRichText,
  mergeMasteryMaps,
  mergeHistoryArrays,
  showToast
} from "./utils.js";

let bankCatalog = [];
const downloadedBankFiles = new Set();
let editingQuestionId = null;

function formatBankLabelFromFile(filename) {
  return String(filename || "")
    .replace(/\.json$/i, "")
    .replace(/^hkdse_/i, "")
    .replace(/_import.*$/i, "")
    .replace(/_/g, " ")
    .replace(/\bch(\d+)/i, "Ch. $1")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function normalizeManifestEntry(entry) {
  if (typeof entry === "string") {
    return { file: entry, label: formatBankLabelFromFile(entry), count: null, subject: "" };
  }
  if (entry && typeof entry === "object" && entry.file) {
    return {
      file: String(entry.file),
      label: entry.label || formatBankLabelFromFile(entry.file),
      count: typeof entry.count === "number" && entry.count >= 0 ? entry.count : null,
      subject: entry.subject || ""
    };
  }
  return null;
}

function getLoadedBankCount(filename) {
  return state.questions.filter((q) => q._bankFile === filename).length;
}

function mergeBankPayload(data, filename) {
  let addedSubjects = 0;
  let addedQ = 0;
  let updatedQ = 0;

  if (Array.isArray(data.subjects)) {
    data.subjects.forEach((inSubj) => {
      if (!inSubj || !inSubj.id) return;
      const existing = state.subjects.find((s) => s.id === inSubj.id);
      if (existing) {
        if (Array.isArray(inSubj.topics)) {
          inSubj.topics.forEach((tp) => {
            if (!existing.topics.includes(tp)) existing.topics.push(tp);
          });
        }
      } else {
        state.subjects.push({
          id: inSubj.id,
          name: inSubj.name || inSubj.id,
          topics: Array.isArray(inSubj.topics) ? [...inSubj.topics] : []
        });
        addedSubjects++;
      }
    });
  }

  const incomingQs = Array.isArray(data) ? data : Array.isArray(data.questions) ? data.questions : [];
  incomingQs.forEach((q) => {
    const isNumeric = q && q.type === "numeric" && typeof q.answerValue !== "undefined";
    if (!q || !q.question || (!isNumeric && !Array.isArray(q.options))) return;
    const subjId = q.subjectId || state.activeSubjectId;
    const subj = state.subjects.find((s) => s.id === subjId);
    const topic = (q.topic || "General").trim();
    if (subj && !subj.topics.includes(topic)) subj.topics.push(topic);

    const qId = q.id || `imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const idx = state.questions.findIndex((ex) => ex.id === qId);
    const cleanQ = isNumeric
      ? {
          id: qId,
          subjectId: subjId,
          topic,
          paper: q.paper || "Imported",
          type: "numeric",
          question: q.question,
          diagram: q.diagram || "",
          answerValue: Number(q.answerValue),
          tolerance: typeof q.tolerance === "number" ? q.tolerance : undefined,
          unit: q.unit || "",
          explanation: q.explanation || "",
          framework: q.framework || "",
          _bankFile: filename
        }
      : {
          id: qId,
          subjectId: subjId,
          topic,
          paper: q.paper || "Imported",
          question: q.question,
          diagram: q.diagram || "",
          options: q.options,
          answer: typeof q.answer === "number" ? q.answer : 0,
          explanation: q.explanation || "",
          framework: q.framework || "",
          _bankFile: filename
        };
    if (idx >= 0) {
      state.questions[idx] = cleanQ;
      updatedQ++;
    } else {
      state.questions.push(cleanQ);
      addedQ++;
    }
  });

  if (incomingQs.length > 0) downloadedBankFiles.add(filename);
  return { addedQ, updatedQ, addedSubjects, totalInFile: incomingQs.length };
}

export function getUnloadedBanksInfo() {
  const unloaded = bankCatalog.filter((item) => !downloadedBankFiles.has(item.file) && getLoadedBankCount(item.file) === 0);
  const unloadedQs = unloaded.reduce((sum, item) => sum + (item.count || 0), 0);
  return { unloaded, unloadedCount: unloaded.length, unloadedQs };
}

export function updateBankDiscoveryUI({ onQuickStartBank } = {}) {
  const { unloaded, unloadedCount, unloadedQs } = getUnloadedBanksInfo();
  const loadedQs = getSubjectQuestions().length;

  const pill = $("bankQuickPill");
  const pillText = $("bankQuickPillText");
  if (pill && pillText) {
    if (unloadedCount > 0) {
      const moreLabel = unloadedQs > 0
        ? `${unloadedQs}+`
        : `${unloadedCount}`;
      pillText.textContent = t("bank_pill_more", { loaded: loadedQs, more: moreLabel });
      pill.classList.remove("hidden");
    } else {
      pill.classList.add("hidden");
    }
  }

  const badge = $("manageTabBadge");
  if (badge) {
    let seen = false;
    try { seen = localStorage.getItem(STORAGE_KEYS.bankTabSeen) === "1"; } catch {}
    if (!seen && downloadedBankFiles.size === 0 && unloadedCount > 0) {
      badge.textContent = String(unloadedCount);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  const moreCard = $("summaryMoreBanksCard");
  const moreTitle = $("summaryMoreBanksTitle");
  const quickList = $("summaryQuickBanksList");
  const signInNudge = $("summarySignInNudge");
  if (moreCard && moreTitle && quickList) {
    if (unloadedCount > 0) {
      const countTxt = unloadedQs > 0 ? `${unloadedQs}+` : `${unloadedCount}`;
      moreTitle.textContent = t("more_qs_title", { countTxt });
      quickList.innerHTML = unloaded
        .slice(0, 3)
        .map(
          (item) => `
          <button type="button" data-quick-bank="${escapeHtml(item.file)}" class="summary-quick-bank-btn text-left p-2.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 border border-blue-200 dark:border-blue-800 transition">
            <p class="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(item.label)}</p>
            <p class="text-[10px] text-blue-700 dark:text-blue-400 font-semibold mt-0.5">${item.count !== null ? `${item.count} Qs · ` : ""}${escapeHtml(t("btn_download"))} →</p>
          </button>`
        )
        .join("");

      quickList.querySelectorAll(".summary-quick-bank-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const filename = btn.getAttribute("data-quick-bank");
          btn.disabled = true;
          const prev = btn.innerHTML;
          btn.innerHTML = `<p class="text-xs font-bold text-blue-700 dark:text-blue-300">...</p>`;
          const beforeIds = new Set(state.questions.map((q) => q.id));
          const ok = await downloadTopicBank(filename, null, onQuickStartBank?.onAfterChange);
          if (ok && typeof onQuickStartBank?.onStart === "function") {
            const firstNew = state.questions.find((q) => !beforeIds.has(q.id));
            onQuickStartBank.onStart(firstNew?.topic || "ALL");
          } else {
            btn.innerHTML = prev;
            btn.disabled = false;
          }
        });
      });
      moreCard.classList.remove("hidden");
    } else {
      moreCard.classList.add("hidden");
    }
  }
  if (signInNudge) {
    signInNudge.classList.toggle("hidden", isCloudReady());
  }
}

export function renderBankCatalog({ onAfterChange } = {}) {
  const listEl = $("bankCatalogList");
  const statusEl = $("catalogStatusText");
  if (!listEl || !statusEl) return;

  if (!bankCatalog.length) {
    listEl.innerHTML = "";
    return;
  }

  statusEl.textContent = t("catalog_count", { n: bankCatalog.length });
  listEl.innerHTML = bankCatalog
    .map((item) => {
      const loadedCount = getLoadedBankCount(item.file);
      const isDownloaded = downloadedBankFiles.has(item.file) || loadedCount > 0;
      const countLabel = loadedCount > 0
        ? `${loadedCount} Qs`
        : item.count !== null
          ? `${item.count} Qs`
          : "";
      const badgeHtml = isDownloaded
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700">${escapeHtml(t("bank_downloaded"))}</span>`
        : `<span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">${escapeHtml(t("bank_not_downloaded"))}</span>`;
      return `
        <div class="border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-slate-50/60 dark:bg-slate-900/50 flex items-center justify-between gap-3">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <p class="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(item.label)}</p>
              ${badgeHtml}
            </div>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeHtml(countLabel)}${item.subject ? (countLabel ? " • " : "") + escapeHtml(item.subject) : ""}</p>
          </div>
          <button type="button" data-bank-file="${escapeHtml(item.file)}" class="download-bank-btn px-3.5 py-2 rounded-xl text-xs font-semibold shrink-0 transition ${
            isDownloaded
              ? "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
              : "bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
          }">
            ${escapeHtml(isDownloaded ? t("btn_resync") : t("btn_download"))}
          </button>
        </div>`;
    })
    .join("");

  listEl.querySelectorAll(".download-bank-btn").forEach((btn) => {
    btn.addEventListener("click", () => downloadTopicBank(btn.getAttribute("data-bank-file"), btn, onAfterChange));
  });
  updateBankDiscoveryUI();
}

export async function downloadTopicBank(filename, btnEl = null, onAfterChange = null) {
  if (!filename) return false;
  const origText = btnEl ? btnEl.textContent : "";
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = "...";
  }
  try {
    const res = await fetch(`./banks/${encodeURIComponent(filename)}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const result = mergeBankPayload(data, filename);
    saveState();
    if (typeof onAfterChange === "function") onAfterChange();
    renderBankCatalog({ onAfterChange });
    showToast(`${result.totalInFile} Qs (+${result.addedQ} / ↻${result.updatedQ})`);
    return true;
  } catch (err) {
    console.error("Bank download error:", err);
    showToast(`Failed: ${filename}`, true);
    return false;
  } finally {
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = origText || t("btn_resync");
    }
  }
}

export async function loadBankCatalog({ onAfterChange } = {}) {
  const statusEl = $("catalogStatusText");
  if (statusEl) statusEl.textContent = t("catalog_loading");
  try {
    const res = await fetch(`./banks/manifest.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    const arr = Array.isArray(raw) ? raw : [];
    bankCatalog = arr.map(normalizeManifestEntry).filter(Boolean);
    if (!bankCatalog.length) {
      if (statusEl) statusEl.textContent = t("catalog_empty");
      if ($("bankCatalogList")) $("bankCatalogList").innerHTML = "";
      return;
    }
    renderBankCatalog({ onAfterChange });
  } catch {
    if (statusEl) statusEl.textContent = t("catalog_err");
    if ($("bankCatalogList")) $("bankCatalogList").innerHTML = "";
  }
}

function toggleFormQuestionType(type) {
  const isNum = type === "numeric";
  $("qFormMcWrap")?.classList.toggle("hidden", isNum);
  $("qFormNumericWrap")?.classList.toggle("hidden", !isNum);
  ["qFormOptA", "qFormOptB", "qFormOptC", "qFormOptD"].forEach((id) => {
    const el = $(id);
    if (el) el.required = !isNum;
  });
  if ($("qFormNumAnswer")) $("qFormNumAnswer").required = isNum;
}

function updateDiagramFormPreview() {
  const wrap = $("qFormDiagramPreview");
  const raw = ($("qFormDiagram")?.value || "").trim();
  if (!wrap) return;
  const diag = buildDiagramMarkup(raw);
  if (diag) {
    wrap.innerHTML = diag.html;
    wrap.classList.remove("hidden");
  } else {
    wrap.innerHTML = "";
    wrap.classList.add("hidden");
  }
}

function resetQuestionForm() {
  editingQuestionId = null;
  $("addQuestionForm")?.reset();
  if ($("qFormType")) $("qFormType").value = "mc";
  toggleFormQuestionType("mc");
  if ($("qFormDiagram")) $("qFormDiagram").value = "";
  updateDiagramFormPreview();
  if ($("qFormTitle")) $("qFormTitle").textContent = t("form_add_title");
  if ($("qFormSubmitBtn")) $("qFormSubmitBtn").textContent = t("btn_save_q");
  $("qFormCancelEditBtn")?.classList.add("hidden");
}

function startEditingQuestion(q) {
  editingQuestionId = q.id;
  const isNum = q.type === "numeric";
  if ($("qFormTopic")) $("qFormTopic").value = q.topic || "General";
  if ($("qFormType")) $("qFormType").value = isNum ? "numeric" : "mc";
  toggleFormQuestionType(isNum ? "numeric" : "mc");
  if ($("qFormPaper")) $("qFormPaper").value = q.paper || "";
  if ($("qFormStem")) $("qFormStem").value = q.question || "";
  if ($("qFormDiagram")) $("qFormDiagram").value = q.diagram || "";
  updateDiagramFormPreview();

  if (isNum) {
    if ($("qFormNumAnswer")) $("qFormNumAnswer").value = q.answerValue ?? "";
    if ($("qFormNumTolerance")) $("qFormNumTolerance").value = q.tolerance ?? "";
    if ($("qFormNumUnit")) $("qFormNumUnit").value = q.unit || "";
  } else {
    if ($("qFormAnswer")) $("qFormAnswer").value = String(q.answer ?? 0);
    ["A", "B", "C", "D"].forEach((lbl, idx) => {
      const el = $(`qFormOpt${lbl}`);
      if (el) el.value = q.options?.[idx] || "";
    });
  }
  if ($("qFormExplanation")) $("qFormExplanation").value = q.explanation || "";
  if ($("qFormFramework")) $("qFormFramework").value = q.framework || "";
  if ($("qFormTitle")) $("qFormTitle").textContent = t("form_edit_title");
  if ($("qFormSubmitBtn")) $("qFormSubmitBtn").textContent = t("btn_update_q");
  $("qFormCancelEditBtn")?.classList.remove("hidden");
  $("addQuestionForm")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

export function openQuestionPreview(q) {
  if ($("previewTopicBadge")) $("previewTopicBadge").textContent = q.topic || "General";
  if ($("previewPaperBadge")) $("previewPaperBadge").textContent = q.paper || "Practice";
  const isNumeric = q.type === "numeric";
  $("previewTypeBadge")?.classList.toggle("hidden", !isNumeric);

  const diagObj = buildDiagramMarkup(q.diagram);
  const diagHtml = diagObj
    ? `<div class="diagram-light-surface rounded-xl border border-slate-200 bg-white p-3 flex justify-center overflow-x-auto">${diagObj.html}</div>`
    : "";

  let answerHtml = "";
  if (isNumeric) {
    const tolStr = typeof q.tolerance === "number" ? ` (±${escapeHtml(q.tolerance)})` : "";
    answerHtml = `<div class="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-semibold">${escapeHtml(t("answer_label"))} ${escapeHtml(q.answerValue)}${q.unit ? " " + formatRichText(q.unit) : ""}${tolStr}</div>`;
  } else if (Array.isArray(q.options)) {
    const labels = ["A", "B", "C", "D"];
    answerHtml = `<div class="space-y-2">` +
      q.options
        .map((opt, idx) => {
          const isCorrect = idx === q.answer;
          return `
            <div class="flex items-start gap-2.5 p-3 rounded-xl border ${
              isCorrect
                ? "bg-emerald-50 dark:bg-emerald-900/30 border-emerald-400 dark:border-emerald-600 text-emerald-900 dark:text-emerald-100 font-medium"
                : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            }">
              <span class="w-6 h-6 rounded-lg ${isCorrect ? "bg-emerald-200 dark:bg-emerald-800 text-emerald-900 dark:text-emerald-100" : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300"} font-bold text-xs flex items-center justify-center shrink-0">${labels[idx] || ""}</span>
              <span class="leading-snug flex-1">${formatRichText(opt)}</span>
              ${isCorrect ? '<span class="text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">✓</span>' : ""}
            </div>`;
        })
        .join("") +
      `</div>`;
  }

  const m = state.mastery[q.id];
  const noteHtml = m?.mistakeTag || m?.note
    ? `<div class="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-900/25 border border-amber-200 dark:border-amber-700 space-y-1">
        <p class="text-[11px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">${escapeHtml(t("lbl_mistake_tag"))} ${m.mistakeTag ? escapeHtml(t("tag_" + m.mistakeTag)) : escapeHtml(t("tag_none"))}</p>
        ${m.note ? `<p class="text-xs sm:text-sm text-amber-950 dark:text-amber-100 whitespace-pre-line">${escapeHtml(m.note)}</p>` : ""}
      </div>`
    : "";

  const expHtml = q.explanation
    ? `<div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-1">
        <p class="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">${escapeHtml(t("lbl_explanation"))}</p>
        <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">${formatRichText(q.explanation)}</p>
      </div>`
    : "";

  const fwHtml = q.framework
    ? `<div class="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 space-y-1">
        <p class="text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-300">${escapeHtml(t("lbl_framework"))}</p>
        <p class="text-xs sm:text-sm text-blue-900 dark:text-blue-100 whitespace-pre-line leading-relaxed">${formatRichText(q.framework)}</p>
      </div>`
    : "";

  if ($("questionPreviewBody")) {
    $("questionPreviewBody").innerHTML = `
      <p class="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 whitespace-pre-line leading-relaxed">${formatRichText(q.question || "")}</p>
      ${diagHtml}
      ${answerHtml}
      ${noteHtml}
      ${expHtml}
      ${fwHtml}
    `;
  }
  $("questionPreviewModal")?.classList.remove("hidden");
}

export function renderQuestionBank({ onAfterChange } = {}) {
  const container = $("questionBankList");
  if (!container) return;

  const query = ($("bankSearchInput")?.value || "").trim().toLowerCase();
  const statusFilter = $("bankStatusFilter")?.value || "all";
  const tagFilter = $("bankTagFilter")?.value || "all";
  let list = getSubjectQuestions();

  if (query) {
    list = list.filter((q) => {
      const m = state.mastery[q.id];
      return (
        String(q.question || "").toLowerCase().includes(query) ||
        String(q.topic || "").toLowerCase().includes(query) ||
        String(q.paper || "").toLowerCase().includes(query) ||
        String(m?.note || "").toLowerCase().includes(query)
      );
    });
  }

  if (statusFilter !== "all") {
    list = list.filter((q) => {
      const m = state.mastery[q.id];
      if (statusFilter === "mastered") return Boolean(m?.mastered);
      if (statusFilter === "review") return Boolean(m && (Number(m.wrong) || 0) > 0 && !m.mastered);
      if (statusFilter === "due") return isQuestionDue(q.id);
      if (statusFilter === "new") return !m || !m.attempted;
      if (statusFilter === "starred") return Boolean(m?.starred);
      return true;
    });
  }

  if (tagFilter !== "all") {
    list = list.filter((q) => (state.mastery[q.id]?.mistakeTag || "") === tagFilter);
  }

  if (!list.length) {
    container.innerHTML = `<p class="text-xs sm:text-sm text-slate-400 text-center py-6">${escapeHtml(t("no_questions_found"))}</p>`;
    return;
  }

  const labels = ["A", "B", "C", "D"];
  container.innerHTML = list
    .map((q) => {
      const m = state.mastery[q.id];
      const statusBadge = m?.mastered
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700">${escapeHtml(t("badge_mastered"))}</span>`
        : (Number(m?.wrong) || 0) > 0 && (Number(m?.streak) || 0) === 0
          ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-700">${escapeHtml(t("badge_review"))}</span>`
          : m?.attempted
            ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700">${escapeHtml(t("badge_attempted", { streak: m.streak || 0 }))}</span>`
            : `<span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300">${escapeHtml(t("badge_new"))}</span>`;

      const dueBadge = isQuestionDue(q.id)
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-50 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-700">${escapeHtml(t("badge_due"))}</span>`
        : "";
      const tagBadge = m?.mistakeTag && MISTAKE_TAGS.includes(m.mistakeTag)
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-700">${escapeHtml(t("tag_" + m.mistakeTag))}</span>`
        : "";
      const starBadge = m?.starred
        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700">${escapeHtml(t("badge_starred"))}</span>`
        : "";
      const hasDiagram = Boolean(q.diagram && String(q.diagram).trim());
      const isNumeric = q.type === "numeric";
      const answerSummary = isNumeric
        ? `${escapeHtml(t("answer_label"))} <strong class="text-slate-700 dark:text-slate-200">${escapeHtml(q.answerValue)}${q.unit ? " " + formatRichText(q.unit) : ""}</strong>`
        : `${escapeHtml(t("answer_label"))} <strong class="text-slate-700 dark:text-slate-200">${labels[q.answer] || "?"}</strong> — ${formatRichText(q.options?.[q.answer] || "")}`;

      return `
        <div data-preview-id="${escapeHtml(q.id)}" class="bank-q-row border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-slate-50/50 dark:bg-slate-900/40 hover:bg-blue-50/40 dark:hover:bg-blue-900/20 hover:border-blue-300 dark:hover:border-blue-700 transition cursor-pointer space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">${escapeHtml(q.topic || "General")}</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300">${escapeHtml(q.paper || "Practice")}</span>
              ${isNumeric ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-700">${escapeHtml(t("badge_calc"))}</span>` : ""}
              ${hasDiagram ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700">${escapeHtml(t("badge_diagram"))}</span>` : ""}
              ${starBadge}${statusBadge}${dueBadge}${tagBadge}
            </div>
            <div class="flex items-center gap-1">
              <button type="button" data-edit-id="${escapeHtml(q.id)}" class="edit-q-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 border border-transparent hover:border-blue-200 dark:hover:border-blue-700 transition">${escapeHtml(t("btn_edit"))}</button>
              <button type="button" data-del-id="${escapeHtml(q.id)}" class="del-q-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 border border-transparent hover:border-rose-200 dark:hover:border-rose-800 transition">${escapeHtml(t("btn_delete"))}</button>
            </div>
          </div>
          <p class="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 whitespace-pre-line">${formatRichText(q.question || "")}</p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">${answerSummary}</p>
        </div>`;
    })
    .join("");

  container.querySelectorAll(".bank-q-row").forEach((row) => {
    row.addEventListener("click", (e) => {
      if (e.target.closest(".del-q-btn") || e.target.closest(".edit-q-btn")) return;
      const q = state.questions.find((item) => item.id === row.getAttribute("data-preview-id"));
      if (q) openQuestionPreview(q);
    });
  });

  container.querySelectorAll(".edit-q-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const q = state.questions.find((item) => item.id === btn.getAttribute("data-edit-id"));
      if (q) startEditingQuestion(q);
    });
  });

  container.querySelectorAll(".del-q-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-del-id");
      if (editingQuestionId === id) resetQuestionForm();
      state.questions = state.questions.filter((q) => q.id !== id);
      delete state.mastery[id];
      saveState();
      if (typeof onAfterChange === "function") onAfterChange();
      showToast(t("toast_q_deleted"));
    });
  });
}

function parseMarkdownQuestions(text) {
  const blocks = text
    .split(/\n(?=###\s+|\*\*Q\d+|Q\d+[\.\):]\s+)/i)
    .map((b) => b.trim())
    .filter(Boolean);
  const parsed = [];
  blocks.forEach((block, i) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length < 5) return;
    const optLines = [];
    const stem = [];
    let answerIdx = 0;
    let explanation = "";
    let framework = "";
    let topic = "Imported";
    let paper = "Markdown Import";

    lines.forEach((line) => {
      const optMatch = line.match(/^[-*]?\s*([A-D])[\.\)]\s+(.+)$/);
      const ansMatch = line.match(/^(?:\*\*)?(?:Answer|Ans)(?:\*\*)?:\s*([A-D])/i);
      const expMatch = line.match(/^(?:\*\*)?Explanation(?:\*\*)?:\s*(.+)$/i);
      const fwMatch = line.match(/^(?:\*\*)?Framework(?:\*\*)?:\s*(.+)$/i);
      const topicMatch = line.match(/^(?:\*\*)?Topic(?:\*\*)?:\s*(.+)$/i);
      const paperMatch = line.match(/^(?:\*\*)?Paper(?:\*\*)?:\s*(.+)$/i);

      if (optMatch) optLines.push(optMatch[2].trim());
      else if (ansMatch) answerIdx = "ABCD".indexOf(ansMatch[1].toUpperCase());
      else if (expMatch) explanation = expMatch[1].trim();
      else if (fwMatch) framework = fwMatch[1].trim();
      else if (topicMatch) topic = topicMatch[1].trim();
      else if (paperMatch) paper = paperMatch[1].trim();
      else stem.push(line.replace(/^#+\s*/, ""));
    });

    if (optLines.length === 4 && stem.length) {
      parsed.push({
        id: `md_${Date.now()}_${i}`,
        subjectId: state.activeSubjectId,
        topic: ensureTopicExists(topic),
        paper,
        question: stem.join("\n"),
        options: optLines,
        answer: answerIdx >= 0 ? answerIdx : 0,
        explanation,
        framework
      });
    }
  });
  return parsed;
}

export function exportFullBackup() {
  downloadJsonFile(
    {
      type: "hkdse_full_backup",
      subjects: state.subjects,
      questions: state.questions,
      mastery: state.mastery,
      stats: state.stats,
      subjectStats: state.subjectStats,
      history: state.history,
      activeSubjectId: state.activeSubjectId,
      exportedAt: new Date().toISOString()
    },
    `hkdse_revision_backup_${new Date().toISOString().slice(0, 10)}.json`
  );
  showToast(t("toast_backup_exported"));
}

export function exportProgressJson() {
  downloadJsonFile(
    {
      type: "hkdse_progress_backup",
      mastery: state.mastery,
      stats: state.stats,
      subjectStats: state.subjectStats,
      history: state.history,
      exportedAt: new Date().toISOString()
    },
    `hkdse_progress_backup_${new Date().toISOString().slice(0, 10)}.json`
  );
  showToast(t("toast_progress_exported"));
}

export function initBankManager({ onAfterChange } = {}) {
  $("qFormType")?.addEventListener("change", (e) => toggleFormQuestionType(e.target.value));
  $("qFormDiagram")?.addEventListener("input", updateDiagramFormPreview);
  $("qFormClearDiagramBtn")?.addEventListener("click", () => {
    if ($("qFormDiagram")) $("qFormDiagram").value = "";
    updateDiagramFormPreview();
  });
  $("qFormDiagramFile")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1.5 * 1024 * 1024) {
      showToast(t("toast_diagram_too_big"), true);
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const val = String(ev.target?.result || "");
      if ($("qFormDiagram")) $("qFormDiagram").value = val;
      updateDiagramFormPreview();
    };
    if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
      reader.readAsText(file);
    } else {
      reader.readAsDataURL(file);
    }
    e.target.value = "";
  });

  $("qFormCancelEditBtn")?.addEventListener("click", resetQuestionForm);

  $("addQuestionForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const isNum = $("qFormType")?.value === "numeric";
    const topic = ensureTopicExists($("qFormTopic")?.value || "General");
    const diagram = ($("qFormDiagram")?.value || "").trim();
    const paper = $("qFormPaper")?.value.trim() || "Custom";
    const stem = $("qFormStem")?.value.trim() || "";
    const explanation = $("qFormExplanation")?.value.trim() || "";
    const framework = $("qFormFramework")?.value.trim() || "";

    let qObj;
    if (isNum) {
      const val = Number($("qFormNumAnswer")?.value);
      if (!Number.isFinite(val)) return showToast(t("toast_invalid_num"), true);
      const tolRaw = ($("qFormNumTolerance")?.value || "").trim();
      const tol = tolRaw === "" ? undefined : Number(tolRaw);
      qObj = {
        id: editingQuestionId || `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subjectId: state.activeSubjectId,
        topic,
        paper,
        type: "numeric",
        question: stem,
        diagram,
        answerValue: val,
        tolerance: typeof tol === "number" && Number.isFinite(tol) ? Math.abs(tol) : undefined,
        unit: $("qFormNumUnit")?.value.trim() || "",
        explanation,
        framework
      };
    } else {
      qObj = {
        id: editingQuestionId || `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subjectId: state.activeSubjectId,
        topic,
        paper,
        question: stem,
        diagram,
        options: [
          $("qFormOptA")?.value.trim() || "",
          $("qFormOptB")?.value.trim() || "",
          $("qFormOptC")?.value.trim() || "",
          $("qFormOptD")?.value.trim() || ""
        ],
        answer: parseInt($("qFormAnswer")?.value || "0", 10),
        explanation,
        framework
      };
    }

    if (editingQuestionId) {
      const idx = state.questions.findIndex((item) => item.id === editingQuestionId);
      if (idx >= 0) state.questions[idx] = { ...state.questions[idx], ...qObj };
      showToast(t("toast_q_updated"));
    } else {
      state.questions.push(qObj);
      showToast(t("toast_q_added"));
    }

    resetQuestionForm();
    saveState();
    if (typeof onAfterChange === "function") onAfterChange();
  });

  $("manageImportInput")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || "").trim();
      if (!content) return showToast("File is empty.", true);
      try {
        if (file.name.toLowerCase().endsWith(".md") && !content.startsWith("{") && !content.startsWith("[")) {
          const importedQs = parseMarkdownQuestions(content);
          if (!importedQs.length) return showToast("No valid MCQs found in Markdown.", true);
          const existingIds = new Set(state.questions.map((q) => q.id));
          let added = 0;
          importedQs.forEach((q) => {
            if (!existingIds.has(q.id)) {
              state.questions.push(q);
              added++;
            }
          });
          saveState();
          if (typeof onAfterChange === "function") onAfterChange();
          showToast(`+${added} Qs (Markdown)`);
          return;
        }
        const data = JSON.parse(content);
        if (data && data.type === "hkdse_full_backup") {
          if (Array.isArray(data.subjects)) {
            data.subjects.forEach((inSubj) => {
              if (!inSubj?.id) return;
              const ex = state.subjects.find((s) => s.id === inSubj.id);
              if (!ex) state.subjects.push(inSubj);
              else if (Array.isArray(inSubj.topics)) {
                inSubj.topics.forEach((tp) => { if (!ex.topics.includes(tp)) ex.topics.push(tp); });
              }
            });
          }
          if (data.mastery) state.mastery = mergeMasteryMaps(state.mastery, data.mastery);
          if (data.subjectStats) state.subjectStats = { ...state.subjectStats, ...data.subjectStats };
          if (Array.isArray(data.history)) state.history = mergeHistoryArrays(state.history, data.history);
        }
        const res = mergeBankPayload(data, undefined);
        if (res.addedQ === 0 && res.updatedQ === 0) {
          return showToast("No valid questions found in JSON.", true);
        }
        saveState();
        if (typeof onAfterChange === "function") onAfterChange();
        showToast(data.type === "hkdse_full_backup" ? t("toast_full_imported") : `+${res.addedQ} / ↻${res.updatedQ} Qs`);
      } catch (err) {
        showToast(`Import failed: ${err.message}`, true);
      }
    };
    reader.readAsText(file);
  });

  $("downloadSampleJsonBtn")?.addEventListener("click", () => {
    downloadJsonFile(
      {
        subjects: [{ id: "physics", name: "Physics", topics: ["Sample Topic"] }],
        questions: [
          {
            id: "sample_mc_01",
            subjectId: "physics",
            topic: "Sample Topic",
            paper: "Original Practice",
            question: "What is the effective permeability of a medium with relative permeability $\\mu_r$?",
            options: ["$\\mu_0 + \\mu_r$", "$\\mu_0 \\mu_r$", "$\\mu_0 / \\mu_r$", "$\\mu_r / \\mu_0$"],
            answer: 1,
            explanation: "Effective permeability is given by $\\mu = \\mu_0 \\mu_r$.",
            framework: "Recall $B = \\mu_0 \\mu_r n I$ for a core-filled solenoid."
          },
          {
            id: "sample_calc_01",
            subjectId: "physics",
            topic: "Sample Topic",
            paper: "Original Practice • Calc",
            type: "numeric",
            question: "Calculate the kinetic energy of a 2 kg object moving at $3\\text{ m s}^{-1}$.",
            answerValue: 9,
            tolerance: 0.1,
            unit: "J",
            explanation: "$E_K = \\frac{1}{2}mv^2 = \\frac{1}{2}(2)(3^2) = 9\\text{ J}$.",
            framework: "Use $E_K = \\frac{1}{2}mv^2$."
          }
        ]
      },
      "sample_question_bank.json"
    );
    showToast(t("toast_sample_downloaded"));
  });

  const handleProgressImport = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(String(ev.target?.result || ""));
        if (!data || (!data.mastery && !data.stats && !data.history && !data.questions)) {
          return showToast("Invalid backup file.", true);
        }
        if (data.mastery) state.mastery = mergeMasteryMaps(state.mastery, data.mastery);
        if (data.subjectStats) state.subjectStats = { ...state.subjectStats, ...data.subjectStats };
        if (Array.isArray(data.history)) state.history = mergeHistoryArrays(state.history, data.history);
        if (data.questions && Array.isArray(data.questions)) {
          mergeBankPayload(data, undefined);
        }
        saveState();
        if (typeof onAfterChange === "function") onAfterChange();
        showToast(data.questions ? t("toast_full_imported") : t("toast_progress_imported"));
      } catch (err) {
        showToast(`Invalid JSON: ${err.message}`, true);
      }
    };
    reader.readAsText(file);
  };

  $("exportBackupBtn")?.addEventListener("click", exportFullBackup);
  $("exportBackupBtnMobile")?.addEventListener("click", exportFullBackup);
  $("exportFullBackupBtnStats")?.addEventListener("click", exportFullBackup);
  $("exportProgressBtn")?.addEventListener("click", exportProgressJson);
  $("importProgressInput")?.addEventListener("change", (e) => {
    handleProgressImport(e.target.files?.[0]);
    e.target.value = "";
  });
  $("importFullInputStats")?.addEventListener("change", (e) => {
    handleProgressImport(e.target.files?.[0]);
    e.target.value = "";
  });

  $("refreshCatalogBtn")?.addEventListener("click", () => loadBankCatalog({ onAfterChange }));
  $("downloadAllBanksBtn")?.addEventListener("click", async () => {
    if (!bankCatalog.length) return showToast("No banks in catalog.", true);
    const btn = $("downloadAllBanksBtn");
    btn.disabled = true;
    btn.textContent = "...";
    let totalLoaded = 0;
    for (const item of bankCatalog) {
      try {
        const res = await fetch(`./banks/${encodeURIComponent(item.file)}?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) continue;
        const data = await res.json();
        totalLoaded += mergeBankPayload(data, item.file).totalInFile;
      } catch {}
    }
    saveState();
    if (typeof onAfterChange === "function") onAfterChange();
    renderBankCatalog({ onAfterChange });
    btn.disabled = false;
    btn.textContent = t("btn_download_all");
    showToast(`${totalLoaded} Qs (${bankCatalog.length})`);
  });

  $("bankSearchInput")?.addEventListener("input", () => renderQuestionBank({ onAfterChange }));
  $("bankStatusFilter")?.addEventListener("change", () => renderQuestionBank({ onAfterChange }));
  $("bankTagFilter")?.addEventListener("change", () => renderQuestionBank({ onAfterChange }));
  $("closePreviewModalBtn")?.addEventListener("click", () => $("questionPreviewModal")?.classList.add("hidden"));
  $("questionPreviewModal")?.addEventListener("click", (e) => {
    if (e.target === $("questionPreviewModal")) $("questionPreviewModal").classList.add("hidden");
  });

  toggleFormQuestionType("mc");
  return { getActiveSubject };
}
