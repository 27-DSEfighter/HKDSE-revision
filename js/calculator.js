import { STORAGE_KEYS } from "./config.js";
import { t } from "./i18n.js";
import { $ } from "./utils.js";

const PRECEDENCE = {
  "+": 1,
  "-": 1,
  "*": 2,
  "/": 2,
  "u-": 3,
  "^": 4,
  "sq": 5
};

const RIGHT_ASSOC = new Set(["^", "u-"]);
const FUNCS = new Set(["sin", "cos", "tan", "asin", "acos", "atan", "sqrt", "ln", "log"]);

function cleanTrigZero(val) {
  return Math.abs(val) < 1e-12 ? 0 : val;
}

function tokenizeExpression(raw, lastAns) {
  const src = String(raw || "")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\s+/g, "");

  const tokens = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];

    // Number literal (including scientific notation like 3E8, 6.63E-34, .5E+2)
    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      let dotCount = 0;
      while (i < src.length && /[0-9.]/.test(src[i])) {
        if (src[i] === ".") {
          if (dotCount > 0) throw new Error("Invalid decimal");
          dotCount++;
        }
        numStr += src[i++];
      }
      if (numStr === ".") throw new Error("Invalid number");

      if (i < src.length && (src[i] === "E" || src[i] === "e")) {
        let j = i + 1;
        let expPart = "";
        if (j < src.length && (src[j] === "+" || src[j] === "-")) {
          expPart += src[j++];
        }
        let expDigits = "";
        while (j < src.length && /[0-9]/.test(src[j])) {
          expDigits += src[j++];
        }
        if (expDigits.length > 0) {
          numStr += "e" + expPart + expDigits;
          i = j;
        } else {
          throw new Error("Incomplete exponent");
        }
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error("Overflow");
      tokens.push({ type: "NUM", value: val });
      continue;
    }

    // Standalone scientific notation like E-7 (10^-7) or )E3 (*(10^3))
    if (ch === "E" || ch === "e") {
      let j = i + 1;
      let sign = "";
      if (j < src.length && (src[j] === "+" || src[j] === "-")) sign = src[j++];
      let expDigits = "";
      while (j < src.length && /[0-9]/.test(src[j])) expDigits += src[j++];
      if (!expDigits) throw new Error("Incomplete exponent");
      const val = Math.pow(10, Number(sign + expDigits));
      if (!Number.isFinite(val)) throw new Error("Overflow");
      tokens.push({ type: "NUM", value: val });
      i = j;
      continue;
    }

    // Constants / variables
    if (ch === "π") {
      tokens.push({ type: "NUM", value: Math.PI });
      i++;
      continue;
    }
    if (src.startsWith("Ans", i)) {
      tokens.push({ type: "NUM", value: Number(lastAns) || 0 });
      i += 3;
      continue;
    }
    if (ch === "√") {
      tokens.push({ type: "FUNC", value: "sqrt" });
      i++;
      continue;
    }
    if (ch === "²") {
      tokens.push({ type: "POST", value: "sq" });
      i++;
      continue;
    }

    // Named functions
    if (/[a-z]/i.test(ch)) {
      let word = "";
      while (i < src.length && /[a-z]/i.test(src[i])) {
        word += src[i++];
      }
      const lower = word.toLowerCase();
      if (lower === "pi") {
        tokens.push({ type: "NUM", value: Math.PI });
      } else if (FUNCS.has(lower)) {
        tokens.push({ type: "FUNC", value: lower });
      } else {
        throw new Error(`Unknown token: ${word}`);
      }
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "LPAREN", value: "(" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "RPAREN", value: ")" });
      i++;
      continue;
    }
    if ("+-*/^".includes(ch)) {
      tokens.push({ type: "OP", value: ch });
      i++;
      continue;
    }

    throw new Error(`Unexpected character: ${ch}`);
  }

  // Insert implicit multiplication & identify unary minus
  const normalized = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    const prev = normalized[normalized.length - 1];

    const prevEndsValue = prev && (prev.type === "NUM" || prev.type === "RPAREN" || prev.type === "POST");
    const currStartsValue = tok.type === "NUM" || tok.type === "FUNC" || tok.type === "LPAREN";

    if (prevEndsValue && currStartsValue) {
      normalized.push({ type: "OP", value: "*" });
    }

    if (tok.type === "OP" && tok.value === "-") {
      const isUnary = !prev || prev.type === "OP" || prev.type === "LPAREN" || prev.type === "FUNC";
      if (isUnary) {
        normalized.push({ type: "OP", value: "u-" });
        continue;
      }
    }
    if (tok.type === "OP" && tok.value === "+") {
      const isUnary = !prev || prev.type === "OP" || prev.type === "LPAREN" || prev.type === "FUNC";
      if (isUnary) continue;
    }

    normalized.push(tok);
  }

  // Auto-close unmatched left parentheses
  let balance = 0;
  for (const tok of normalized) {
    if (tok.type === "LPAREN") balance++;
    else if (tok.type === "RPAREN") balance = Math.max(0, balance - 1);
  }
  while (balance > 0) {
    normalized.push({ type: "RPAREN", value: ")" });
    balance--;
  }

  return normalized;
}

