import { initBankManager, loadBankCatalog, renderBankCatalog, renderQuestionBank, updateBankDiscoveryUI } from "./bank-manager.js";
import { initCalculator } from "./calculator.js";
import { initCanvases } from "./canvas.js";
import { STORAGE_KEYS } from "./config.js";
import { initFirebaseSync, setSyncStatus, updateAuthButtonUI, updateImportNotice } from "./firebase-sync.js";
import { applyStaticI18n, getLang, setLang, t } from "./i18n.js";
import { createQuizController } from "./quiz.js";
import { bindStatsActions, renderProgressTab, renderQuickStats } from "./stats.js";
import { getActiveSubject, hasLocalStateSaved, loadFromLocalStorage, saveState, state } from "./state.js";
import { $, escapeHtml, showToast } from "./utils.js";

function initDarkMode() {
  const applyDark = (isDark) => {
    document.documentElement.classList.toggle("dark", isDark);
    const label = $("darkModeLabel");
    if (label) label.textContent = isDark ? t("light_label") : t("dark_label");
  };
  let savedDark = false;
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.darkMode);
    savedDark = stored !== null ? stored === "1" : window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  } catch {}
  applyDark(savedDark);

  $("darkModeToggleBtn")?.addEventListener("click", () => {
    const next = !document.documentElement.classList.contains("dark");
    try { localStorage.setItem(STORAGE_KEYS.darkMode, next ? "1" : "0"); } catch {}
    applyDark(next);
  });
}

function renderSubjects() {
  const sel = $("subjectSelect");
  if (!sel) return;
  sel.innerHTML = state.subjects
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
    .join("");
  if (!state.subjects.some((s) => s.id === state.activeSubjectId)) {
    state.activeSubjectId = state.subjects[0].id;
  }
  sel.value = state.activeSubjectId;
}

function renderTopicSelects() {
  const subj = getActiveSubject();
  if (!subj) return;
  const topics = subj.topics || [];
  if ($("quizTopicSelect")) {
    const prev = $("quizTopicSelect").value;
    $("quizTopicSelect").innerHTML =
      `<option value="ALL">${escapeHtml(t("all_topics"))}</option>` +
      topics.map((tp) => `<option value="${escapeHtml(tp)}">${escapeHtml(tp)}</option>`).join("");
    if ([...$("quizTopicSelect").options].some((o) => o.value === prev)) {
      $("quizTopicSelect").value = prev;
    }
  }
  if ($("qFormTopic")) {
    const prev = $("qFormTopic").value;
    $("qFormTopic").innerHTML = topics
      .map((tp) => `<option value="${escapeHtml(tp)}">${escapeHtml(tp)}</option>`)
      .join("");
    if ([...$("qFormTopic").options].some((o) => o.value === prev)) {
      $("qFormTopic").value = prev;
    }
  }
}

function openSimpleModal(title, placeholder, onConfirm) {
  if ($("simpleModalTitle")) $("simpleModalTitle").textContent = title;
  const input = $("simpleModalInput");
  if (input) {
    input.placeholder = placeholder;
    input.value = "";
  }
  const modal = $("simpleModal");
  modal?.classList.remove("hidden");
  setTimeout(() => input?.focus(), 40);

  const cleanup = () => {
    modal?.classList.add("hidden");
    $("simpleModalConfirm")?.removeEventListener("click", confirmFn);
    $("simpleModalCancel")?.removeEventListener("click", cleanup);
    input?.removeEventListener("keydown", keyFn);
  };
  const confirmFn = () => {
    const val = input?.value.trim() || "";
    cleanup();
    if (val) onConfirm(val);
  };
  const keyFn = (e) => {
    if (e.key === "Enter") confirmFn();
  };
  $("simpleModalConfirm")?.addEventListener("click", confirmFn);
  $("simpleModalCancel")?.addEventListener("click", cleanup);
  input?.addEventListener("keydown", keyFn);
}

function deleteTopic(topicName, afterChange) {
  const subj = getActiveSubject();
  if (!subj || !topicName) return;
  if (subj.topics.length <= 1) return showToast(t("toast_keep_one_topic"), true);
  const count = state.questions.filter((q) => q.subjectId === state.activeSubjectId && q.topic === topicName).length;
  if (!confirm(t("confirm_delete_topic", { name: topicName, count }))) return;

  subj.topics = subj.topics.filter((tp) => tp !== topicName);
  state.questions
    .filter((q) => q.subjectId === state.activeSubjectId && q.topic === topicName)
    .forEach((q) => delete state.mastery[q.id]);
  state.questions = state.questions.filter((q) => !(q.subjectId === state.activeSubjectId && q.topic === topicName));
  saveState();
  afterChange();
  showToast(t("toast_topic_deleted", { name: topicName }));
}

