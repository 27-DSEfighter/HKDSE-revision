import { APP_ID, FIREBASE_CONFIG, OWNER_UID } from "./config.js";
import { t } from "./i18n.js";
import {
  applyStatePayload,
  buildSerializableState,
  hasLocalStateSaved,
  registerCloudHooks
} from "./state.js";
import { $, showToast } from "./utils.js";

let fbModules = null;
let fbAuth = null;
let fbDb = null;
let fbAnalytics = null;
let fbUserId = null;
let fbReady = false;
let lastSyncMode = "local";

export function isCloudReady() {
  return Boolean(fbReady && fbUserId);
}

export function isOwnerUser() {
  return Boolean(OWNER_UID && fbUserId && fbUserId === OWNER_UID);
}

export function setSyncStatus(mode = lastSyncMode) {
  lastSyncMode = mode;
  updateImportNotice();
  const el = $("syncStatusText");
  if (!el) return;

  if (!navigator.onLine) {
    el.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0"></span> ${t("sync_offline")}`;
    return;
  }
  if (mode === "cloud-synced") {
    el.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span> ${t("sync_cloud")}`;
  } else if (mode === "cloud-saving") {
    el.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0"></span> ${t("sync_saving")}`;
  } else if (mode === "local-saved") {
    el.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"></span> ${t("sync_local")}`;
  } else {
    el.innerHTML = `<span class="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"></span> ${t("sync_prompt")}`;
  }
}

export function updateImportNotice() {
  const noticeEl = $("importStorageNotice");
  if (!noticeEl) return;
  noticeEl.textContent = isOwnerUser() ? t("import_notice_owner") : t("import_notice_local");
}

export function updateAuthButtonUI() {
  const label = $("googleAuthBtnLabel");
  if (!label) return;
  const user = fbAuth?.currentUser;
  if (!user || user.isAnonymous) {
    label.textContent = t("auth_sign_in");
  } else {
    const firstName = user.displayName?.split(" ")[0] || "Google";
    label.textContent = `${t("auth_sign_out_prefix")} (${firstName})`;
  }
}

export function trackEvent(name, params = {}) {
  if (!fbAnalytics || !fbModules?.logEvent) return;
  try {
    fbModules.logEvent(fbAnalytics, name, params);
  } catch {}
}

async function saveToCloud(payload) {
  if (!fbReady || !fbDb || !fbUserId || !fbModules) return false;
  if (!fbAuth?.currentUser || fbAuth.currentUser.isAnonymous) return false;
  if (!navigator.onLine) {
    setSyncStatus("local-saved");
    return true;
  }

  try {
    setSyncStatus("cloud-saving");
    const { doc, setDoc } = fbModules;

    const progressRef = doc(fbDb, "artifacts", APP_ID, "progress", fbUserId);
    await setDoc(
      progressRef,
      {
        mastery: payload.mastery || {},
        stats: payload.stats || { attempts: 0, correct: 0, streak: 0, bestStreak: 0 },
        subjectStats: payload.subjectStats || {},
        history: payload.history || [],
        updatedAt: Date.now()
      },
      { merge: true }
    );

    if (isOwnerUser()) {
      const bankRef = doc(fbDb, "artifacts", APP_ID, "bank", "main");
      await setDoc(
        bankRef,
        {
          subjects: payload.subjects || [],
          questions: payload.questions || [],
          activeSubjectId: payload.activeSubjectId || "physics",
          updatedAt: Date.now()
        },
        { merge: true }
      );
    }

    setSyncStatus("cloud-synced");
    return true;
  } catch (err) {
    console.error("Cloud save error:", err);
    setSyncStatus("local-saved");
    showToast(t("toast_sync_fail"), true);
    return false;
  }
}

export async function initFirebaseSync({ onStateMerged } = {}) {
  registerCloudHooks({
    onSave: (payload) => {
      if (isCloudReady()) {
        saveToCloud(payload);
        return true;
      }
      return false;
    },
    onStatus: (mode) => setSyncStatus(mode)
  });

  window.addEventListener("online", () => setSyncStatus(isCloudReady() ? "cloud-synced" : (hasLocalStateSaved() ? "local-saved" : "local")));
  window.addEventListener("offline", () => setSyncStatus(lastSyncMode));

  $("googleAuthBtn")?.addEventListener("click", async () => {
    if (!fbAuth || !fbModules) {
      return showToast(t("toast_auth_init"), true);
    }
    const { GoogleAuthProvider, signInWithPopup, signOut } = fbModules;
    try {
      if (fbAuth.currentUser && !fbAuth.currentUser.isAnonymous) {
        await signOut(fbAuth);
        showToast(t("toast_signed_out"));
      } else {
        const provider = new GoogleAuthProvider();
        await signInWithPopup(fbAuth, provider);
        showToast(t("toast_signed_in"));
      }
    } catch (err) {
      console.error(err);
      showToast(t("toast_auth_fail"), true);
    }
  });

  try {
    const [appMod, authMod, fsMod, analyticsMod] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js"),
      import("https://www.gstatic.com/firebasejs/11.6.1/firebase-analytics.js")
    ]);

    fbModules = { ...appMod, ...authMod, ...fsMod, ...analyticsMod };
    const app = appMod.initializeApp(FIREBASE_CONFIG);
    fbAuth = authMod.getAuth(app);
    fbDb = fsMod.getFirestore(app);
    try {
      fbAnalytics = analyticsMod.getAnalytics(app);
    } catch {}

    authMod.onAuthStateChanged(fbAuth, async (user) => {
      if (!user || user.isAnonymous) {
        fbUserId = null;
        fbReady = false;
        updateAuthButtonUI();
        setSyncStatus(hasLocalStateSaved() ? "local-saved" : "local");
        if (typeof onStateMerged === "function") onStateMerged();
        return;
      }

      fbUserId = user.uid;
      fbReady = true;
      updateAuthButtonUI();

      try {
        const progressRef = fsMod.doc(fbDb, "artifacts", APP_ID, "progress", fbUserId);
        const progressSnap = await fsMod.getDoc(progressRef);
        // CRITICAL FIX: Always merge local progress with cloud progress instead of overwriting!
        if (progressSnap.exists()) {
          applyStatePayload(progressSnap.data(), { mergeMastery: true });
        }

        if (isOwnerUser()) {
          const bankRef = fsMod.doc(fbDb, "artifacts", APP_ID, "bank", "main");
          const bankSnap = await fsMod.getDoc(bankRef);
          if (bankSnap.exists()) {
            applyStatePayload(bankSnap.data(), { mergeMastery: true });
          }
        }

        const mergedPayload = buildSerializableState();
        await saveToCloud(mergedPayload);
        if (typeof onStateMerged === "function") onStateMerged();
        setSyncStatus("cloud-synced");
      } catch (err) {
        console.error("Cloud sync merge error:", err);
        setSyncStatus("local-saved");
      }
    });
  } catch (err) {
    console.warn("Firebase unavailable (offline or blocked):", err);
    setSyncStatus(hasLocalStateSaved() ? "local-saved" : "local");
  }
}