/**
 * Pure, safe Shunting-Yard evaluator (no eval / no Function()).
 * Correctly handles:
 *  - 1÷3E8 === 3.333333333e-9
 *  - sin(30+60) === 1 (in DEG mode)
 *  - 1/asin(0.5) === 1/30 (in DEG mode)
 *  - -3² === -9 and (-3)² === 9
 */
export function evaluateMathExpression(expr, { lastAns = 0, degMode = true } = {}) {
  const tokens = tokenizeExpression(expr, lastAns);
  if (!tokens.length) throw new Error("Empty expression");

  const output = [];
  const ops = [];

  for (const tok of tokens) {
    if (tok.type === "NUM") {
      output.push(tok);
    } else if (tok.type === "POST") {
      while (ops.length && ops[ops.length - 1].type === "OP" && PRECEDENCE[ops[ops.length - 1].value] > PRECEDENCE.sq) {
        output.push(ops.pop());
      }
      output.push(tok);
    } else if (tok.type === "FUNC") {
      ops.push(tok);
    } else if (tok.type === "OP") {
      const p1 = PRECEDENCE[tok.value];
      while (ops.length) {
        const top = ops[ops.length - 1];
        if (top.type === "OP") {
          const p2 = PRECEDENCE[top.value];
          if ((RIGHT_ASSOC.has(tok.value) && p1 < p2) || (!RIGHT_ASSOC.has(tok.value) && p1 <= p2)) {
            output.push(ops.pop());
            continue;
          }
        }
        break;
      }
      ops.push(tok);
    } else if (tok.type === "LPAREN") {
      ops.push(tok);
    } else if (tok.type === "RPAREN") {
      while (ops.length && ops[ops.length - 1].type !== "LPAREN") {
        output.push(ops.pop());
      }
      if (!ops.length) throw new Error("Mismatched parentheses");
      ops.pop();
      if (ops.length && ops[ops.length - 1].type === "FUNC") {
        output.push(ops.pop());
      }
    }
  }

  while (ops.length) {
    const top = ops.pop();
    if (top.type === "LPAREN") throw new Error("Mismatched parentheses");
    output.push(top);
  }

  const stack = [];
  for (const tok of output) {
    if (tok.type === "NUM") {
      stack.push(tok.value);
    } else if (tok.type === "POST" && tok.value === "sq") {
      if (stack.length < 1) throw new Error("Syntax error");
      const a = stack.pop();
      stack.push(a * a);
    } else if (tok.type === "OP") {
      if (tok.value === "u-") {
        if (stack.length < 1) throw new Error("Syntax error");
        stack.push(-stack.pop());
      } else {
        if (stack.length < 2) throw new Error("Syntax error");
        const b = stack.pop();
        const a = stack.pop();
        switch (tok.value) {
          case "+": stack.push(a + b); break;
          case "-": stack.push(a - b); break;
          case "*": stack.push(a * b); break;
          case "/":
            if (b === 0) throw new Error("Division by zero");
            stack.push(a / b);
            break;
          case "^": stack.push(Math.pow(a, b)); break;
          default: throw new Error("Unknown operator");
        }
      }
    } else if (tok.type === "FUNC") {
      if (stack.length < 1) throw new Error("Syntax error");
      const x = stack.pop();
      const rad = degMode ? (x * Math.PI) / 180 : x;
      let res;
      switch (tok.value) {
        case "sin": res = cleanTrigZero(Math.sin(rad)); break;
        case "cos": res = cleanTrigZero(Math.cos(rad)); break;
        case "tan":
          if (degMode && Math.abs(((x % 180) + 180) % 180 - 90) < 1e-10) {
            throw new Error("Undefined");
          }
          res = cleanTrigZero(Math.tan(rad));
          break;
        case "asin":
          if (x < -1 || x > 1) throw new Error("Domain error");
          res = degMode ? (Math.asin(x) * 180) / Math.PI : Math.asin(x);
          break;
        case "acos":
          if (x < -1 || x > 1) throw new Error("Domain error");
          res = degMode ? (Math.acos(x) * 180) / Math.PI : Math.acos(x);
          break;
        case "atan":
          res = degMode ? (Math.atan(x) * 180) / Math.PI : Math.atan(x);
          break;
        case "sqrt":
          if (x < 0) throw new Error("Domain error");
          res = Math.sqrt(x);
          break;
        case "ln":
          if (x <= 0) throw new Error("Domain error");
          res = Math.log(x);
          break;
        case "log":
          if (x <= 0) throw new Error("Domain error");
          res = Math.log10(x);
          break;
        default: throw new Error("Unknown function");
      }
      stack.push(res);
    }
  }

  if (stack.length !== 1 || !Number.isFinite(stack[0])) throw new Error("Math error");
  return stack[0];
}