function switchTab(tab, onAfterSwitch) {
  ["quiz", "manage", "stats"].forEach((name) => {
    const panel = $(`panel-${name}`);
    const btn = document.querySelector(`.tab-btn[data-tab="${name}"]`);
    if (name === tab) {
      panel?.classList.remove("hidden");
      if (btn) btn.className = "tab-btn px-4 py-2 rounded-t-xl text-xs sm:text-sm font-semibold border-b-2 border-blue-600 text-blue-700 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-900/20 flex items-center gap-1.5";
    } else {
      panel?.classList.add("hidden");
      if (btn) btn.className = "tab-btn px-4 py-2 rounded-t-xl text-xs sm:text-sm font-semibold border-b-2 border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 flex items-center gap-1.5";
    }
  });
  if (tab === "manage") {
    try { localStorage.setItem(STORAGE_KEYS.bankTabSeen, "1"); } catch {}
    $("manageTabBadge")?.classList.add("hidden");
  }
  if (typeof onAfterSwitch === "function") onAfterSwitch(tab);
}

// Unified Escape handler for EVERY modal in the app
function closeTopmostModal() {
  const modalIds = [
    "diagramZoomModal",
    "questionPreviewModal",
    "formulaModal",
    "simpleModal",
    "quitQuizModal",
    "submitExamModal"
  ];
  for (const id of modalIds) {
    const el = $(id);
    if (el && !el.classList.contains("hidden")) {
      el.classList.add("hidden");
      return true;
    }
  }
  return false;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    return; // SW requires HTTPS or localhost
  }
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        if (reg.active) {
          console.info("HKDSE Revision Studio SW active");
        }
      })
      .catch((err) => console.warn("SW registration skipped:", err));
  });
}

