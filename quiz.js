import { MISTAKE_TAGS } from "./config.js";
import { trackEvent } from "./firebase-sync.js";
import { t } from "./i18n.js";
import { getReferenceSheetForSubject } from "./reference-sheets.js";
import {
  getActiveSubject,
  getSubjectQuestions,
  isQuestionDue,
  recordQuestionOutcome,
  saveState,
  state,
  updateQuestionMeta
} from "./state.js";
import {
  $,
  buildDiagramMarkup,
  buildReportUrl,
  escapeHtml,
  formatElapsed,
  formatRichText,
  parseNumericInput,
  showToast,
  shuffleArray
} from "./utils.js";

export function createQuizController({ diagramCtrl, draftCtrl, onAfterUpdate, onSwitchToManage, onUpdateBankDiscovery }) {
  let quizStyle = "practice"; // "practice" | "exam"
  let timerMode = "off";      // "off" | "stopwatch" | "countdown"
  let quizQueue = [];
  let quizIndex = 0;
  let roundCorrect = 0;
  let roundAnsweredCount = 0;
  let currentAnswered = false;
  let quizActive = false;
  let roundTopic = "ALL";
  let roundWrongItems = [];
  let roundAllItems = [];
  let examReviewShowAll = false;

  // Per-question draft/exam state
  let examResponses = {};        // { qId: { choiceIdx?: number, numericRaw?: string } }
  let eliminatedOptions = {};    // { qId: Set<number> }
  let qTimeAccumSec = {};        // { qId: number }
  let qEnterTimestamp = 0;

  // Timer
  let timerInterval = null;
  let timerElapsedSec = 0;
  let timerLimitSec = 0;

  const isQuizActive = () => quizActive;

  const setQuizFocusMode = (active) => {
    $("topHeader")?.classList.toggle("hidden", active);
    $("quickStatsSection")?.classList.toggle("hidden", active);
    $("siteFooter")?.classList.toggle("hidden", active);
    if (active) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const stopTimer = () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  };

  const flushCurrentQuestionTime = () => {
    const q = quizQueue[quizIndex];
    if (!q || !qEnterTimestamp) return;
    const delta = Math.max(0, (Date.now() - qEnterTimestamp) / 1000);
    qTimeAccumSec[q.id] = (qTimeAccumSec[q.id] || 0) + delta;
    qEnterTimestamp = 0;
  };

  const updateTimerUI = () => {
    const wrap = $("quizTimerDisplay");
    const txt = $("quizTimerText");
    if (!wrap || !txt) return;
    if (timerMode === "off") {
      wrap.classList.add("hidden");
      return;
    }
    wrap.classList.remove("hidden");
    if (timerMode === "countdown") {
      const rem = Math.max(0, timerLimitSec - timerElapsedSec);
      txt.textContent = formatElapsed(rem);
      const urgent = rem <= 30;
      wrap.className = urgent
        ? "inline-flex items-center gap-1.5 text-xs font-bold tabular-nums px-2.5 py-1 rounded-full border bg-rose-50 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700 animate-pulse"
        : "inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums px-2.5 py-1 rounded-full border bg-amber-50 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700";
    } else {
      txt.textContent = formatElapsed(timerElapsedSec);
      wrap.className = "inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums px-2.5 py-1 rounded-full border bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600";
    }
  };

  const startTimer = () => {
    stopTimer();
    timerElapsedSec = 0;
    if (timerMode === "off") {
      $("quizTimerDisplay")?.classList.add("hidden");
      return;
    }
    if (timerMode === "countdown") {
      const secPerQ = parseInt($("quizPaceSelect")?.value || "90", 10);
      timerLimitSec = Math.max(30, quizQueue.length * secPerQ);
    } else {
      timerLimitSec = 0;
    }
    updateTimerUI();
    timerInterval = setInterval(() => {
      timerElapsedSec++;
      updateTimerUI();
      if (timerMode === "countdown" && timerElapsedSec >= timerLimitSec) {
        stopTimer();
        showToast(t("toast_time_up"), true);
        finalizeRound({ autoTimeout: true });
      }
    }, 1000);
  };

  const updateQuizStyleUI = () => {
    const isExam = quizStyle === "exam";
    $("stylePracticeBtn")?.classList.toggle("bg-blue-600", !isExam);
    $("stylePracticeBtn")?.classList.toggle("text-white", !isExam);
    $("stylePracticeBtn")?.classList.toggle("border-blue-600", !isExam);
    $("stylePracticeBtn")?.classList.toggle("bg-white", isExam);
    $("stylePracticeBtn")?.classList.toggle("dark:bg-slate-800", isExam);
    $("stylePracticeBtn")?.classList.toggle("text-slate-700", isExam);
    $("stylePracticeBtn")?.classList.toggle("dark:text-slate-200", isExam);
    $("stylePracticeBtn")?.classList.toggle("border-slate-200", isExam);
    $("stylePracticeBtn")?.classList.toggle("dark:border-slate-600", isExam);

    $("styleExamBtn")?.classList.toggle("bg-violet-600", isExam);
    $("styleExamBtn")?.classList.toggle("text-white", isExam);
    $("styleExamBtn")?.classList.toggle("border-violet-600", isExam);
    $("styleExamBtn")?.classList.toggle("bg-white", !isExam);
    $("styleExamBtn")?.classList.toggle("dark:bg-slate-800", !isExam);
    $("styleExamBtn")?.classList.toggle("text-slate-700", !isExam);
    $("styleExamBtn")?.classList.toggle("dark:text-slate-200", !isExam);
    $("styleExamBtn")?.classList.toggle("border-slate-200", !isExam);
    $("styleExamBtn")?.classList.toggle("dark:border-slate-600", !isExam);

    $("examStyleHint")?.classList.toggle("hidden", !isExam);
    if ($("startQuizBtn")) {
      $("startQuizBtn").textContent = isExam ? t("btn_start_exam") : t("btn_start");
    }
  };

  const updateTimerModeUI = () => {
    document.querySelectorAll(".timer-seg-btn").forEach((btn) => {
      const m = btn.getAttribute("data-timer-mode");
      const active = m === timerMode;
      btn.className = active
        ? "timer-seg-btn px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white shadow-sm transition"
        : "timer-seg-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition";
    });
    $("quizPaceWrap")?.classList.toggle("hidden", timerMode !== "countdown");
  };

  const getFilteredQuizPool = (overrideMode = null) => {
    const topic = $("quizTopicSelect")?.value || "ALL";
    const mode = overrideMode || $("quizModeSelect")?.value || "all";
    let pool = getSubjectQuestions();
    if (topic !== "ALL") pool = pool.filter((q) => q.topic === topic);
    if (mode === "new") pool = pool.filter((q) => !state.mastery[q.id]?.attempted);
    if (mode === "due") pool = pool.filter((q) => isQuestionDue(q.id));
    if (mode === "wrong") pool = pool.filter((q) => (Number(state.mastery[q.id]?.wrong) || 0) > 0 && !state.mastery[q.id]?.mastered);
    if (mode === "starred") pool = pool.filter((q) => Boolean(state.mastery[q.id]?.starred));
    return pool;
  };

  const updateSetupCountHint = () => {
    const hint = $("setupCountHint");
    if (!hint) return;
    const pool = getFilteredQuizPool();
    const limitVal = $("quizCountSelect")?.value || "ALL";
    const newCount = pool.filter((q) => !state.mastery[q.id]?.attempted).length;
    const dueCount = pool.filter((q) => isQuestionDue(q.id)).length;
    const starCount = pool.filter((q) => Boolean(state.mastery[q.id]?.starred)).length;
    if (limitVal !== "ALL" && parseInt(limitVal, 10) < pool.length) {
      hint.textContent = t("setup_count_selected", {
        limit: limitVal,
        total: pool.length,
        newCount,
        dueCount,
        starCount
      });
    } else {
      hint.textContent = t("setup_count_avail", { total: pool.length, newCount, dueCount, starCount });
    }
  };

  const updateRefSheetButtonForActiveSubject = () => {
    const btn = $("toggleFormulaBtn");
    const label = $("toggleFormulaBtnLabel");
    if (!btn) return;
    const sheet = getReferenceSheetForSubject(getActiveSubject());
    if (!sheet) {
      btn.classList.add("hidden");
    } else {
      btn.classList.remove("hidden");
      if (label) label.textContent = sheet.buttonLabel;
    }
  };

  const openReferenceSheetModal = () => {
    const sheet = getReferenceSheetForSubject(getActiveSubject());
    if (!sheet) return;
    if ($("refSheetTitle")) $("refSheetTitle").textContent = sheet.title;
    if ($("refSheetSubtitle")) $("refSheetSubtitle").textContent = sheet.subtitle;
    if ($("refSheetBody")) $("refSheetBody").innerHTML = sheet.html;
    $("formulaModal")?.classList.remove("hidden");
  };

  const setStarButtonUI = (starred) => {
    const btn = $("starQuestionBtn");
    if (!btn) return;
    if (starred) {
      btn.className = "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 transition";
      btn.textContent = `★ ${t("btn_starred")}`;
    } else {
      btn.className = "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-700 hover:bg-amber-50 dark:hover:bg-amber-900/30 text-slate-600 dark:text-slate-200 border border-slate-200 dark:border-slate-600 transition";
      btn.textContent = `☆ ${t("btn_star")}`;
    }
  };

  const toggleStarCurrentQuestion = () => {
    if (!quizActive) return;
    const q = quizQueue[quizIndex];
    if (!q) return;
    const next = !Boolean(state.mastery[q.id]?.starred);
    updateQuestionMeta(q.id, { starred: next });
    setStarButtonUI(next);
    renderExamPalette();
    showToast(next ? t("toast_star_added") : t("toast_star_removed"));
    if (typeof onAfterUpdate === "function") onAfterUpdate({ skipQuizRefresh: true });
  };

  const renderExamPalette = () => {
    const wrap = $("examPaletteWrap");
    const grid = $("examPaletteGrid");
    if (!wrap || !grid) return;
    if (quizStyle !== "exam" || !quizActive) {
      wrap.classList.add("hidden");
      return;
    }
    wrap.classList.remove("hidden");
    grid.innerHTML = quizQueue
      .map((q, idx) => {
        const resp = examResponses[q.id];
        const answered = q.type === "numeric"
          ? Boolean(resp?.numericRaw && resp.numericRaw.trim() !== "")
          : typeof resp?.choiceIdx === "number";
        const flagged = Boolean(state.mastery[q.id]?.starred);
        const isCurrent = idx === quizIndex;

        let cls = "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300";
        if (answered) {
          cls = "bg-blue-600 border-blue-600 text-white";
        }
        if (isCurrent) {
          cls += " ring-2 ring-offset-1 ring-violet-500 dark:ring-offset-slate-900";
        }
        return `
          <button type="button" data-jump-idx="${idx}" class="palette-jump-btn relative w-8 h-8 rounded-lg border text-xs font-bold tabular-nums transition ${cls}">
            ${idx + 1}
            ${flagged ? `<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white dark:border-slate-900"></span>` : ""}
          </button>`;
      })
      .join("");

    grid.querySelectorAll(".palette-jump-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.getAttribute("data-jump-idx"), 10);
        if (Number.isInteger(idx) && idx >= 0 && idx < quizQueue.length) {
          jumpToQuestion(idx);
        }
      });
    });
  };

  const renderMistakeControls = (q, containerEl) => {
    if (!containerEl || !q) return;
    const m = state.mastery[q.id] || {};
    const curTag = m.mistakeTag || "";
    const curNote = m.note || "";
    containerEl.innerHTML = `
      <div class="pt-3 mt-3 border-t border-black/10 dark:border-white/10 space-y-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 mr-1">${escapeHtml(t("lbl_mistake_tag"))}</span>
          ${MISTAKE_TAGS.map((tag) => {
            const active = curTag === tag;
            return `<button type="button" data-mistake-tag="${tag}" data-q-id="${escapeHtml(q.id)}" class="mistake-tag-btn px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
              active
                ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:border-amber-400"
            }">${escapeHtml(t("tag_" + tag))}</button>`;
          }).join("")}
        </div>
        <div class="flex items-center gap-2">
          <input type="text" data-note-q-id="${escapeHtml(q.id)}" value="${escapeHtml(curNote)}" placeholder="${escapeHtml(t("lbl_mistake_note_ph"))}" class="mistake-note-input flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-400" />
          <button type="button" data-save-note-q-id="${escapeHtml(q.id)}" class="save-mistake-note-btn px-2.5 py-1.5 rounded-lg bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 text-[11px] font-semibold hover:opacity-90 transition shrink-0">Save</button>
        </div>
      </div>`;

    containerEl.querySelectorAll(".mistake-tag-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qId = btn.getAttribute("data-q-id");
        const tag = btn.getAttribute("data-mistake-tag");
        const prev = state.mastery[qId]?.mistakeTag || "";
        const next = prev === tag ? "" : tag;
        updateQuestionMeta(qId, { mistakeTag: next });
        renderMistakeControls(q, containerEl);
      });
    });

    containerEl.querySelector(".save-mistake-note-btn")?.addEventListener("click", () => {
      const inp = containerEl.querySelector(".mistake-note-input");
      const qId = inp?.getAttribute("data-note-q-id");
      if (!qId) return;
      updateQuestionMeta(qId, { note: inp.value.trim() });
      showToast(t("toast_note_saved"));
    });
  };

  const evaluateQuestionObj = (q, resp) => {
    const isNum = q.type === "numeric";
    if (isNum) {
      const raw = String(resp?.numericRaw ?? "").trim();
      if (!raw) return { status: "unanswered", userDisplay: t("lbl_unanswered") };
      const userVal = parseNumericInput(raw);
      if (!Number.isFinite(userVal)) return { status: "unanswered", userDisplay: raw };
      const target = Number(q.answerValue);
      const tol = typeof q.tolerance === "number" ? q.tolerance : Math.abs(target) * 0.02 + 1e-6;
      const ok = Math.abs(userVal - target) <= tol;
      return {
        status: ok ? "correct" : "wrong",
        userDisplay: `${raw}${q.unit ? " " + q.unit : ""}`
      };
    }
    if (typeof resp?.choiceIdx !== "number") {
      return { status: "unanswered", userDisplay: t("lbl_unanswered") };
    }
    const labels = ["A", "B", "C", "D"];
    const ok = resp.choiceIdx === q.answer;
    return {
      status: ok ? "correct" : "wrong",
      userDisplay: `${labels[resp.choiceIdx] || "?"}: ${q.options?.[resp.choiceIdx] || ""}`
    };
  };

  const renderFeedbackBox = (q, status, qSec) => {
    const fb = $("feedbackBox");
    const m = state.mastery[q.id];
    const labels = ["A", "B", "C", "D"];
    const isNum = q.type === "numeric";
    const target = Number(q.answerValue);
    const tol = typeof q.tolerance === "number" ? q.tolerance : Math.round((Math.abs(target) * 0.02 + 1e-6) * 1000) / 1000;
    const unitStr = q.unit ? ` ${q.unit}` : "";

    if (status === "correct") {
      fb.className = "rounded-xl p-4 text-sm space-y-2 border bg-emerald-50 dark:bg-emerald-900/30 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100";
      $("feedbackTitle").textContent = isNum
        ? t("feedback_correct_num", { target, unit: unitStr })
        : t("feedback_correct");
    } else if (status === "unanswered") {
      fb.className = "rounded-xl p-4 text-sm space-y-2 border bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-700 text-amber-900 dark:text-amber-100";
      $("feedbackTitle").textContent = t("feedback_unanswered", {
        ans: isNum ? `${target}${unitStr}` : labels[q.answer]
      });
    } else {
      fb.className = "rounded-xl p-4 text-sm space-y-2 border bg-rose-50 dark:bg-rose-900/30 border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-100";
      $("feedbackTitle").textContent = isNum
        ? t("feedback_wrong_num", { target, unit: unitStr, tol })
        : t("feedback_wrong", { ans: labels[q.answer] });
    }

    const srsText = m?.intervalDays > 0
      ? t("lbl_srs_next", { days: m.intervalDays })
      : t("lbl_srs_now");
    const timeBadge = typeof qSec === "number" ? `${t("lbl_q_time", { sec: qSec.toFixed(1) })} • ` : "";
    if ($("feedbackMeta")) {
      $("feedbackMeta").textContent = `${timeBadge}${srsText}`;
    }

    if ($("feedbackExplanation")) {
      $("feedbackExplanation").innerHTML = formatRichText(q.explanation || "Review the concept and retry.");
    }
    if ($("feedbackFramework")) {
      if (q.framework) {
        $("feedbackFramework").innerHTML = `<span class="font-bold">${escapeHtml(t("lbl_framework"))}:</span>\n${formatRichText(q.framework)}`;
        $("feedbackFramework").classList.remove("hidden");
      } else {
        $("feedbackFramework").classList.add("hidden");
      }
    }
    if ($("feedbackReportLink")) {
      $("feedbackReportLink").href = buildReportUrl(q.id);
    }

    const mistakeArea = $("feedbackMistakeArea");
    if (mistakeArea) {
      if (status === "wrong" || status === "unanswered") {
        mistakeArea.classList.remove("hidden");
        renderMistakeControls(q, mistakeArea);
      } else {
        mistakeArea.classList.add("hidden");
        mistakeArea.innerHTML = "";
      }
    }
    fb.classList.remove("hidden");
  };

  const renderQuizQuestion = () => {
    const q = quizQueue[quizIndex];
    if (!q) return;

    currentAnswered = quizStyle === "practice" && Boolean(examResponses[q.id]?.graded);
    qEnterTimestamp = Date.now();

    const total = quizQueue.length;
    if ($("quizProgressText")) $("quizProgressText").textContent = `${quizIndex + 1} / ${total}`;
    if ($("quizProgressBar")) $("quizProgressBar").style.width = `${((quizIndex + 1) / total) * 100}%`;

    const liveAccEl = $("quizLiveAccuracy");
    if (liveAccEl) {
      if (quizStyle === "exam") {
        liveAccEl.textContent = t("lbl_exam_mode");
      } else {
        liveAccEl.textContent = t("lbl_live_accuracy", {
          pct: roundAnsweredCount > 0 ? Math.round((roundCorrect / roundAnsweredCount) * 100) : 0
        });
      }
    }

    if ($("quitQuizBtn")) {
      $("quitQuizBtn").textContent = quizStyle === "exam" ? t("btn_submit_exam") : t("btn_quit");
    }

    if ($("qTopicBadge")) $("qTopicBadge").textContent = q.topic || "General";
    if ($("qPaperBadge")) $("qPaperBadge").textContent = q.paper || "Practice";
    if ($("qReportLink")) $("qReportLink").href = buildReportUrl(q.id);
    setStarButtonUI(Boolean(state.mastery[q.id]?.starred));
    if ($("qStem")) $("qStem").innerHTML = formatRichText(q.question || "");

    updateRefSheetButtonForActiveSubject();

    // Diagram with shrink-wrapped stage & onload-synchronized canvas resize!
    const diagContainer = $("qDiagramContainer");
    const diagImgWrap = $("qDiagramImgWrap");
    const diagObj = buildDiagramMarkup(q.diagram, "qActiveDiagramImg");
    if (diagObj && diagContainer && diagImgWrap) {
      diagImgWrap.innerHTML = diagObj.html;
      diagContainer.classList.remove("hidden");
      diagramCtrl.reset();
      const imgEl = $("qActiveDiagramImg");
      const syncSize = () => diagramCtrl.resize(true);
      if (imgEl && !imgEl.complete) {
        imgEl.onload = () => requestAnimationFrame(syncSize);
      } else {
        requestAnimationFrame(() => setTimeout(syncSize, 20));
      }
    } else if (diagContainer && diagImgWrap) {
      diagImgWrap.innerHTML = "";
      diagContainer.classList.add("hidden");
    }

    // Clear draft notes/canvas per question visit
    draftCtrl.reset();
    requestAnimationFrame(() => setTimeout(() => draftCtrl.resize(true), 30));
    if ($("draftNotesInput")) $("draftNotesInput").value = "";

    const isNumeric = q.type === "numeric";
    const optsEl = $("qOptions");
    const numWrap = $("qNumericWrap");
    const savedResp = examResponses[q.id] || {};
    const elimSet = eliminatedOptions[q.id] || new Set();

    if (isNumeric) {
      optsEl.classList.add("hidden");
      optsEl.innerHTML = "";
      numWrap.classList.remove("hidden");
      if ($("qNumericInput")) {
        $("qNumericInput").value = savedResp.numericRaw || "";
        $("qNumericInput").disabled = quizStyle === "practice" && currentAnswered;
        $("qNumericInput").className = "flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500";
      }
      if ($("qNumericUnit")) {
        $("qNumericUnit").textContent = q.unit || "";
        $("qNumericUnit").classList.toggle("hidden", !q.unit);
      }
      if ($("submitNumericBtn")) {
        $("submitNumericBtn").textContent = quizStyle === "exam" ? "Save" : t("btn_check_answer");
        $("submitNumericBtn").disabled = quizStyle === "practice" && currentAnswered;
      }
      if ($("examSavedHint")) {
        $("examSavedHint").classList.toggle("hidden", !(quizStyle === "exam" && savedResp.numericRaw));
      }
    } else {
      numWrap.classList.add("hidden");
      optsEl.classList.remove("hidden");
      const labels = ["A", "B", "C", "D"];
      optsEl.innerHTML = (q.options || [])
        .map((opt, idx) => {
          const isElim = elimSet.has(idx);
          const isExamSelected = quizStyle === "exam" && savedResp.choiceIdx === idx;
          let rowCls = "bg-white dark:bg-slate-800 hover:bg-blue-50/70 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-600 hover:border-blue-300 dark:hover:border-blue-500 text-slate-800 dark:text-slate-100";
          let badgeCls = "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-200";
          if (isExamSelected) {
            rowCls = "bg-blue-50 dark:bg-blue-900/40 border-blue-500 dark:border-blue-400 text-blue-950 dark:text-blue-100 ring-1 ring-blue-400";
            badgeCls = "bg-blue-600 text-white";
          } else if (quizStyle === "practice" && currentAnswered) {
            if (idx === q.answer) {
              rowCls = "bg-emerald-50 dark:bg-emerald-900/35 border-emerald-500 text-emerald-900 dark:text-emerald-100 font-medium";
              badgeCls = "bg-emerald-200 dark:bg-emerald-800 text-emerald-900 dark:text-emerald-100";
            } else if (idx === savedResp.choiceIdx && idx !== q.answer) {
              rowCls = "bg-rose-50 dark:bg-rose-900/35 border-rose-500 text-rose-900 dark:text-rose-100";
              badgeCls = "bg-rose-200 dark:bg-rose-800 text-rose-900 dark:text-rose-100";
            } else {
              rowCls = "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 opacity-55 text-slate-600 dark:text-slate-400";
            }
          }
          return `
            <div class="option-row flex items-stretch gap-1.5" data-opt-idx="${idx}">
              <button type="button" data-idx="${idx}" ${quizStyle === "practice" && currentAnswered ? "disabled" : ""} class="option-btn flex-1 text-left flex items-start gap-3 p-3.5 rounded-xl border transition text-sm ${rowCls} ${isElim ? "opacity-45 line-through" : ""}">
                <span class="w-6 h-6 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 ${badgeCls}">${labels[idx] || ""}</span>
                <span class="leading-snug">${formatRichText(opt)}</span>
              </button>
              <button type="button" data-elim-idx="${idx}" ${quizStyle === "practice" && currentAnswered ? "disabled" : ""} title="${escapeHtml(t("btn_eliminate_opt"))}" class="elim-opt-btn w-8 ${quizStyle === "practice" && currentAnswered ? "opacity-30 cursor-not-allowed" : ""} rounded-xl border text-xs font-bold transition shrink-0 ${
                isElim
                  ? "bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200"
                  : "bg-slate-50 dark:bg-slate-800/70 text-slate-400 hover:text-rose-600 border-slate-200 dark:border-slate-700 hover:border-rose-300"
              }">×</button>
            </div>`;
        })
        .join("");

      optsEl.querySelectorAll(".option-btn").forEach((btn) => {
        btn.addEventListener("click", () => selectOption(parseInt(btn.getAttribute("data-idx"), 10)));
        btn.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          toggleEliminateOption(parseInt(btn.getAttribute("data-idx"), 10));
        });
      });

      optsEl.querySelectorAll(".elim-opt-btn").forEach((btn) => {
        btn.addEventListener("click", () => toggleEliminateOption(parseInt(btn.getAttribute("data-elim-idx"), 10)));
      });
    }

    // Feedback area visibility
    if (quizStyle === "practice" && currentAnswered) {
      const outcome = savedResp.status || "wrong";
      renderFeedbackBox(q, outcome, qTimeAccumSec[q.id]);
    } else {
      $("feedbackBox")?.classList.add("hidden");
    }

    // Navigation buttons
    const prevBtn = $("prevQuestionBtn");
    if (prevBtn) {
      prevBtn.classList.toggle("hidden", quizStyle !== "exam" || quizIndex === 0);
    }

    const nextBtn = $("nextQuestionBtn");
    if (nextBtn) {
      if (quizStyle === "exam") {
        nextBtn.classList.remove("hidden");
        nextBtn.textContent = quizIndex === total - 1 ? t("btn_submit_exam") : t("btn_next_q");
      } else {
        nextBtn.classList.toggle("hidden", !currentAnswered);
        nextBtn.textContent = quizIndex === total - 1 ? t("btn_finish_round") : t("btn_next_q");
      }
    }

    renderExamPalette();
  };

  const toggleEliminateOption = (idx) => {
    const q = quizQueue[quizIndex];
    if (!q || (quizStyle === "practice" && currentAnswered)) return;
    if (!eliminatedOptions[q.id]) eliminatedOptions[q.id] = new Set();
    const set = eliminatedOptions[q.id];
    if (set.has(idx)) set.delete(idx);
    else set.add(idx);

    const row = $("qOptions")?.querySelector(`.option-row[data-opt-idx="${idx}"]`);
    const optBtn = row?.querySelector(".option-btn");
    const elimBtn = row?.querySelector(".elim-opt-btn");
    const isElim = set.has(idx);
    optBtn?.classList.toggle("opacity-45", isElim);
    optBtn?.classList.toggle("line-through", isElim);
    if (elimBtn) {
      elimBtn.className = isElim
        ? "elim-opt-btn w-8 rounded-xl border text-xs font-bold transition shrink-0 bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200"
        : "elim-opt-btn w-8 rounded-xl border text-xs font-bold transition shrink-0 bg-slate-50 dark:bg-slate-800/70 text-slate-400 hover:text-rose-600 border-slate-200 dark:border-slate-700 hover:border-rose-300";
    }
  };

  const selectOption = (choiceIdx) => {
    const q = quizQueue[quizIndex];
    if (!q) return;
    if (quizStyle === "exam") {
      examResponses[q.id] = { ...(examResponses[q.id] || {}), choiceIdx };
      renderQuizQuestion();
      return;
    }
    if (currentAnswered) return;
    flushCurrentQuestionTime();
    const qSec = Math.round((qTimeAccumSec[q.id] || 0) * 10) / 10;
    const isCorrect = choiceIdx === q.answer;
    examResponses[q.id] = { choiceIdx, graded: true, status: isCorrect ? "correct" : "wrong" };
    currentAnswered = true;
    roundAnsweredCount++;
    if (isCorrect) roundCorrect++;

    recordQuestionOutcome(q.id, q.subjectId, isCorrect ? "correct" : "wrong", { timeSec: qSec });
    const labels = ["A", "B", "C", "D"];
    const item = {
      q,
      userAnswerText: `${labels[choiceIdx] || "?"}: ${q.options?.[choiceIdx] || ""}`,
      status: isCorrect ? "correct" : "wrong",
      timeSec: qSec
    };
    roundAllItems.push(item);
    if (!isCorrect) roundWrongItems.push(item);

    saveState();
    if (typeof onAfterUpdate === "function") onAfterUpdate({ skipQuizRefresh: true });
    if ($("quizLiveAccuracy")) {
      $("quizLiveAccuracy").textContent = t("lbl_live_accuracy", {
        pct: Math.round((roundCorrect / roundAnsweredCount) * 100)
      });
    }

    $("qOptions")?.querySelectorAll(".option-btn").forEach((btn, idx) => {
      btn.disabled = true;
      btn.classList.remove("hover:bg-blue-50/70", "dark:hover:bg-slate-700", "hover:border-blue-300", "opacity-45", "line-through");
      if (idx === q.answer) {
        btn.className = "option-btn flex-1 text-left flex items-start gap-3 p-3.5 rounded-xl border transition text-sm bg-emerald-50 dark:bg-emerald-900/35 border-emerald-500 text-emerald-900 dark:text-emerald-100 font-medium";
      } else if (idx === choiceIdx && !isCorrect) {
        btn.className = "option-btn flex-1 text-left flex items-start gap-3 p-3.5 rounded-xl border transition text-sm bg-rose-50 dark:bg-rose-900/35 border-rose-500 text-rose-900 dark:text-rose-100";
      } else {
        btn.classList.add("opacity-55");
      }
    });

    $("qOptions")?.querySelectorAll(".elim-opt-btn").forEach((b) => { b.disabled = true; b.classList.add("opacity-30", "cursor-not-allowed"); });
    renderFeedbackBox(q, isCorrect ? "correct" : "wrong", qSec);
    if ($("nextQuestionBtn")) {
      $("nextQuestionBtn").classList.remove("hidden");
      $("nextQuestionBtn").textContent = quizIndex === quizQueue.length - 1 ? t("btn_finish_round") : t("btn_next_q");
    }
  };

  const submitNumericAnswer = () => {
    const q = quizQueue[quizIndex];
    if (!q || q.type !== "numeric") return;
    const raw = ($("qNumericInput")?.value || "").trim();

    if (quizStyle === "exam") {
      examResponses[q.id] = { ...(examResponses[q.id] || {}), numericRaw: raw };
      $("examSavedHint")?.classList.toggle("hidden", !raw);
      renderExamPalette();
      return;
    }
    if (currentAnswered) return;
    const userVal = parseNumericInput(raw);
    if (!Number.isFinite(userVal)) return showToast(t("toast_invalid_num"), true);

    flushCurrentQuestionTime();
    const qSec = Math.round((qTimeAccumSec[q.id] || 0) * 10) / 10;
    const target = Number(q.answerValue);
    const tol = typeof q.tolerance === "number" ? q.tolerance : Math.abs(target) * 0.02 + 1e-6;
    const isCorrect = Math.abs(userVal - target) <= tol;

    examResponses[q.id] = { numericRaw: raw, graded: true, status: isCorrect ? "correct" : "wrong" };
    currentAnswered = true;
    roundAnsweredCount++;
    if (isCorrect) roundCorrect++;

    recordQuestionOutcome(q.id, q.subjectId, isCorrect ? "correct" : "wrong", { timeSec: qSec });
    const item = {
      q,
      userAnswerText: `${raw}${q.unit ? " " + q.unit : ""}`,
      status: isCorrect ? "correct" : "wrong",
      timeSec: qSec
    };
    roundAllItems.push(item);
    if (!isCorrect) roundWrongItems.push(item);

    saveState();
    if (typeof onAfterUpdate === "function") onAfterUpdate({ skipQuizRefresh: true });
    if ($("quizLiveAccuracy")) {
      $("quizLiveAccuracy").textContent = t("lbl_live_accuracy", {
        pct: Math.round((roundCorrect / roundAnsweredCount) * 100)
      });
    }

    if ($("qNumericInput")) {
      $("qNumericInput").disabled = true;
      $("qNumericInput").className = isCorrect
        ? "flex-1 px-3.5 py-2.5 rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-900/35 text-emerald-900 dark:text-emerald-100 font-semibold text-sm"
        : "flex-1 px-3.5 py-2.5 rounded-xl border-2 border-rose-500 bg-rose-50 dark:bg-rose-900/35 text-rose-900 dark:text-rose-100 font-semibold text-sm";
    }
    if ($("submitNumericBtn")) $("submitNumericBtn").disabled = true;

    $("qOptions")?.querySelectorAll(".elim-opt-btn").forEach((b) => { b.disabled = true; b.classList.add("opacity-30", "cursor-not-allowed"); });
    renderFeedbackBox(q, isCorrect ? "correct" : "wrong", qSec);
    if ($("nextQuestionBtn")) {
      $("nextQuestionBtn").classList.remove("hidden");
      $("nextQuestionBtn").textContent = quizIndex === quizQueue.length - 1 ? t("btn_finish_round") : t("btn_next_q");
    }
  };

  const jumpToQuestion = (targetIdx) => {
    flushCurrentQuestionTime();
    quizIndex = targetIdx;
    renderQuizQuestion();
  };

  const renderSummaryReviewItems = () => {
    const listEl = $("summaryWrongReviewList");
    const titleEl = $("summaryReviewTitle");
    const toggleAllBtn = $("toggleExamAllReviewBtn");
    if (!listEl) return;

    const itemsToShow = examReviewShowAll ? roundAllItems : roundWrongItems;
    if (titleEl) {
      titleEl.textContent = examReviewShowAll ? t("review_all_title") : t("review_wrong_title");
    }
    if (toggleAllBtn) {
      if (quizStyle === "exam") {
        toggleAllBtn.classList.remove("hidden");
        toggleAllBtn.textContent = examReviewShowAll
          ? t("btn_show_wrong_only", { n: roundWrongItems.length })
          : t("btn_show_all_exam", { n: roundAllItems.length });
      } else {
        toggleAllBtn.classList.add("hidden");
      }
    }

    const labels = ["A", "B", "C", "D"];
    listEl.innerHTML = itemsToShow
      .map((item, idx) => {
        const q = item.q;
        const isNum = q.type === "numeric";
        const correctText = isNum
          ? `${q.answerValue}${q.unit ? " " + q.unit : ""}`
          : `${labels[q.answer] || "?"}: ${q.options?.[q.answer] || ""}`;
        const diagObj = buildDiagramMarkup(q.diagram);
        const diagHtml = diagObj
          ? `<div class="diagram-light-surface rounded-lg border border-slate-200 bg-white p-2 flex justify-center overflow-x-auto">${diagObj.html}</div>`
          : "";
        const statusPill = item.status === "correct"
          ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">✓ ${escapeHtml(t("feedback_correct"))}</span>`
          : item.status === "unanswered"
            ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200">${escapeHtml(t("lbl_unanswered"))}</span>`
            : `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300">✗</span>`;

        return `
          <div data-rev-idx="${idx}" class="review-item-card rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200">${escapeHtml(q.topic || "General")}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300">${escapeHtml(q.paper || "Practice")}</span>
                ${statusPill}
                ${item.timeSec != null ? `<span class="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">${Number(item.timeSec).toFixed(1)}s</span>` : ""}
              </div>
              <a href="${escapeHtml(buildReportUrl(q.id))}" target="_blank" rel="noopener noreferrer" class="text-[10px] text-slate-400 hover:text-blue-600 underline">${escapeHtml(t("btn_report_short"))}</a>
            </div>
            <p class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-pre-line leading-relaxed">${formatRichText(q.question || "")}</p>
            ${diagHtml}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div class="p-2.5 rounded-lg border ${item.status === "correct" ? "bg-emerald-50 dark:bg-emerald-900/30 border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100" : "bg-rose-50 dark:bg-rose-900/30 border-rose-200 dark:border-rose-700 text-rose-900 dark:text-rose-100"}">
                <span class="font-bold uppercase tracking-wide text-[10px] block mb-0.5">${escapeHtml(t("lbl_your_answer"))}</span>
                <span>${formatRichText(item.userAnswerText)}</span>
              </div>
              <div class="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100">
                <span class="font-bold uppercase tracking-wide text-[10px] block mb-0.5">${escapeHtml(t("lbl_correct_answer"))}</span>
                <span>${formatRichText(correctText)}</span>
              </div>
            </div>
            ${q.explanation ? `<div class="p-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed"><strong class="text-slate-900 dark:text-white">${escapeHtml(t("lbl_explanation"))}:</strong> ${formatRichText(q.explanation)}</div>` : ""}
            ${q.framework ? `<div class="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-100 whitespace-pre-line leading-relaxed"><strong>${escapeHtml(t("lbl_framework"))}:</strong> ${formatRichText(q.framework)}</div>` : ""}
            <div class="review-mistake-slot"></div>
          </div>`;
      })
      .join("");

    // Mount Mistake Tag & Note editors on wrong/unanswered review cards
    listEl.querySelectorAll(".review-item-card").forEach((card, idx) => {
      const item = itemsToShow[idx];
      if (!item || item.status === "correct") return;
      const slot = card.querySelector(".review-mistake-slot");
      if (slot) renderMistakeControls(item.q, slot);
    });
  };

  const finalizeRound = ({ autoTimeout = false } = {}) => {
    flushCurrentQuestionTime();
    stopTimer();
    const total = quizQueue.length;
    if (!total) return;

    const now = Date.now();
    let unansweredCount = 0;

    if (quizStyle === "exam") {
      roundCorrect = 0;
      roundWrongItems = [];
      roundAllItems = [];
      quizQueue.forEach((q) => {
        const resp = examResponses[q.id];
        const res = evaluateQuestionObj(q, resp);
        const qSec = Math.round((qTimeAccumSec[q.id] || 0) * 10) / 10;
        if (res.status === "correct") roundCorrect++;
        if (res.status === "unanswered") unansweredCount++;
        recordQuestionOutcome(q.id, q.subjectId, res.status, { timeSec: qSec > 0 ? qSec : null, timestamp: now });
        const item = {
          q,
          userAnswerText: res.userDisplay,
          status: res.status,
          timeSec: qSec > 0 ? qSec : null
        };
        roundAllItems.push(item);
        if (res.status !== "correct") roundWrongItems.push(item);
      });
    } else if (autoTimeout) {
      // Practice countdown hit zero: mark all ungraded remaining questions as unanswered!
      quizQueue.forEach((q) => {
        if (examResponses[q.id]?.graded) return;
        const res = evaluateQuestionObj(q, null);
        unansweredCount++;
        recordQuestionOutcome(q.id, q.subjectId, "unanswered", { timestamp: now });
        const item = { q, userAnswerText: res.userDisplay, status: "unanswered", timeSec: null };
        roundAllItems.push(item);
        roundWrongItems.push(item);
      });
    }

    const acc = Math.round((roundCorrect / total) * 100);
    const avgTimeSec = timerMode !== "off" ? Math.round((timerElapsedSec / total) * 10) / 10 : null;

    state.history.push({
      subjectId: state.activeSubjectId,
      topic: roundTopic,
      style: quizStyle,
      correct: roundCorrect,
      total,
      unanswered: unansweredCount,
      accuracy: acc,
      avgTimeSec,
      completedAt: now
    });
    saveState();
    trackEvent("quiz_completed", {
      subject: state.activeSubjectId,
      topic: roundTopic,
      style: quizStyle,
      total,
      correct: roundCorrect,
      accuracy: acc
    });

    quizActive = false;
    setQuizFocusMode(false);
    $("quizCard")?.classList.add("hidden");
    $("quizSummaryCard")?.classList.remove("hidden");
    $("examPaletteWrap")?.classList.add("hidden");

    if ($("summaryHeading")) {
      $("summaryHeading").textContent = quizStyle === "exam" ? t("exam_complete") : t("round_complete");
    }
    const timeSuffix = avgTimeSec !== null ? t("summary_avg_time", { sec: avgTimeSec.toFixed(1) }) : "";
    const unSuffix = unansweredCount > 0 ? t("summary_unanswered", { n: unansweredCount }) : "";
    if ($("summaryScoreText")) {
      $("summaryScoreText").textContent =
        t("summary_score", { correct: roundCorrect, total, acc }) + timeSuffix + unSuffix;
    }

    const reviewCard = $("summaryWrongReviewCard");
    examReviewShowAll = quizStyle === "exam" && roundWrongItems.length === 0;
    if (reviewCard) {
      if (roundWrongItems.length > 0 || quizStyle === "exam") {
        if ($("wrongReviewCountBadge")) {
          $("wrongReviewCountBadge").textContent = t("wrong_count_badge", { count: roundWrongItems.length });
        }
        renderSummaryReviewItems();
        $("summaryWrongReviewList")?.classList.add("hidden");
        if ($("toggleWrongReviewBtn")) $("toggleWrongReviewBtn").textContent = t("btn_show_review");
        reviewCard.classList.remove("hidden");
      } else {
        reviewCard.classList.add("hidden");
      }
    }

    if (typeof onUpdateBankDiscovery === "function") onUpdateBankDiscovery();
    if (typeof onAfterUpdate === "function") onAfterUpdate({ skipQuizRefresh: true });
  };

  const openQuitOrSubmitModal = () => {
    if (quizStyle === "exam") {
      flushCurrentQuestionTime();
      const unanswered = quizQueue.filter((q) => {
        const res = evaluateQuestionObj(q, examResponses[q.id]);
        return res.status === "unanswered";
      }).length;
      if ($("submitExamDesc")) {
        $("submitExamDesc").textContent = unanswered > 0
          ? t("submit_desc_missing", { unanswered, total: quizQueue.length })
          : t("submit_desc_all", { total: quizQueue.length });
      }
      $("submitExamModal")?.classList.remove("hidden");
    } else {
      $("quitQuizModal")?.classList.remove("hidden");
    }
  };

  const startQuiz = (forceShuffle = false, overrideMode = null, overrideTopic = null) => {
    if (overrideTopic && $("quizTopicSelect")) {
      const hasTopic = [...$("quizTopicSelect").options].some((o) => o.value === overrideTopic);
      $("quizTopicSelect").value = hasTopic ? overrideTopic : "ALL";
    }
    if (overrideMode && $("quizModeSelect")) {
      $("quizModeSelect").value = overrideMode;
    }

    roundTopic = $("quizTopicSelect")?.value || "ALL";
    const mode = overrideMode || $("quizModeSelect")?.value || "all";
    const pool = getFilteredQuizPool(mode);
    const shouldShuffle = forceShuffle || mode === "shuffle";
    const baseQueue = shouldShuffle ? shuffleArray(pool) : [...pool];
    const limitVal = $("quizCountSelect")?.value || "ALL";
    quizQueue = limitVal === "ALL" ? baseQueue : baseQueue.slice(0, parseInt(limitVal, 10));

    $("quizSetupCard")?.classList.add("hidden");
    $("quizSummaryCard")?.classList.add("hidden");
    $("calcWidget")?.classList.toggle("hidden", Boolean($("hasCalculatorCheckbox")?.checked));

    if (!quizQueue.length) {
      quizActive = false;
      setQuizFocusMode(false);
      $("quizCard")?.classList.add("hidden");
      $("quizEmptyCard")?.classList.remove("hidden");
      return;
    }

    $("quizEmptyCard")?.classList.add("hidden");
    $("quizCard")?.classList.remove("hidden");

    quizIndex = 0;
    roundCorrect = 0;
    roundAnsweredCount = 0;
    currentAnswered = false;
    roundWrongItems = [];
    roundAllItems = [];
    examResponses = {};
    eliminatedOptions = {};
    qTimeAccumSec = {};
    qEnterTimestamp = 0;
    quizActive = true;
    setQuizFocusMode(true);

    trackEvent("quiz_started", {
      subject: state.activeSubjectId,
      topic: roundTopic,
      mode,
      style: quizStyle,
      timer_mode: timerMode,
      question_count: quizQueue.length
    });
    startTimer();
    renderQuizQuestion();
  };

  const resetToSetup = () => {
    stopTimer();
    quizActive = false;
    setQuizFocusMode(false);
    $("quizCard")?.classList.add("hidden");
    $("quizSummaryCard")?.classList.add("hidden");
    $("quizEmptyCard")?.classList.add("hidden");
    $("examPaletteWrap")?.classList.add("hidden");
    $("calcWidget")?.classList.add("hidden");
    $("quizSetupCard")?.classList.remove("hidden");
    updateSetupCountHint();
  };

  // Bind UI events
  $("stylePracticeBtn")?.addEventListener("click", () => { quizStyle = "practice"; updateQuizStyleUI(); });
  $("styleExamBtn")?.addEventListener("click", () => { quizStyle = "exam"; updateQuizStyleUI(); });
  document.querySelectorAll(".timer-seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      timerMode = btn.getAttribute("data-timer-mode") || "off";
      updateTimerModeUI();
    });
  });

  $("quizTopicSelect")?.addEventListener("change", updateSetupCountHint);
  $("quizModeSelect")?.addEventListener("change", updateSetupCountHint);
  $("quizCountSelect")?.addEventListener("change", updateSetupCountHint);

  $("startQuizBtn")?.addEventListener("click", () => startQuiz(false));
  $("shuffleQuizBtn")?.addEventListener("click", () => startQuiz(true));
  $("backToSetupBtn")?.addEventListener("click", resetToSetup);
  $("summaryRetryWrongBtn")?.addEventListener("click", () => startQuiz(true, "wrong"));
  $("summaryNewRoundBtn")?.addEventListener("click", () => startQuiz(true, "all"));
  $("summaryBrowseBankBtn")?.addEventListener("click", () => { if (onSwitchToManage) onSwitchToManage(); });
  $("emptyResetBtn")?.addEventListener("click", resetToSetup);
  $("starQuestionBtn")?.addEventListener("click", toggleStarCurrentQuestion);
  $("quitQuizBtn")?.addEventListener("click", openQuitOrSubmitModal);

  $("submitNumericBtn")?.addEventListener("click", submitNumericAnswer);
  $("qNumericInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (quizStyle === "practice" && currentAnswered) {
        if (quizIndex < quizQueue.length - 1) jumpToQuestion(quizIndex + 1);
        else finalizeRound();
      } else {
        submitNumericAnswer();
      }
    }
  });

  $("prevQuestionBtn")?.addEventListener("click", () => {
    if (quizIndex > 0) jumpToQuestion(quizIndex - 1);
  });

  $("nextQuestionBtn")?.addEventListener("click", () => {
    if (quizStyle === "exam") {
      if (quizIndex < quizQueue.length - 1) jumpToQuestion(quizIndex + 1);
      else openQuitOrSubmitModal();
    } else if (quizIndex < quizQueue.length - 1) {
      jumpToQuestion(quizIndex + 1);
    } else {
      finalizeRound();
    }
  });

  // Wrong review toggle
  $("toggleWrongReviewBtn")?.addEventListener("click", () => {
    const list = $("summaryWrongReviewList");
    const isHidden = list.classList.contains("hidden");
    list.classList.toggle("hidden", !isHidden);
    $("toggleWrongReviewBtn").textContent = isHidden ? t("btn_hide_review") : t("btn_show_review");
  });
  $("skipWrongReviewBtn")?.addEventListener("click", () => $("summaryWrongReviewCard")?.classList.add("hidden"));
  $("toggleExamAllReviewBtn")?.addEventListener("click", () => {
    examReviewShowAll = !examReviewShowAll;
    renderSummaryReviewItems();
    $("summaryWrongReviewList")?.classList.remove("hidden");
    if ($("toggleWrongReviewBtn")) $("toggleWrongReviewBtn").textContent = t("btn_hide_review");
  });

  // Quit & Submit modals
  $("cancelQuitBtn")?.addEventListener("click", () => $("quitQuizModal")?.classList.add("hidden"));
  $("confirmQuitBtn")?.addEventListener("click", () => {
    $("quitQuizModal")?.classList.add("hidden");
    resetToSetup();
    showToast(t("toast_exit_unsaved"));
  });
  $("quitQuizModal")?.addEventListener("click", (e) => {
    if (e.target === $("quitQuizModal")) $("quitQuizModal").classList.add("hidden");
  });

  $("cancelSubmitExamBtn")?.addEventListener("click", () => $("submitExamModal")?.classList.add("hidden"));
  $("confirmSubmitExamBtn")?.addEventListener("click", () => {
    $("submitExamModal")?.classList.add("hidden");
    finalizeRound();
  });
  $("submitExamModal")?.addEventListener("click", (e) => {
    if (e.target === $("submitExamModal")) $("submitExamModal").classList.add("hidden");
  });

  // Subject-aware Reference Sheet modal
  $("toggleFormulaBtn")?.addEventListener("click", openReferenceSheetModal);
  $("closeFormulaModalBtn")?.addEventListener("click", () => $("formulaModal")?.classList.add("hidden"));
  $("formulaModal")?.addEventListener("click", (e) => {
    if (e.target === $("formulaModal")) $("formulaModal").classList.add("hidden");
  });

  // Keyboard shortcuts during quiz (A-D, 1-4, Enter, S, F, C)
  const handleQuizKey = (key) => {
    if (!quizActive) return false;
    const upper = key.toUpperCase();
    if (upper === "F") {
      const sheet = getReferenceSheetForSubject(getActiveSubject());
      if (sheet) {
        const modal = $("formulaModal");
        if (modal?.classList.contains("hidden")) openReferenceSheetModal();
        else modal?.classList.add("hidden");
        return true;
      }
    }
    if (upper === "C") {
      $("calcWidget")?.classList.toggle("hidden");
      return true;
    }
    if (upper === "S") {
      toggleStarCurrentQuestion();
      return true;
    }
    if (["A", "B", "C", "D"].includes(upper)) {
      const idx = "ABCD".indexOf(upper);
      const q = quizQueue[quizIndex];
      if (q && q.type !== "numeric") {
        selectOption(idx);
        return true;
      }
    }
    if (["1", "2", "3", "4"].includes(key)) {
      const idx = parseInt(key, 10) - 1;
      const q = quizQueue[quizIndex];
      if (q && q.type !== "numeric") {
        selectOption(idx);
        return true;
      }
    }
    if (key === "Enter") {
      if (quizStyle === "practice" && currentAnswered) {
        if (quizIndex < quizQueue.length - 1) jumpToQuestion(quizIndex + 1);
        else finalizeRound();
        return true;
      }
      if (quizStyle === "exam" && quizIndex < quizQueue.length - 1) {
        jumpToQuestion(quizIndex + 1);
        return true;
      }
    }
    return false;
  };

  updateQuizStyleUI();
  updateTimerModeUI();

  return {
    isQuizActive,
    startQuiz,
    resetToSetup,
    updateSetupCountHint,
    updateRefSheetButtonForActiveSubject,
    handleQuizKey
  };
}
