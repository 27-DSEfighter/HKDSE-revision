import { DEFAULT_STATE, SRS_INTERVALS_DAYS, STORAGE_KEYS } from "./config.js";
import { mergeHistoryArrays, mergeMasteryMaps, normalizeMasteryEntry } from "./utils.js";

export let state = structuredClone(DEFAULT_STATE);

let cloudSaveHook = null;
let syncStatusHook = null;

export function registerCloudHooks({ onSave, onStatus }) {
  cloudSaveHook = onSave;
  syncStatusHook = onStatus;
}

export function getActiveSubject() {
  return state.subjects.find((s) => s.id === state.activeSubjectId) || state.subjects[0];
}

export function getSubjectQuestions(subjectId = state.activeSubjectId) {
  return state.questions.filter((q) => q.subjectId === subjectId);
}

export function getSubjectStats(subjectId = state.activeSubjectId) {
  const qs = getSubjectQuestions(subjectId);
  let totalCorrect = 0;
  let totalWrong = 0;
  let masteredCount = 0;
  let learningCount = 0;
  let dueCount = 0;
  let taggedMistakes = 0;
  const now = Date.now();

  qs.forEach((q) => {
    const m = state.mastery[q.id];
    if (!m) return;
    totalCorrect += Number(m.correct) || 0;
    totalWrong += Number(m.wrong) || 0;
    if (m.mastered) masteredCount++;
    else if (m.attempted && (Number(m.streak) || 0) === 1) learningCount++;
    if (m.attempted && (Number(m.nextReviewAt) || 0) > 0 && m.nextReviewAt <= now) {
      dueCount++;
    }
    if (m.mistakeTag) taggedMistakes++;
  });

  const totalAttempts = totalCorrect + totalWrong;
  const accuracy = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0;
  const saved = state.subjectStats?.[subjectId] || { streak: 0, bestStreak: 0 };

  return {
    totalQuestions: qs.length,
    masteredCount,
    learningCount,
    dueCount,
    taggedMistakes,
    totalAttempts,
    totalCorrect,
    accuracy,
    streak: Number(saved.streak) || 0,
    bestStreak: Number(saved.bestStreak) || 0
  };
}

export function ensureSubjectStats(subjectId = state.activeSubjectId) {
  if (!state.subjectStats || typeof state.subjectStats !== "object") {
    state.subjectStats = {};
  }
  if (!state.subjectStats[subjectId]) {
    state.subjectStats[subjectId] = { streak: 0, bestStreak: 0 };
  }
  return state.subjectStats[subjectId];
}

export function ensureTopicExists(topicName) {
  const subj = getActiveSubject();
  const clean = (topicName || "General").trim() || "General";
  if (subj && !subj.topics.includes(clean)) {
    subj.topics.push(clean);
  }
  return clean;
}

export function isQuestionDue(qId, now = Date.now()) {
  const m = state.mastery[qId];
  if (!m || !m.attempted) return false;
  return (Number(m.nextReviewAt) || 0) > 0 && m.nextReviewAt <= now;
}

/**
 * Record an answered or unanswered result with SRS scheduling (2 consecutive
 * correct answers to master, then 1 -> 3 -> 7 -> 14 -> 30 days) and per-question timing.
 */
export function recordQuestionOutcome(qId, subjectId, outcome, { timeSec = null, timestamp = Date.now() } = {}) {
  const m = normalizeMasteryEntry(state.mastery[qId]);
  m.attempted = true;
  m.lastAnsweredAt = timestamp;
  const sStats = ensureSubjectStats(subjectId);

  if (outcome === "correct") {
    m.correct += 1;
    m.streak = (m.streak || 0) + 1;
    const stepIdx = Math.min(m.streak, SRS_INTERVALS_DAYS.length - 1);
    m.intervalDays = SRS_INTERVALS_DAYS[stepIdx];
    m.nextReviewAt = timestamp + m.intervalDays * 86400 * 1000;
    m.mastered = m.streak >= 2;
    sStats.streak = (sStats.streak || 0) + 1;
    sStats.bestStreak = Math.max(sStats.bestStreak || 0, sStats.streak);
  } else {
    // wrong OR unanswered
    m.wrong += 1;
    m.streak = 0;
    m.intervalDays = 0;
    m.nextReviewAt = timestamp;
    m.mastered = false;
    sStats.streak = 0;
  }

  if (typeof timeSec === "number" && Number.isFinite(timeSec) && timeSec >= 0) {
    const prevTotal = (m.avgTimeSec || 0) * (m.timeCount || 0);
    m.timeCount = (m.timeCount || 0) + 1;
    m.avgTimeSec = Math.round(((prevTotal + timeSec) / m.timeCount) * 10) / 10;
  }

  state.mastery[qId] = m;
}

