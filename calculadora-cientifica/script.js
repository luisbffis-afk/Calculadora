"use strict";

/* =====================================================================
   FRACTION CLASS (exact rational arithmetic using BigInt)
   ===================================================================== */
class Frac {
  constructor(n, d = 1n) {
    n = BigInt(n);
    d = BigInt(d);
    if (d === 0n) throw new Error("division by zero");
    if (d < 0n) { n = -n; d = -d; }
    const g = Frac.gcd(n < 0n ? -n : n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
  }
  static gcd(a, b) { while (b) { [a, b] = [b, a % b]; } return a; }
  static fromDecimalString(str) {
    let neg = false;
    if (str[0] === "-") { neg = true; str = str.slice(1); }
    if (str[0] === "+") { str = str.slice(1); }
    const [intPart, decPart = ""] = str.split(".");
    const n = BigInt((intPart || "0") + decPart);
    const d = 10n ** BigInt(decPart.length);
    const f = new Frac(n, d);
    return neg ? f.neg() : f;
  }
  neg() { return new Frac(-this.n, this.d); }
  isZero() { return this.n === 0n; }
  isNeg() { return this.n < 0n; }
  add(o) { return new Frac(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { return new Frac(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { return new Frac(this.n * o.n, this.d * o.d); }
  div(o) { if (o.isZero()) throw new Error("division by zero"); return new Frac(this.n * o.d, this.d * o.n); }
  abs() { return this.n < 0n ? this.neg() : this; }
  pow(exp) {
    // exp: BigInt integer
    if (exp === 0n) return new Frac(1n, 1n);
    if (exp < 0n) {
      if (this.isZero()) throw new Error("division by zero");
      return new Frac(this.d, this.n).pow(-exp);
    }
    let n = 1n, d = 1n, base_n = this.n, base_d = this.d, e = exp;
    // fast exponentiation, cap to avoid runaway
    if (e > 100000n) return null;
    while (e > 0n) {
      if (e & 1n) { n *= base_n; d *= base_d; }
      base_n *= base_n; base_d *= base_d;
      e >>= 1n;
    }
    return new Frac(n, d);
  }
  isqrt(bi) {
    if (bi < 0n) return null;
    if (bi < 2n) return bi;
    let x0 = bi, x1 = (x0 + 1n) >> 1n;
    while (x1 < x0) { x0 = x1; x1 = (x0 + bi / x0) >> 1n; }
    return x0;
  }
  sqrtExact() {
    if (this.isNeg()) return null;
    const rn = this.isqrt(this.n), rd = this.isqrt(this.d);
    if (rn * rn === this.n && rd * rd === this.d) return new Frac(rn, rd);
    return null;
  }
  icbrt(bi) {
    if (bi === 0n) return 0n;
    const neg = bi < 0n; if (neg) bi = -bi;
    let lo = 0n, hi = bi;
    while (lo < hi) {
      const mid = (lo + hi + 1n) >> 1n;
      if (mid * mid * mid <= bi) lo = mid; else hi = mid - 1n;
    }
    return neg ? -lo : lo;
  }
  cbrtExact() {
    const rn = this.icbrt(this.n), rd = this.icbrt(this.d < 0n ? -this.d : this.d);
    if (rn * rn * rn === this.n && rd * rd * rd === this.d) return new Frac(rn, rd);
    return null;
  }
  toDecimal() { return Number(this.n) / Number(this.d); }
  toString() {
    if (this.d === 1n) return this.n.toString();
    return `${this.n}/${this.d}`;
  }
  toMixedString() {
    if (this.d === 1n) return this.n.toString();
    const whole = this.n / this.d;
    const rem = (this.n < 0n ? -this.n : this.n) % this.d;
    if (whole === 0n) return `${this.n}/${this.d}`;
    return `${whole} ${rem}/${this.d}`;
  }
}

function factorialBig(n) {
  if (n > 3000n) return null;
  let r = 1n;
  for (let i = 2n; i <= n; i++) r *= i;
  return r;
}

/* =====================================================================
   TOKENIZER
   ===================================================================== */
function tokenize(src) {
  const tokens = [];
  let i = 0;
  const s = src.replace(/\s+/g, "");
  while (i < s.length) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      tokens.push({ type: "NUM", value: s.slice(i, j) });
      i = j;
    } else if (/[A-Za-zπ]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-zπ0-9]/.test(s[j])) j++;
      tokens.push({ type: "IDENT", value: s.slice(i, j) });
      i = j;
    } else if ("+-*/^%!(),".includes(c)) {
      tokens.push({ type: "OP", value: c });
      i++;
    } else if (c === "×") { tokens.push({ type: "OP", value: "*" }); i++; }
    else if (c === "÷") { tokens.push({ type: "OP", value: "/" }); i++; }
    else if (c === "−") { tokens.push({ type: "OP", value: "-" }); i++; }
    else {
      throw new Error(`carácter no reconocido: ${c}`);
    }
  }
  return tokens;
}

/* =====================================================================
   PARSER  (recursive descent, produces AST, supports implicit *)
   ===================================================================== */
const FUNC_NAMES = new Set([
  "sin", "cos", "tan", "asin", "acos", "atan",
  "sinh", "cosh", "tanh", "log", "ln", "sqrt", "cbrt", "abs", "exp"
]);

class Parser {
  constructor(tokens) { this.toks = tokens; this.pos = 0; }
  peek() { return this.toks[this.pos]; }
  next() { return this.toks[this.pos++]; }
  expectOp(v) {
    const t = this.next();
    if (!t || t.type !== "OP" || t.value !== v) throw new Error(`se esperaba '${v}'`);
  }
  atEnd() { return this.pos >= this.toks.length; }

