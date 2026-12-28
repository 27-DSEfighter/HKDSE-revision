import { MISTAKE_TAGS } from "./config.js";
import { t } from "./i18n.js";
import {
  getActiveSubject,
  getSubjectQuestions,
  getSubjectStats,
  resetActiveSubjectProgress,
  state
} from "./state.js";
import { $, escapeHtml, showToast } from "./utils.js";

export function renderQuickStats() {
  const s = getSubjectStats();
  if ($("statTotalQ")) $("statTotalQ").textContent = String(s.totalQuestions);
  if ($("statMastered")) $("statMastered").textContent = String(s.masteredCount);
  if ($("statAccuracy")) $("statAccuracy").textContent = `${s.accuracy}%`;
  if ($("statStreak")) $("statStreak").textContent = String(s.streak);

  const dueEl = $("statDueHint");
  if (dueEl) {
    if (s.dueCount > 0) {
      dueEl.textContent = t("stat_due_srs", { count: s.dueCount });
      dueEl.classList.remove("hidden");
    } else {
      dueEl.classList.add("hidden");
    }
  }
}

export function renderProgressTab({ onDeleteTopic, onStartDue } = {}) {
  const subj = getActiveSubject();
  if (!subj) return;
  const qs = getSubjectQuestions();
  const sStats = getSubjectStats();

  // Spaced Repetition & Mistake Tag Summary
  if ($("srsDueCount")) $("srsDueCount").textContent = String(sStats.dueCount);
  if ($("srsLearningCount")) $("srsLearningCount").textContent = String(sStats.learningCount);
  if ($("srsTaggedCount")) $("srsTaggedCount").textContent = String(sStats.taggedMistakes);

  const startDueBtn = $("startDueReviewBtn");
  if (startDueBtn) {
    startDueBtn.disabled = sStats.dueCount === 0;
    startDueBtn.classList.toggle("opacity-50", sStats.dueCount === 0);
    startDueBtn.classList.toggle("cursor-not-allowed", sStats.dueCount === 0);
  }

  const tagCounts = Object.fromEntries(MISTAKE_TAGS.map((tag) => [tag, 0]));
  qs.forEach((q) => {
    const tag = state.mastery[q.id]?.mistakeTag;
    if (tag && tagCounts[tag] !== undefined) tagCounts[tag] += 1;
  });
  const tagBreakdownEl = $("mistakeTagBreakdown");
  if (tagBreakdownEl) {
    const tagColors = {
      careless: "bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-700",
      concept: "bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-200 border-rose-200 dark:border-rose-700",
      formula: "bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-200 border-indigo-200 dark:border-indigo-700",
      time: "bg-sky-50 dark:bg-sky-900/30 text-sky-700 dark:text-sky-200 border-sky-200 dark:border-sky-700"
    };
    tagBreakdownEl.innerHTML = MISTAKE_TAGS.map(
      (tag) => `
      <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${tagColors[tag]}">
        <span>${escapeHtml(t("tag_" + tag))}</span>
        <strong class="tabular-nums">${tagCounts[tag]}</strong>
      </span>`
    ).join("");
  }

  // Round Accuracy Trend Line Chart
  const accContainer = $("accuracyChartContainer");
  const rounds = (state.history || []).filter((h) => h.subjectId === state.activeSubjectId).slice(-12);
  if (accContainer) {
    if (!rounds.length) {
      accContainer.innerHTML = `<p class="text-xs text-slate-400">${escapeHtml(t("no_chart_data"))}</p>`;
    } else {
      const w = 380, h = 150, pad = 24;
      const stepX = rounds.length > 1 ? (w - pad * 2) / (rounds.length - 1) : 0;
      const pts = rounds.map((r, i) => ({
        x: rounds.length > 1 ? pad + i * stepX : w / 2,
        y: h - pad - ((r.accuracy || 0) / 100) * (h - pad * 2),
        acc: r.accuracy || 0,
        exam: r.style === "exam"
      }));
      const poly = pts.map((p) => `${p.x},${p.y}`).join(" ");
      accContainer.innerHTML = `
        <svg viewBox="0 0 ${w} ${h}" class="w-full h-full">
          <line x1="${pad}" y1="${pad}" x2="${w - pad}" y2="${pad}" stroke="#94A3B8" stroke-opacity="0.35" stroke-dasharray="3 3" />
          <line x1="${pad}" y1="${h / 2}" x2="${w - pad}" y2="${h / 2}" stroke="#94A3B8" stroke-opacity="0.35" stroke-dasharray="3 3" />
          <line x1="${pad}" y1="${h - pad}" x2="${w - pad}" y2="${h - pad}" stroke="#94A3B8" stroke-opacity="0.6" />
          <text x="${pad - 4}" y="${pad + 3}" text-anchor="end" font-size="9" fill="#94A3B8">100%</text>
          <text x="${pad - 4}" y="${h / 2 + 3}" text-anchor="end" font-size="9" fill="#94A3B8">50%</text>
          <text x="${pad - 4}" y="${h - pad + 3}" text-anchor="end" font-size="9" fill="#94A3B8">0%</text>
          ${pts.length > 1 ? `<polyline fill="none" stroke="#2563EB" stroke-width="2.5" points="${poly}" />` : ""}
          ${pts.map((p, i) => `
            <circle cx="${p.x}" cy="${p.y}" r="4" fill="${p.exam ? "#7C3AED" : "#2563EB"}" />
            <text x="${p.x}" y="${p.y - 8}" text-anchor="middle" font-size="9" font-weight="600" fill="${p.exam ? "#8B5CF6" : "#3B82F6"}">${p.acc}%</text>
            <text x="${p.x}" y="${h - 8}" text-anchor="middle" font-size="8" fill="#94A3B8">R${i + 1}</text>
          `).join("")}
        </svg>
      `;
    }
  }

  // Topic Mastery Bars & Breakdown with per-topic pacing
  const barContainer = $("topicBarChartContainer");
  const breakdownEl = $("topicBreakdownList");
  const topics = subj.topics || [];
  const topicStats = topics.map((topic) => {
    const tQs = qs.filter((q) => q.topic === topic);
    const mastered = tQs.filter((q) => state.mastery[q.id]?.mastered).length;
    const pct = tQs.length ? Math.round((mastered / tQs.length) * 100) : 0;
    const timed = tQs.map((q) => state.mastery[q.id]?.avgTimeSec).filter((v) => typeof v === "number");
    const avgSec = timed.length ? timed.reduce((a, b) => a + b, 0) / timed.length : null;
    return { topic, total: tQs.length, mastered, pct, avgSec };
  });

  if (barContainer) {
    if (!topicStats.length) {
      barContainer.innerHTML = `<p class="text-xs text-slate-400">${escapeHtml(t("no_topics"))}</p>`;
    } else {
      barContainer.innerHTML = topicStats
        .map(
          (s) => `
          <div class="flex flex-col items-center gap-1 min-w-[56px] h-full justify-end">
            <span class="text-[10px] font-bold text-slate-600 dark:text-slate-300">${s.pct}%</span>
            <div class="w-8 bg-slate-200/80 dark:bg-slate-700 rounded-t-lg h-28 flex items-end overflow-hidden">
              <div class="w-full bg-blue-600 dark:bg-blue-500 rounded-t-lg transition-all" style="height: ${s.pct}%"></div>
            </div>
            <span class="text-[9px] text-slate-500 dark:text-slate-400 text-center truncate w-16" title="${escapeHtml(s.topic)}">${escapeHtml(s.topic)}</span>
          </div>`
        )
        .join("");
    }
  }

  if (breakdownEl) {
    breakdownEl.innerHTML = topicStats
      .map(
        (s) => `
        <div class="space-y-1">
          <div class="flex items-center justify-between text-xs gap-2">
            <span class="font-semibold text-slate-700 dark:text-slate-200">${escapeHtml(s.topic)}</span>
            <div class="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              ${s.avgSec !== null ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 tabular-nums">${escapeHtml(t("avg_q_suffix", { sec: s.avgSec.toFixed(1) }))}</span>` : ""}
              <span class="text-slate-500 dark:text-slate-400 tabular-nums">${s.mastered} / ${s.total} (${s.pct}%)</span>
              <button type="button" data-del-topic="${escapeHtml(s.topic)}" class="del-topic-btn px-2 py-0.5 rounded-md text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 border border-transparent hover:border-rose-200 dark:hover:border-rose-800 transition">${escapeHtml(t("btn_delete"))}</button>
            </div>
          </div>
          <div class="w-full h-2 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
            <div class="h-full bg-emerald-500 rounded-full transition-all" style="width: ${s.pct}%"></div>
          </div>
        </div>`
      )
      .join("");

    breakdownEl.querySelectorAll(".del-topic-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof onDeleteTopic === "function") onDeleteTopic(btn.getAttribute("data-del-topic"));
      });
    });
  }

  // Recent Rounds
  const historyEl = $("roundHistoryList");
  if (historyEl) {
    const recent = [...rounds].reverse();
    if (!recent.length) {
      historyEl.innerHTML = `<p class="text-xs text-slate-400 py-3 text-center">${escapeHtml(t("no_rounds"))}</p>`;
    } else {
      historyEl.innerHTML = recent
        .map((r) => {
          const dt = new Date(r.completedAt || Date.now()).toLocaleString();
          const tNote = r.avgTimeSec != null ? ` • ${Number(r.avgTimeSec).toFixed(1)}s/Q` : "";
          const unNote = r.unanswered ? ` • ${r.unanswered} ${t("lbl_unanswered")}` : "";
          const styleBadge = r.style === "exam"
            ? `<span class="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300">EXAM</span>`
            : "";
          return `
            <div class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-700 text-xs">
              <div>
                <span class="font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(r.topic === "ALL" ? t("all_topics") : r.topic)}</span>
                ${styleBadge}
                <span class="text-slate-400 ml-2">${escapeHtml(dt)}</span>
              </div>
              <div class="font-bold tabular-nums ${r.accuracy >= 70 ? "text-emerald-600 dark:text-emerald-400" : "text-blue-600 dark:text-blue-400"}">
                ${r.correct}/${r.total} (${r.accuracy}%)${escapeHtml(tNote)}${escapeHtml(unNote)}
              </div>
            </div>`;
        })
        .join("");
    }
  }
}

export function bindStatsActions({ onAfterReset, onStartDue } = {}) {
  $("resetProgressBtn")?.addEventListener("click", () => {
    if (!confirm(t("confirm_reset_subj"))) return;
    resetActiveSubjectProgress();
    showToast(t("toast_reset_done"));
    if (typeof onAfterReset === "function") onAfterReset();
  });

  $("startDueReviewBtn")?.addEventListener("click", () => {
    if (typeof onStartDue === "function") onStartDue();
  });
}