export function updateQuestionMeta(qId, patch = {}) {
  const m = normalizeMasteryEntry(state.mastery[qId]);
  if (typeof patch.starred === "boolean") m.starred = patch.starred;
  if (typeof patch.mistakeTag === "string") m.mistakeTag = patch.mistakeTag;
  if (typeof patch.note === "string") m.note = patch.note;
  m.metaUpdatedAt = Date.now();
  state.mastery[qId] = m;
  saveState();
  return m;
}

export function applyStatePayload(data, { mergeMastery = true } = {}) {
  if (!data || typeof data !== "object") return false;
  if (Array.isArray(data.subjects) && data.subjects.length) {
    state.subjects = data.subjects;
  }
  if (Array.isArray(data.questions)) {
    state.questions = data.questions;
  }
  if (data.mastery && typeof data.mastery === "object") {
    state.mastery = mergeMastery
      ? mergeMasteryMaps(state.mastery, data.mastery)
      : Object.fromEntries(
          Object.entries(data.mastery).map(([k, v]) => [k, normalizeMasteryEntry(v)])
        );
  }
  if (data.stats && typeof data.stats === "object") {
    state.stats = data.stats;
  }
  if (data.subjectStats && typeof data.subjectStats === "object") {
    state.subjectStats = mergeMastery
      ? { ...state.subjectStats, ...data.subjectStats }
      : { ...data.subjectStats };
  }
  if (Array.isArray(data.history)) {
    state.history = mergeMastery
      ? mergeHistoryArrays(state.history, data.history)
      : data.history;
  }
  if (data.activeSubjectId && state.subjects.some((s) => s.id === data.activeSubjectId)) {
    state.activeSubjectId = data.activeSubjectId;
  }
  return true;
}

export function buildSerializableState() {
  return {
    subjects: state.subjects,
    questions: state.questions,
    mastery: state.mastery,
    stats: state.stats,
    subjectStats: state.subjectStats,
    history: state.history,
    activeSubjectId: state.activeSubjectId,
    updatedAt: Date.now()
  };
}

export function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.state);
    if (!raw) return false;
    return applyStatePayload(JSON.parse(raw), { mergeMastery: false });
  } catch {
    return false;
  }
}

export function saveState({ syncCloud = true } = {}) {
  const payload = buildSerializableState();
  try {
    localStorage.setItem(STORAGE_KEYS.state, JSON.stringify(payload));
  } catch {}
  if (syncCloud && typeof cloudSaveHook === "function") {
    const triggered = cloudSaveHook(payload);
    if (!triggered && typeof syncStatusHook === "function") {
      syncStatusHook("local-saved");
    }
  } else if (typeof syncStatusHook === "function") {
    syncStatusHook("local-saved");
  }
}

export function resetActiveSubjectProgress() {
  const subjId = state.activeSubjectId;
  getSubjectQuestions(subjId).forEach((q) => {
    delete state.mastery[q.id];
  });
  state.history = (state.history || []).filter((h) => h.subjectId !== subjId);
  if (state.subjectStats && state.subjectStats[subjId]) {
    state.subjectStats[subjId] = { streak: 0, bestStreak: 0 };
  }
  // Recalculate legacy global stats cleanly from remaining subjects
  let attempts = 0;
  let correct = 0;
  Object.values(state.mastery).forEach((m) => {
    attempts += (Number(m.correct) || 0) + (Number(m.wrong) || 0);
    correct += Number(m.correct) || 0;
  });
  const activeStats = state.subjectStats?.[subjId] || { streak: 0, bestStreak: 0 };
  state.stats = {
    attempts,
    correct,
    streak: activeStats.streak,
    bestStreak: activeStats.bestStreak
  };
  saveState();
}

export function hasLocalStateSaved() {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEYS.state));
  } catch {
    return false;
  }
}