  parse() {
    if (this.toks.length === 0) throw new Error("expresión vacía");
    const node = this.parseExpr();
    if (!this.atEnd()) throw new Error("expresión no válida");
    return node;
  }

  parseExpr() {
    let node = this.parseTerm();
    while (true) {
      const t = this.peek();
      if (t && t.type === "OP" && (t.value === "+" || t.value === "-")) {
        this.next();
        node = { type: "Bin", op: t.value, l: node, r: this.parseTerm() };
      } else break;
    }
    return node;
  }

  canStartPrimary() {
    const t = this.peek();
    if (!t) return false;
    if (t.type === "NUM") return true;
    if (t.type === "IDENT") return true;
    if (t.type === "OP" && t.value === "(") return true;
    return false;
  }

  parseTerm() {
    let node = this.parsePow();
    while (true) {
      const t = this.peek();
      if (t && t.type === "OP" && (t.value === "*" || t.value === "/" || t.value === "%")) {
        this.next();
        node = { type: "Bin", op: t.value, l: node, r: this.parsePow() };
      } else if (this.canStartPrimary()) {
        // implicit multiplication e.g. 2x, 2(3+4), 2sin(x)
        node = { type: "Bin", op: "*", l: node, r: this.parsePow() };
      } else break;
    }
    return node;
  }

  parsePow() {
    const base = this.parseUnary();
    const t = this.peek();
    if (t && t.type === "OP" && t.value === "^") {
      this.next();
      const exp = this.parsePow(); // right associative
      return { type: "Bin", op: "^", l: base, r: exp };
    }
    return base;
  }