function bootstrap() {
  applyStaticI18n();
  initDarkMode();

  const { diagramCtrl, draftCtrl } = initCanvases();
  const calc = initCalculator();

  let quizCtrl;
  const renderAll = ({ skipQuizRefresh = false } = {}) => {
    renderSubjects();
    renderTopicSelects();
    renderQuickStats();
    renderQuestionBank({ onAfterChange: renderAll });
    renderProgressTab({
      onDeleteTopic: (tp) => deleteTopic(tp, renderAll),
      onStartDue: () => {
        switchTab("quiz");
        quizCtrl?.startQuiz(true, "due", "ALL");
      }
    });
    updateBankDiscoveryUI({
      onQuickStartBank: {
        onAfterChange: renderAll,
        onStart: (topic) => {
          switchTab("quiz");
          quizCtrl?.startQuiz(true, "all", topic);
        }
      }
    });
    quizCtrl?.updateSetupCountHint();
    quizCtrl?.updateRefSheetButtonForActiveSubject();
    if (!skipQuizRefresh && !quizCtrl?.isQuizActive()) {
      quizCtrl?.resetToSetup();
    }
  };

  quizCtrl = createQuizController({
    diagramCtrl,
    draftCtrl,
    onAfterUpdate: renderAll,
    onSwitchToManage: () => switchTab("manage", () => renderAll({ skipQuizRefresh: true })),
    onUpdateBankDiscovery: () => updateBankDiscoveryUI()
  });

  initBankManager({ onAfterChange: renderAll });
  bindStatsActions({
    onAfterReset: renderAll,
    onStartDue: () => {
      switchTab("quiz");
      quizCtrl.startQuiz(true, "due", "ALL");
    }
  });

  // Tab switching
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (quizCtrl?.isQuizActive()) return;
      switchTab(btn.getAttribute("data-tab"), (tab) => {
        if (tab === "stats") renderProgressTab({
          onDeleteTopic: (tp) => deleteTopic(tp, renderAll),
          onStartDue: () => { switchTab("quiz"); quizCtrl.startQuiz(true, "due", "ALL"); }
        });
        if (tab === "manage") {
          renderBankCatalog({ onAfterChange: renderAll });
          renderQuestionBank({ onAfterChange: renderAll });
        }
      });
    });
  });

  $("bankQuickPill")?.addEventListener("click", () => switchTab("manage", () => renderBankCatalog({ onAfterChange: renderAll })));
  $("summarySignInNudge")?.addEventListener("click", () => $("googleAuthBtn")?.click());

  // Language toggle (100% live refresh)
  $("langToggleBtn")?.addEventListener("click", () => {
    setLang(getLang() === "zh" ? "en" : "zh");
    applyStaticI18n();
    const isDark = document.documentElement.classList.contains("dark");
    if ($("darkModeLabel")) $("darkModeLabel").textContent = isDark ? t("light_label") : t("dark_label");
    updateAuthButtonUI();
    updateImportNotice();
    setSyncStatus();
    calc.updatePinUI();
    renderAll({ skipQuizRefresh: true });
    renderBankCatalog({ onAfterChange: renderAll });
  });

  // Subject CRUD
  $("subjectSelect")?.addEventListener("change", (e) => {
    if (quizCtrl?.isQuizActive()) {
      e.target.value = state.activeSubjectId;
      return;
    }
    state.activeSubjectId = e.target.value;
    saveState();
    quizCtrl.resetToSetup();
    renderAll();
  });

  $("addSubjectBtn")?.addEventListener("click", () => {
    if (quizCtrl?.isQuizActive()) return;
    openSimpleModal(t("modal_add_subject"), t("modal_add_subject_ph"), (name) => {
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + Date.now().toString().slice(-3);
      state.subjects.push({ id, name, topics: ["General"] });
      state.activeSubjectId = id;
      saveState();
      quizCtrl.resetToSetup();
      renderAll();
      showToast(t("toast_subj_added", { name }));
    });
  });

  $("deleteSubjectBtn")?.addEventListener("click", () => {
    if (quizCtrl?.isQuizActive()) return;
    if (state.subjects.length <= 1) return showToast(t("toast_keep_one_subj"), true);
    const subj = getActiveSubject();
    if (!subj) return;
    const count = state.questions.filter((q) => q.subjectId === subj.id).length;
    if (!confirm(t("confirm_delete_subj", { name: subj.name, count }))) return;
    state.questions.filter((q) => q.subjectId === subj.id).forEach((q) => delete state.mastery[q.id]);
    state.questions = state.questions.filter((q) => q.subjectId !== subj.id);
    state.history = state.history.filter((h) => h.subjectId !== subj.id);
    if (state.subjectStats) delete state.subjectStats[subj.id];
    state.subjects = state.subjects.filter((s) => s.id !== subj.id);
    state.activeSubjectId = state.subjects[0].id;
    saveState();
    quizCtrl.resetToSetup();
    renderAll();
    showToast(t("toast_subj_deleted", { name: subj.name }));
  });

  $("addTopicBtn")?.addEventListener("click", () => {
    openSimpleModal(t("modal_add_topic"), t("modal_add_topic_ph"), (name) => {
      const subj = getActiveSubject();
      if (subj && !subj.topics.includes(name)) subj.topics.push(name);
      saveState();
      renderAll({ skipQuizRefresh: true });
      if ($("qFormTopic")) $("qFormTopic").value = name;
      showToast(t("toast_topic_added", { name }));
    });
  });

  $("deleteTopicBtn")?.addEventListener("click", () => {
    deleteTopic($("qFormTopic")?.value, renderAll);
  });

  // Global keyboard shortcuts (Escape closes ANY modal; Calculator typing when open; Quiz keys)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (closeTopmostModal()) return;
      if (!$("calcWidget")?.classList.contains("hidden")) {
        $("calcWidget").classList.add("hidden");
        return;
      }
    }

    const activeEl = document.activeElement;
    const isTyping = activeEl && ["INPUT", "TEXTAREA", "SELECT"].includes(activeEl.tagName);
    if (isTyping) return;

    const calcOpen = !$("calcWidget")?.classList.contains("hidden");
    const calcInputMap = {
      Enter: "=",
      "=": "=",
      Backspace: "BS",
      Delete: "C",
      Escape: "C",
      "+": "+",
      "-": "-",
      "*": "*",
      "/": "/",
      "(": "(",
      ")": ")",
      ".": ".",
      "^": "^"
    };

    if (calcOpen && (/^[0-9]$/.test(e.key) || calcInputMap[e.key])) {
      e.preventDefault();
      calc.handleCalcInput(/^[0-9]$/.test(e.key) ? e.key : calcInputMap[e.key]);
      return;
    }

    if (quizCtrl.isQuizActive()) {
      const handled = quizCtrl.handleQuizKey(e.key);
      if (handled) e.preventDefault();
    }
  });

  // Resize canvases on window resize
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!$("quizCard")?.classList.contains("hidden")) {
        diagramCtrl.resize(false);
        draftCtrl.resize(false);
      }
    }, 150);
  });

  // Initial load
  loadFromLocalStorage();
  renderAll();
  setSyncStatus(hasLocalStateSaved() ? "local-saved" : "local");
  loadBankCatalog({ onAfterChange: renderAll });
  initFirebaseSync({ onStateMerged: () => renderAll({ skipQuizRefresh: true }) });
  registerServiceWorker();
}

document.addEventListener("DOMContentLoaded", bootstrap);
