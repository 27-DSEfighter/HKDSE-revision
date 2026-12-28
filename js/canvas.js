import { $ } from "./utils.js";

const MAX_UNDO_STEPS = 20;

export function createDrawingController(canvasEl, { getColor, isErasing, undoBtn = null } = {}) {
  let undoStack = [];
  let drawing = false;
  let lastX = 0;
  let lastY = 0;

  const updateUndoBtn = () => {
    if (undoBtn) {
      undoBtn.disabled = undoStack.length === 0;
      undoBtn.classList.toggle("opacity-40", undoStack.length === 0);
      undoBtn.classList.toggle("cursor-not-allowed", undoStack.length === 0);
    }
  };

  const pushSnapshot = () => {
    if (!canvasEl || canvasEl.width === 0 || canvasEl.height === 0) return;
    try {
      const snap = canvasEl.toDataURL("image/png");
      undoStack.push(snap);
      if (undoStack.length > MAX_UNDO_STEPS) undoStack.shift();
      updateUndoBtn();
    } catch {}
  };

  const resize = (clear = false) => {
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    let prevData = null;
    if (!clear && canvasEl.width > 0 && canvasEl.height > 0) {
      try { prevData = canvasEl.toDataURL("image/png"); } catch {}
    } else if (clear) {
      undoStack = [];
      updateUndoBtn();
    }

    canvasEl.width = Math.round(rect.width * dpr);
    canvasEl.height = Math.round(rect.height * dpr);
    const ctx = canvasEl.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (prevData) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
      img.src = prevData;
    }
  };

  const clear = () => {
    if (!canvasEl) return;
    if (canvasEl.width > 0 && canvasEl.height > 0) {
      pushSnapshot();
    }
    const ctx = canvasEl.getContext("2d");
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    ctx.restore();
  };

  const reset = () => {
    undoStack = [];
    updateUndoBtn();
    if (!canvasEl) return;
    const ctx = canvasEl.getContext("2d");
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    ctx.restore();
  };

  const undo = () => {
    if (!canvasEl || !undoStack.length) return;
    const prevSnap = undoStack.pop();
    updateUndoBtn();
    const rect = canvasEl.getBoundingClientRect();
    const ctx = canvasEl.getContext("2d");
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    ctx.restore();
    if (prevSnap) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
      img.src = prevSnap;
    }
  };

  if (canvasEl) {
    const getPos = (e) => {
      const rect = canvasEl.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const startDraw = (e) => {
      if (e.button && e.button !== 0) return;
      if (e.cancelable) e.preventDefault();
      if (canvasEl.width === 0 || canvasEl.height === 0) resize(true);
      pushSnapshot();
      drawing = true;
      const pos = getPos(e);
      lastX = pos.x;
      lastY = pos.y;
      // Draw a dot for simple taps
      const ctx = canvasEl.getContext("2d");
      ctx.save();
      if (isErasing()) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.arc(lastX, lastY, 7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = getColor();
        ctx.beginPath();
        ctx.arc(lastX, lastY, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const moveDraw = (e) => {
      if (!drawing) return;
      if (e.cancelable) e.preventDefault();
      const pos = getPos(e);
      const ctx = canvasEl.getContext("2d");
      ctx.save();
      if (isErasing()) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.lineWidth = 14;
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = getColor();
        ctx.lineWidth = 2.4;
      }
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
      ctx.restore();
      lastX = pos.x;
      lastY = pos.y;
    };

    const endDraw = () => { drawing = false; };

    canvasEl.addEventListener("mousedown", startDraw);
    canvasEl.addEventListener("mousemove", moveDraw);
    window.addEventListener("mouseup", endDraw);
    canvasEl.addEventListener("touchstart", startDraw, { passive: false });
    canvasEl.addEventListener("touchmove", moveDraw, { passive: false });
    window.addEventListener("touchend", endDraw);
  }

  updateUndoBtn();
  return { resize, clear, reset, undo };
}

export function initCanvases() {
  let diagramPenColor = "#0F172A";
  let diagramErasing = false;
  let draftPenColor = "#0F172A";
  let draftErasing = false;

  const diagramCtrl = createDrawingController($("qDiagramCanvas"), {
    getColor: () => diagramPenColor,
    isErasing: () => diagramErasing,
    undoBtn: $("undoDiagramCanvasBtn")
  });

  const draftCtrl = createDrawingController($("draftCanvas"), {
    getColor: () => draftPenColor,
    isErasing: () => draftErasing,
    undoBtn: $("undoDraftCanvasBtn")
  });

  document.querySelectorAll(".pen-color-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      diagramPenColor = btn.getAttribute("data-pen-color");
      diagramErasing = false;
      document.querySelectorAll(".pen-color-btn").forEach((b) =>
        b.classList.replace("ring-blue-500", "ring-transparent")
      );
      btn.classList.replace("ring-transparent", "ring-blue-500");
      $("diagramEraserBtn")?.classList.remove("bg-slate-200", "dark:bg-slate-600", "text-slate-900", "dark:text-white");
    });
  });

  $("diagramEraserBtn")?.addEventListener("click", () => {
    diagramErasing = !diagramErasing;
    $("diagramEraserBtn").classList.toggle("bg-slate-200", diagramErasing);
    $("diagramEraserBtn").classList.toggle("dark:bg-slate-600", diagramErasing);
    $("diagramEraserBtn").classList.toggle("text-slate-900", diagramErasing);
    $("diagramEraserBtn").classList.toggle("dark:text-white", diagramErasing);
  });

  $("undoDiagramCanvasBtn")?.addEventListener("click", () => diagramCtrl.undo());
  $("clearDiagramCanvasBtn")?.addEventListener("click", () => diagramCtrl.clear());

  document.querySelectorAll(".draft-color-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      draftPenColor = btn.getAttribute("data-draft-color");
      draftErasing = false;
      document.querySelectorAll(".draft-color-btn").forEach((b) =>
        b.classList.replace("ring-blue-500", "ring-transparent")
      );
      btn.classList.replace("ring-transparent", "ring-blue-500");
      $("draftEraserBtn")?.classList.remove("bg-slate-200", "dark:bg-slate-600", "text-slate-900", "dark:text-white");
    });
  });

  $("draftEraserBtn")?.addEventListener("click", () => {
    draftErasing = !draftErasing;
    $("draftEraserBtn").classList.toggle("bg-slate-200", draftErasing);
    $("draftEraserBtn").classList.toggle("dark:bg-slate-600", draftErasing);
    $("draftEraserBtn").classList.toggle("text-slate-900", draftErasing);
    $("draftEraserBtn").classList.toggle("dark:text-white", draftErasing);
  });

  $("undoDraftCanvasBtn")?.addEventListener("click", () => draftCtrl.undo());
  $("clearDraftCanvasBtn")?.addEventListener("click", () => draftCtrl.clear());
  $("clearDraftNotesBtn")?.addEventListener("click", () => {
    if ($("draftNotesInput")) $("draftNotesInput").value = "";
  });

  // Enlarged Diagram Zoom Modal (1:1 aligned overlay!)
  const openDiagramZoom = () => {
    const modal = $("diagramZoomModal");
    const srcWrap = $("qDiagramImgWrap");
    const destWrap = $("diagramZoomImgWrap");
    const srcCanvas = $("qDiagramCanvas");
    const destOverlay = $("diagramZoomDrawingOverlay");
    if (!modal || !srcWrap || !destWrap) return;

    destWrap.innerHTML = srcWrap.innerHTML;
    const clonedImg = destWrap.querySelector("img");
    if (clonedImg) {
      clonedImg.removeAttribute("id");
      clonedImg.style.maxHeight = "76vh";
      clonedImg.style.width = "auto";
      clonedImg.style.maxWidth = "100%";
      clonedImg.classList.add("block");
    }

    if (srcCanvas && destOverlay && srcCanvas.width > 0 && srcCanvas.height > 0) {
      try {
        destOverlay.src = srcCanvas.toDataURL("image/png");
        destOverlay.classList.remove("hidden");
      } catch {
        destOverlay.classList.add("hidden");
      }
    } else if (destOverlay) {
      destOverlay.classList.add("hidden");
    }

    modal.classList.remove("hidden");
  };

  $("enlargeDiagramBtn")?.addEventListener("click", openDiagramZoom);
  $("closeDiagramZoomBtn")?.addEventListener("click", () => $("diagramZoomModal")?.classList.add("hidden"));
  $("diagramZoomModal")?.addEventListener("click", (e) => {
    if (e.target === $("diagramZoomModal")) $("diagramZoomModal").classList.add("hidden");
  });

  return { diagramCtrl, draftCtrl };
}