export function initCalculator() {
  let calcExpression = "";
  let calcLastAns = 0;
  let calcJustEvaluated = false;
  let calcDegMode = true;
  let calcInvMode = false;
  let calcPinned = false;
  let calcCollapsed = false;

  try {
    calcPinned = localStorage.getItem(STORAGE_KEYS.calcPinned) === "1";
  } catch {}

  const updatePinUI = () => {
    const pinBtn = $("calcPinBtn");
    const handle = $("calcDragHandle");
    if (!pinBtn) return;
    pinBtn.textContent = calcPinned ? t("calc_pinned") : t("calc_pin");
    pinBtn.className = calcPinned
      ? "hidden sm:inline-block text-[10px] font-bold text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/50 border border-amber-300 dark:border-amber-700 px-1.5 py-0.5 rounded-md transition"
      : "hidden sm:inline-block text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 border border-slate-200 dark:border-slate-600 px-1.5 py-0.5 rounded-md transition";
    if (handle) {
      handle.classList.toggle("sm:cursor-move", !calcPinned);
      handle.classList.toggle("sm:cursor-default", calcPinned);
    }
  };

  const setCalcInvMode = (enabled) => {
    calcInvMode = enabled;
    const invBtn = $("calcInvBtn");
    if (invBtn) {
      invBtn.className = calcInvMode
        ? "py-1.5 rounded-lg bg-indigo-600 text-white border border-indigo-600 shadow-sm transition"
        : "py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600 transition";
    }
    if ($("calcSinBtn")) {
      $("calcSinBtn").innerHTML = calcInvMode ? "sin<sup>-1</sup>" : "sin";
      $("calcSinBtn").setAttribute("data-calc", calcInvMode ? "asin" : "sin");
    }
    if ($("calcCosBtn")) {
      $("calcCosBtn").innerHTML = calcInvMode ? "cos<sup>-1</sup>" : "cos";
      $("calcCosBtn").setAttribute("data-calc", calcInvMode ? "acos" : "cos");
    }
    if ($("calcTanBtn")) {
      $("calcTanBtn").innerHTML = calcInvMode ? "tan<sup>-1</sup>" : "tan";
      $("calcTanBtn").setAttribute("data-calc", calcInvMode ? "atan" : "tan");
    }
  };

  const setCalcCollapsed = (collapsed) => {
    calcCollapsed = collapsed;
    $("calcBody")?.classList.toggle("hidden", calcCollapsed);
    const btn = $("calcCollapseBtn");
    if (btn) btn.textContent = calcCollapsed ? t("calc_expand") : t("calc_hide");
  };

  const handleCalcInput = (val) => {
    const display = $("calcDisplay");
    const history = $("calcHistory");
    if (!display) return;

    const isOperator = ["+", "-", "*", "/", "^", "sq"].includes(val);
    const isFreshStart =
      /^[0-9.(]$/.test(val) ||
      ["sin", "cos", "tan", "asin", "acos", "atan", "sqrt", "ln", "log", "Ans", "pi", "EXP"].includes(val);

    if (val === "C") {
      calcExpression = "";
      calcJustEvaluated = false;
      display.value = "0";
      if (history) history.textContent = "";
      return;
    }
    if (val === "BS") {
      if (calcJustEvaluated) {
        calcExpression = "";
        calcJustEvaluated = false;
      } else {
        calcExpression = calcExpression.slice(0, -1);
      }
      display.value = calcExpression || "0";
      return;
    }
    if (val === "=") {
      if (!calcExpression) return;
      try {
        if (history) history.textContent = `${calcExpression} =`;
        const result = evaluateMathExpression(calcExpression, {
          lastAns: calcLastAns,
          degMode: calcDegMode
        });
        calcLastAns = Number(result.toPrecision(10));
        calcExpression = String(calcLastAns);
        display.value = calcExpression;
      } catch {
        if (history) history.textContent = "";
        calcExpression = "";
        display.value = "Error";
      }
      calcJustEvaluated = true;
      return;
    }

    if (calcJustEvaluated) {
      if (isFreshStart) calcExpression = "";
      else if (isOperator) calcExpression = "Ans";
      calcJustEvaluated = false;
    }

    if (["sin", "cos", "tan", "asin", "acos", "atan", "ln", "log"].includes(val)) {
      calcExpression += `${val}(`;
    } else if (val === "sqrt") {
      calcExpression += "√(";
    } else if (val === "sq") {
      calcExpression += "²";
    } else if (val === "pi") {
      calcExpression += "π";
    } else if (val === "EXP") {
      calcExpression += "E";
    } else if (val === "Ans") {
      calcExpression += "Ans";
    } else {
      const symbolMap = { "*": "×", "/": "÷", "-": "−" };
      calcExpression += symbolMap[val] || val;
    }
    display.value = calcExpression;
  };

  $("toggleCalcBtn")?.addEventListener("click", () => $("calcWidget")?.classList.toggle("hidden"));
  $("closeCalcBtn")?.addEventListener("click", () => $("calcWidget")?.classList.add("hidden"));
  $("calcModeBtn")?.addEventListener("click", () => {
    calcDegMode = !calcDegMode;
    $("calcModeBtn").textContent = calcDegMode ? "DEG" : "RAD";
  });
  $("calcPinBtn")?.addEventListener("click", () => {
    calcPinned = !calcPinned;
    try {
      localStorage.setItem(STORAGE_KEYS.calcPinned, calcPinned ? "1" : "0");
    } catch {}
    updatePinUI();
  });
  $("calcInvBtn")?.addEventListener("click", () => setCalcInvMode(!calcInvMode));
  $("calcCollapseBtn")?.addEventListener("click", () => setCalcCollapsed(!calcCollapsed));
  $("calcDragHandle")?.addEventListener("click", (e) => {
    if (window.innerWidth < 640 && !e.target.closest("button")) {
      setCalcCollapsed(!calcCollapsed);
    }
  });

  document.querySelectorAll(".calc-btn").forEach((btn) => {
    btn.addEventListener("click", () => handleCalcInput(btn.getAttribute("data-calc")));
  });

  // Draggable (desktop only, respects calcPinned)
  const widget = $("calcWidget");
  const handle = $("calcDragHandle");
  if (widget && handle) {
    let dragging = false;
    let startX = 0, startY = 0, initLeft = 0, initTop = 0;

    const onStart = (e) => {
      if (window.innerWidth < 640 || calcPinned || e.target.closest("button")) return;
      const rect = widget.getBoundingClientRect();
      widget.style.left = `${rect.left}px`;
      widget.style.top = `${rect.top}px`;
      widget.style.right = "auto";
      widget.style.bottom = "auto";
      const pt = e.touches ? e.touches[0] : e;
      startX = pt.clientX;
      startY = pt.clientY;
      initLeft = rect.left;
      initTop = rect.top;
      dragging = true;
    };
    const onMove = (e) => {
      if (!dragging) return;
      if (e.cancelable) e.preventDefault();
      const pt = e.touches ? e.touches[0] : e;
      const dx = pt.clientX - startX;
      const dy = pt.clientY - startY;
      const maxLeft = Math.max(0, window.innerWidth - widget.offsetWidth);
      const maxTop = Math.max(0, window.innerHeight - widget.offsetHeight);
      widget.style.left = `${Math.min(Math.max(0, initLeft + dx), maxLeft)}px`;
      widget.style.top = `${Math.min(Math.max(0, initTop + dy), maxTop)}px`;
    };
    const onEnd = () => { dragging = false; };

    handle.addEventListener("mousedown", onStart);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onEnd);
    handle.addEventListener("touchstart", onStart, { passive: true });
    handle.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
  }

  updatePinUI();
  return { handleCalcInput, updatePinUI };
}