  parseUnary() {
    const t = this.peek();
    if (t && t.type === "OP" && (t.value === "-" || t.value === "+")) {
      this.next();
      return { type: "Unary", op: t.value, node: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  parsePostfix() {
    let node = this.parsePrimary();
    while (true) {
      const t = this.peek();
      if (t && t.type === "OP" && t.value === "!") {
        this.next();
        node = { type: "Unary", op: "!", node };
      } else break;
    }
    return node;
  }

  parsePrimary() {
    const t = this.next();
    if (!t) throw new Error("expresión incompleta");
    if (t.type === "NUM") {
      return { type: "Num", raw: t.value, value: parseFloat(t.value) };
    }
    if (t.type === "IDENT") {
      const name = t.value.toLowerCase() === "π" ? "pi" : t.value.toLowerCase();
      const nt = this.peek();
      if (FUNC_NAMES.has(name) && nt && nt.type === "OP" && nt.value === "(") {
        this.next(); // consume (
        const args = [];
        if (!(this.peek() && this.peek().type === "OP" && this.peek().value === ")")) {
          args.push(this.parseExpr());
          while (this.peek() && this.peek().type === "OP" && this.peek().value === ",") {
            this.next();
            args.push(this.parseExpr());
          }
        }
        this.expectOp(")");
        return { type: "Call", name, args };
      }
      return { type: "Ident", name };
    }
    if (t.type === "OP" && t.value === "(") {
      const node = this.parseExpr();
      this.expectOp(")");
      return node;
    }
    throw new Error("token inesperado");
  }
}

function parseExpression(src) {
  const tokens = tokenize(src);
  return new Parser(tokens).parse();
}

/* =====================================================================
   FLOAT EVALUATOR
   ===================================================================== */
function factorialFloat(n) {
  if (n < 0 || !Number.isInteger(n)) return NaN;
  if (n > 170) return Infinity;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function evalFloat(node, scope, isDeg) {
  switch (node.type) {
    case "Num": return node.value;
    case "Ident": {
      const n = node.name;
      if (n === "pi") return Math.PI;
      if (n === "e") return Math.E;
      if (n === "x") return scope.x;
      if (n === "ans") return scope.ans ?? 0;
      throw new Error(`identificador desconocido: ${n}`);
    }
    case "Unary": {
      const v = evalFloat(node.node, scope, isDeg);
      if (node.op === "-") return -v;
      if (node.op === "+") return v;
      if (node.op === "!") return factorialFloat(v);
      break;
    }
    case "Bin": {
      const l = evalFloat(node.l, scope, isDeg);
      const r = evalFloat(node.r, scope, isDeg);
      switch (node.op) {
        case "+": return l + r;
        case "-": return l - r;
        case "*": return l * r;
        case "/": return l / r;
        case "%": return l % r;
        case "^": return Math.pow(l, r);
      }
      break;
    }
    case "Call": {
      const a = node.args.map(a => evalFloat(a, scope, isDeg));
      const toRad = v => isDeg ? v * Math.PI / 180 : v;
      const fromRad = v => isDeg ? v * 180 / Math.PI : v;
      switch (node.name) {
        case "sin": return Math.sin(toRad(a[0]));
        case "cos": return Math.cos(toRad(a[0]));
        case "tan": return Math.tan(toRad(a[0]));
        case "asin": return fromRad(Math.asin(a[0]));
        case "acos": return fromRad(Math.acos(a[0]));
        case "atan": return fromRad(Math.atan(a[0]));
        case "sinh": return Math.sinh(a[0]);
        case "cosh": return Math.cosh(a[0]);
        case "tanh": return Math.tanh(a[0]);
        case "log": return Math.log10(a[0]);
        case "ln": return Math.log(a[0]);
        case "sqrt": return Math.sqrt(a[0]);
        case "cbrt": return Math.cbrt(a[0]);
        case "abs": return Math.abs(a[0]);
        case "exp": return Math.exp(a[0]);
        default: throw new Error(`función desconocida: ${node.name}`);
      }
    }
  }
  throw new Error("nodo AST desconocido");
}

/* =====================================================================
   EXACT FRACTION EVALUATOR  (returns Frac or null if not representable)
   ===================================================================== */
function evalFrac(node, scope) {
  try {
    switch (node.type) {
      case "Num":
        return Frac.fromDecimalString(node.raw);
      case "Ident": {
        if (node.name === "ans") return scope.ansFrac ?? null;
        return null; // pi, e, x -> not exact
      }
      case "Unary": {
        if (node.op === "!") {
          const v = evalFrac(node.node, scope);
          if (!v || v.d !== 1n || v.n < 0n) return null;
          const f = factorialBig(v.n);
          return f === null ? null : new Frac(f, 1n);
        }
        const v = evalFrac(node.node, scope);
        if (!v) return null;
        return node.op === "-" ? v.neg() : v;
      }
      case "Bin": {
        const l = evalFrac(node.l, scope);
        const r = evalFrac(node.r, scope);
        if (!l || !r) return null;
        switch (node.op) {
          case "+": return l.add(r);
          case "-": return l.sub(r);
          case "*": return l.mul(r);
          case "/": return r.isZero() ? null : l.div(r);
          case "%": return null;
          case "^":
            if (r.d !== 1n) return null;
            if (l.isZero() && r.isNeg()) return null;
            return l.pow(r.n);
        }
        return null;
      }
      case "Call": {
        if (node.args.length !== 1) return null;
        const a = evalFrac(node.args[0], scope);
        if (!a) return null;
        switch (node.name) {
          case "sqrt": return a.sqrtExact();
          case "cbrt": return a.cbrtExact();
          case "abs": return a.abs();
          case "exp": return a.isZero() ? new Frac(1n) : null;
          case "ln": return (a.n === 1n && a.d === 1n) ? new Frac(0n) : null;
          case "log": return (a.n === 1n && a.d === 1n) ? new Frac(0n) : null;
          case "sin": return a.isZero() ? new Frac(0n) : null;
          case "cos": return a.isZero() ? new Frac(1n) : null;
          case "tan": return a.isZero() ? new Frac(0n) : null;
          case "asin": return a.isZero() ? new Frac(0n) : null;
          case "atan": return a.isZero() ? new Frac(0n) : null;
          case "sinh": return a.isZero() ? new Frac(0n) : null;
          case "tanh": return a.isZero() ? new Frac(0n) : null;
          default: return null;
        }
      }
    }
  } catch (e) {
    return null;
  }
  return null;
}

/* =====================================================================
   CALCULATOR STATE & UI
   ===================================================================== */
const state = {
  expr: "",
  isDeg: false,
  fracMode: true,
  lastFloat: 0,
  lastFrac: null,
  history: JSON.parse(localStorage.getItem("calc_history") || "[]"),
};

const exprDisplay = document.getElementById("exprDisplay");
const resultDisplay = document.getElementById("resultDisplay");
const fracResultDisplay = document.getElementById("fracResultDisplay");
const degRadToggle = document.getElementById("degRadToggle");
const fracToggle = document.getElementById("fracToggle");
const historyToggle = document.getElementById("historyToggle");
const historyPanel = document.getElementById("historyPanel");
const historyList = document.getElementById("historyList");

function formatFloat(v) {
  if (!isFinite(v)) return v > 0 ? "Infinito" : (v < 0 ? "-Infinito" : "Error");
  if (Number.isNaN(v)) return "Error";
  if (Math.abs(v) > 0 && (Math.abs(v) < 1e-9 || Math.abs(v) >= 1e15)) {
    return v.toExponential(8).replace(/\.?0+e/, "e");
  }
  let s = v.toFixed(10);
  s = s.replace(/0+$/, "").replace(/\.$/, "");
  if (s === "-0") s = "0";
  return s;
}

function renderLive() {
  exprDisplay.textContent = state.expr.length ? state.expr : " ";
  if (!state.expr.length) {
    resultDisplay.textContent = "0";
    resultDisplay.classList.remove("error");
    fracResultDisplay.textContent = "";
    return;
  }
  try {
    const ast = parseExpression(state.expr);
    const scope = { ans: state.lastFloat, ansFrac: state.lastFrac };
    const fv = evalFloat(ast, scope, state.isDeg);
    resultDisplay.classList.remove("error");
    resultDisplay.textContent = formatFloat(fv);
    if (state.fracMode) {
      const frac = evalFrac(ast, scope);
      if (frac && frac.d !== 1n && isFinite(fv)) {
        fracResultDisplay.textContent = frac.toString();
      } else {
        fracResultDisplay.textContent = "";
      }
    } else {
      fracResultDisplay.textContent = "";
    }
  } catch (e) {
    resultDisplay.textContent = "…";
    resultDisplay.classList.remove("error");
    fracResultDisplay.textContent = "";
  }
}

function doEquals() {
  if (!state.expr.length) return;
  try {
    const ast = parseExpression(state.expr);
    const scope = { ans: state.lastFloat, ansFrac: state.lastFrac };
    const fv = evalFloat(ast, scope, state.isDeg);
    if (Number.isNaN(fv)) throw new Error("resultado no numérico");
    const frac = evalFrac(ast, scope);

    let resultText = formatFloat(fv);
    let fracText = "";
    if (state.fracMode && frac && frac.d !== 1n && isFinite(fv)) {
      fracText = frac.toString();
    }

    const exprForHistory = state.expr;
    pushHistory(exprForHistory, fracText ? `${fracText} ≈ ${resultText}` : resultText);

    state.lastFloat = fv;
    state.lastFrac = frac;
    state.expr = resultText;
    exprDisplay.textContent = exprForHistory + " =";
    resultDisplay.classList.remove("error");
    resultDisplay.textContent = resultText;
    fracResultDisplay.textContent = fracText;
  } catch (e) {
    resultDisplay.classList.add("error");
    resultDisplay.textContent = "Error";
    fracResultDisplay.textContent = "";
  }
}

function pushHistory(expr, result) {
  state.history.unshift({ expr, result });
  state.history = state.history.slice(0, 30);
  localStorage.setItem("calc_history", JSON.stringify(state.history));
  renderHistory();
}

function renderHistory() {
  historyList.innerHTML = "";
  if (!state.history.length) {
    const li = document.createElement("li");
    li.className = "h-empty";
    li.textContent = "Sin operaciones todavía";
    historyList.appendChild(li);
    return;
  }
  for (const h of state.history) {
    const li = document.createElement("li");
    const e = document.createElement("span");
    e.className = "h-expr"; e.textContent = h.expr;
    const r = document.createElement("span");
    r.className = "h-res"; r.textContent = h.result;
    li.appendChild(e); li.appendChild(r);
    li.addEventListener("click", () => {
      state.expr = h.expr;
      renderLive();
    });
    historyList.appendChild(li);
  }
}

function insertText(txt) {
  if (resultDisplay.classList.contains("error")) {
    state.expr = "";
  }
  state.expr += txt;
  renderLive();
}

function wrapExpr(kind) {
  const cur = state.expr.length ? state.expr : "0";
  switch (kind) {
    case "sqrt": state.expr = `sqrt(${cur})`; break;
    case "pow2": state.expr = `(${cur})^2`; break;
    case "inv": state.expr = `1/(${cur})`; break;
    case "fact": state.expr = `(${cur})!`; break;
  }
  renderLive();
}

document.getElementById("buttonsGrid").addEventListener("click", (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  if (btn.dataset.insert !== undefined) insertText(btn.dataset.insert);
  else if (btn.dataset.wrap) wrapExpr(btn.dataset.wrap);
  else if (btn.dataset.action === "clear") { state.expr = ""; resultDisplay.classList.remove("error"); renderLive(); }
  else if (btn.dataset.action === "back") { state.expr = state.expr.slice(0, -1); resultDisplay.classList.remove("error"); renderLive(); }
  else if (btn.dataset.action === "equals") doEquals();
});

degRadToggle.addEventListener("click", () => {
  state.isDeg = !state.isDeg;
  degRadToggle.textContent = state.isDeg ? "DEG" : "RAD";
  degRadToggle.classList.toggle("active", state.isDeg);
  renderLive();
});

fracToggle.addEventListener("click", () => {
  state.fracMode = !state.fracMode;
  fracToggle.classList.toggle("active", state.fracMode);
  renderLive();
});

historyToggle.addEventListener("click", () => {
  historyPanel.classList.toggle("open");
});

document.getElementById("clearHistory").addEventListener("click", () => {
  state.history = [];
  localStorage.setItem("calc_history", "[]");
  renderHistory();
});

window.addEventListener("keydown", (e) => {
  if (!document.getElementById("calc-panel").classList.contains("active")) return;
  const k = e.key;
  if (/^[0-9.+\-*/^%()]$/.test(k)) { insertText(k); e.preventDefault(); }
  else if (k === "Enter" || k === "=") { doEquals(); e.preventDefault(); }
  else if (k === "Backspace") { state.expr = state.expr.slice(0, -1); resultDisplay.classList.remove("error"); renderLive(); e.preventDefault(); }
  else if (k === "Escape") { state.expr = ""; resultDisplay.classList.remove("error"); renderLive(); e.preventDefault(); }
});

renderHistory();
renderLive();

/* =====================================================================
   TABS
   ===================================================================== */
const tabButtons = document.querySelectorAll(".tab-btn");
const panels = { calc: document.getElementById("calc-panel"), graph: document.getElementById("graph-panel") };
tabButtons.forEach(btn => {
  btn.addEventListener("click", () => {
    tabButtons.forEach(b => { b.classList.remove("active"); b.setAttribute("aria-selected", "false"); });
    btn.classList.add("active"); btn.setAttribute("aria-selected", "true");
    Object.values(panels).forEach(p => p.classList.remove("active"));
    panels[btn.dataset.tab].classList.add("active");
    if (btn.dataset.tab === "graph") { resizeCanvas(); drawGraph(); }
  });
});

/* =====================================================================
   THEME
   ===================================================================== */
const themeToggle = document.getElementById("themeToggle");
const iconMoon = document.getElementById("iconMoon");
const iconSun = document.getElementById("iconSun");

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  iconMoon.style.display = theme === "dark" ? "none" : "block";
  iconSun.style.display = theme === "dark" ? "block" : "none";
  localStorage.setItem("calc_theme", theme);
  if (typeof drawGraph === "function" && document.getElementById("graph-panel").classList.contains("active")) drawGraph();
}

const savedTheme = localStorage.getItem("calc_theme") ||
  (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
applyTheme(savedTheme);

themeToggle.addEventListener("click", () => {
  const cur = document.documentElement.getAttribute("data-theme");
  applyTheme(cur === "dark" ? "light" : "dark");
});

/* =====================================================================
   GRAPHING
   ===================================================================== */
const canvas = document.getElementById("graphCanvas");
const ctx = canvas.getContext("2d");
const coordReadout = document.getElementById("coordReadout");
const functionListEl = document.getElementById("functionList");

const FN_COLORS = ["#6c5ce7", "#00b894", "#e17055", "#0984e3", "#e84393", "#fdcb6e"];

const graph = {
  functions: [],
  nextId: 1,
  viewport: { xMin: -10, xMax: 10, yMin: -6, yMax: 6 },
  dragging: false,
  dragStart: null,
  dragViewport: null,
};

function addFunctionRow(expr = "") {
  const id = graph.nextId++;
  const color = FN_COLORS[(id - 1) % FN_COLORS.length];
  graph.functions.push({ id, expr, color, visible: true, error: false });
  renderFunctionList();
  drawGraph();
}

function removeFunctionRow(id) {
  graph.functions = graph.functions.filter(f => f.id !== id);
  renderFunctionList();
  drawGraph();
}

function renderFunctionList() {
  functionListEl.innerHTML = "";
  for (const f of graph.functions) {
    const row = document.createElement("div");
    row.className = "function-row" + (!f.visible ? " hidden-fn" : "") + (f.error ? " error-fn" : "");

    const swatch = document.createElement("div");
    swatch.className = "swatch";
    swatch.style.background = f.color;
    swatch.title = "Mostrar/ocultar";
    swatch.addEventListener("click", () => { f.visible = !f.visible; renderFunctionList(); drawGraph(); });

    const label = document.createElement("span");
    label.className = "fx-label";
    label.textContent = "y=";

    const input = document.createElement("input");
    input.type = "text";
    input.value = f.expr;
    input.placeholder = "sin(x)";
    input.spellcheck = false;
    input.addEventListener("input", () => { f.expr = input.value; drawGraph(); });

    const delBtn = document.createElement("button");
    delBtn.className = "row-btn";
    delBtn.textContent = "✕";
    delBtn.title = "Eliminar";
    delBtn.addEventListener("click", () => removeFunctionRow(f.id));

    row.appendChild(swatch);
    row.appendChild(label);
    row.appendChild(input);
    row.appendChild(delBtn);
    functionListEl.appendChild(row);
  }
}

document.getElementById("addFunction").addEventListener("click", () => addFunctionRow(""));
document.getElementById("resetView").addEventListener("click", () => {
  graph.viewport = { xMin: -10, xMax: 10, yMin: -6, yMax: 6 };
  drawGraph();
});

function resizeCanvas() {
  const wrap = canvas.parentElement;
  const rect = wrap.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // keep aspect: adjust yMin/yMax to match pixel aspect ratio
  const aspect = rect.height / rect.width;
  const xRange = graph.viewport.xMax - graph.viewport.xMin;
  const xMid = (graph.viewport.xMax + graph.viewport.xMin) / 2;
  const yMid = (graph.viewport.yMax + graph.viewport.yMin) / 2;
  const yRange = xRange * aspect;
  graph.viewport.yMin = yMid - yRange / 2;
  graph.viewport.yMax = yMid + yRange / 2;
  graph._cssW = rect.width;
  graph._cssH = rect.height;
}

function niceStep(range, targetTicks) {
  const raw = range / targetTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  let step;
  if (norm < 1.5) step = 1;
  else if (norm < 3) step = 2;
  else if (norm < 7) step = 5;
  else step = 10;
  return step * mag;
}

function worldToPx(x, y, vp, w, h) {
  const px = ((x - vp.xMin) / (vp.xMax - vp.xMin)) * w;
  const py = h - ((y - vp.yMin) / (vp.yMax - vp.yMin)) * h;
  return [px, py];
}
function pxToWorld(px, py, vp, w, h) {
  const x = vp.xMin + (px / w) * (vp.xMax - vp.xMin);
  const y = vp.yMin + ((h - py) / h) * (vp.yMax - vp.yMin);
  return [x, y];
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function drawGraph() {
  if (!canvas.isConnected) return;
  const w = graph._cssW || canvas.clientWidth;
  const h = graph._cssH || canvas.clientHeight;
  if (!w || !h) return;
  const vp = graph.viewport;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = cssVar("--canvas-bg") || "#fff";
  ctx.fillRect(0, 0, w, h);

  const gridColor = cssVar("--grid-line") || "rgba(0,0,0,0.07)";
  const axisColor = cssVar("--axis-line") || "rgba(0,0,0,0.35)";
  const textColor = cssVar("--text-dim") || "#888";

  // grid
  const xStep = niceStep(vp.xMax - vp.xMin, 10);
  const yStep = niceStep(vp.yMax - vp.yMin, 8);

  ctx.lineWidth = 1;
  ctx.strokeStyle = gridColor;
  ctx.font = "11px Consolas, monospace";
  ctx.fillStyle = textColor;

  ctx.beginPath();
  for (let x = Math.ceil(vp.xMin / xStep) * xStep; x <= vp.xMax; x += xStep) {
    const [px] = worldToPx(x, 0, vp, w, h);
    ctx.moveTo(px, 0); ctx.lineTo(px, h);
  }
  for (let y = Math.ceil(vp.yMin / yStep) * yStep; y <= vp.yMax; y += yStep) {
    const [, py] = worldToPx(0, y, vp, w, h);
    ctx.moveTo(0, py); ctx.lineTo(w, py);
  }
  ctx.stroke();

  // axes
  ctx.strokeStyle = axisColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const [ox, oy] = worldToPx(0, 0, vp, w, h);
  const axisX = Math.min(Math.max(oy, 0), h);
  const axisY = Math.min(Math.max(ox, 0), w);
  ctx.moveTo(0, axisX); ctx.lineTo(w, axisX);
  ctx.moveTo(axisY, 0); ctx.lineTo(axisY, h);
  ctx.stroke();

  // axis labels
  ctx.fillStyle = textColor;
  for (let x = Math.ceil(vp.xMin / xStep) * xStep; x <= vp.xMax; x += xStep) {
    if (Math.abs(x) < xStep / 1000) continue;
    const [px] = worldToPx(x, 0, vp, w, h);
    const labelY = Math.min(Math.max(axisX + 12, 12), h - 4);
    ctx.fillText(formatTick(x, xStep), px + 2, labelY);
  }
  for (let y = Math.ceil(vp.yMin / yStep) * yStep; y <= vp.yMax; y += yStep) {
    if (Math.abs(y) < yStep / 1000) continue;
    const [, py] = worldToPx(0, y, vp, w, h);
    const labelX = Math.min(Math.max(axisY + 4, 4), w - 30);
    ctx.fillText(formatTick(y, yStep), labelX, py - 2);
  }

  // functions
  for (const f of graph.functions) {
    if (!f.visible || !f.expr.trim()) { f.error = false; continue; }
    let ast;
    try { ast = parseExpression(f.expr); f.error = false; }
    catch (e) { f.error = true; continue; }

    ctx.strokeStyle = f.color;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    let started = false;
    let prevY = null;
    const samples = Math.max(200, Math.floor(w));
    for (let i = 0; i <= samples; i++) {
      const px = (i / samples) * w;
      const [x] = pxToWorld(px, 0, vp, w, h);
      let y;
      try { y = evalFloat(ast, { x }, false); } catch (e) { y = NaN; }
      if (!isFinite(y)) { started = false; prevY = null; continue; }
      const [, py] = worldToPx(x, y, vp, w, h);
      if (prevY !== null && Math.abs(py - prevY) > h * 1.5) { started = false; }
      if (!started) { ctx.moveTo(px, py); started = true; }
      else ctx.lineTo(px, py);
      prevY = py;
    }
    ctx.stroke();
  }
  renderFunctionList(); // refresh error styling
}

function formatTick(v, step) {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  let s = v.toFixed(Math.min(decimals, 6));
  s = s.replace(/\.?0+$/, "");
  return s === "" || s === "-" ? "0" : s;
}

// pan
canvas.addEventListener("mousedown", (e) => {
  graph.dragging = true;
  graph.dragStart = { x: e.clientX, y: e.clientY };
  graph.dragViewport = { ...graph.viewport };
});
window.addEventListener("mousemove", (e) => {
  if (graph.dragging) {
    const w = graph._cssW, h = graph._cssH;
    const dx = e.clientX - graph.dragStart.x;
    const dy = e.clientY - graph.dragStart.y;
    const vp0 = graph.dragViewport;
    const xRange = vp0.xMax - vp0.xMin;
    const yRange = vp0.yMax - vp0.yMin;
    const wx = (dx / w) * xRange;
    const wy = (dy / h) * yRange;
    graph.viewport.xMin = vp0.xMin - wx;
    graph.viewport.xMax = vp0.xMax - wx;
    graph.viewport.yMin = vp0.yMin + wy;
    graph.viewport.yMax = vp0.yMax + wy;
    drawGraph();
  }
  const rect = canvas.getBoundingClientRect();
  if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const [wx2, wy2] = pxToWorld(px, py, graph.viewport, graph._cssW, graph._cssH);
    coordReadout.textContent = `x = ${wx2.toFixed(3)}, y = ${wy2.toFixed(3)}`;
  }
});
window.addEventListener("mouseup", () => { graph.dragging = false; });

canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left, py = e.clientY - rect.top;
  const vp = graph.viewport;
  const [wx, wy] = pxToWorld(px, py, vp, graph._cssW, graph._cssH);
  const factor = e.deltaY > 0 ? 1.12 : 1 / 1.12;
  vp.xMin = wx + (vp.xMin - wx) * factor;
  vp.xMax = wx + (vp.xMax - wx) * factor;
  vp.yMin = wy + (vp.yMin - wy) * factor;
  vp.yMax = wy + (vp.yMax - wy) * factor;
  drawGraph();
}, { passive: false });

// touch pan
let lastTouch = null;
canvas.addEventListener("touchstart", (e) => {
  if (e.touches.length === 1) {
    lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
}, { passive: true });
canvas.addEventListener("touchmove", (e) => {
  if (e.touches.length === 1 && lastTouch) {
    const dx = e.touches[0].clientX - lastTouch.x;
    const dy = e.touches[0].clientY - lastTouch.y;
    const vp = graph.viewport;
    const w = graph._cssW, h = graph._cssH;
    const xRange = vp.xMax - vp.xMin, yRange = vp.yMax - vp.yMin;
    const wx = (dx / w) * xRange, wy = (dy / h) * yRange;
    vp.xMin -= wx; vp.xMax -= wx; vp.yMin += wy; vp.yMax += wy;
    lastTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    drawGraph();
  }
}, { passive: true });

window.addEventListener("resize", () => {
  if (document.getElementById("graph-panel").classList.contains("active")) {
    resizeCanvas();
    drawGraph();
  }
});

// initialize graph with a sample function
addFunctionRow("sin(x)");
addFunctionRow("x^2/4");
