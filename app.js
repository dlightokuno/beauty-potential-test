import { PoseLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { CONFIG } from "./config.js";
import { analyzeFront, analyzeSide, checkFront, checkSide, scoreAll } from "./posture.js";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";
const DEFAULT_HEIGHT = { female: 158, male: 171, none: 164 };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const state = { age: null, gender: null, height: null, front: null, side: null };

// ---------- 設定の反映 ----------
$$("[data-gym]").forEach((el) => (el.textContent = CONFIG.gymName));
$("#bookingBtn").href = CONFIG.bookingUrl;
$("#bookingBtn").textContent = CONFIG.bookingLabel;
$("#lineBtn").href = CONFIG.lineUrl;

// ---------- 画面遷移 ----------
function show(name) {
  $$(".screen").forEach((s) => s.classList.toggle("is-active", s.dataset.screen === name));
  window.scrollTo(0, 0);
}
document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (go) show(go.dataset.go);
  const act = e.target.closest("[data-action]");
  if (act?.dataset.action === "analyze") runAnalysis();
  if (act?.dataset.action === "restart") location.reload();
});

// ---------- プロフィール ----------
$("#profileForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const age = Number(f.get("age"));
  const gender = f.get("gender");
  const h = Number(f.get("height"));
  const err = $("#profileError");
  if (!age || age < 10 || age > 99) return showErr("年齢を入力してください（10〜99歳）");
  if (!gender) return showErr("性別を選んでください");
  if (h && (h < 120 || h > 210)) return showErr("身長は120〜210cmの範囲で入力してください");
  err.hidden = true;
  Object.assign(state, { age, gender, height: h || DEFAULT_HEIGHT[gender] });
  $$("[data-for]").forEach((li) => {
    li.classList.toggle("is-mine", li.dataset.for === gender);
    li.classList.toggle("is-dim", gender !== "none" && li.dataset.for !== gender);
  });
  show("guide");
  function showErr(msg) { err.textContent = msg; err.hidden = false; }
});

// ---------- モデル読み込み（最初に裏で開始） ----------
let modelPromise = null;
function loadModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const vision = await FilesetResolver.forVisionTasks(WASM);
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: "IMAGE",
        numPoses: 1,
      });
      try {
        return await PoseLandmarker.createFromOptions(vision, opts("GPU"));
      } catch {
        return await PoseLandmarker.createFromOptions(vision, opts("CPU"));
      }
    })();
    modelPromise.catch(() => (modelPromise = null));
  }
  return modelPromise;
}
loadModel().catch(() => {});

// ---------- 撮影・検出 ----------
$$(".capture").forEach((box) => {
  const kind = box.dataset.kind;
  const input = $("input[type=file]", box);
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    input.value = "";
    if (file) await handlePhoto(box, kind, file);
  });
});

async function handlePhoto(box, kind, file) {
  const status = $(".status", box);
  const next = $(".btn-next", box);
  const pickLabel = $(".pick-label", box);
  const preview = $(".preview", box);
  const setStatus = (msg, cls = "") => { status.textContent = msg; status.className = "status " + cls; };

  next.hidden = true;
  state[kind] = null;
  setStatus("写真を読み込んでいます…");
  try {
    const canvas = await fileToCanvas(file, 1280);
    setStatus("体の位置を検出しています…（初回は10秒ほどかかります）");
    const landmarker = await loadModel();
    const res = landmarker.detect(canvas);
    const raw = res.landmarks?.[0];
    preview.hidden = false;
    const view = $("canvas", preview);
    if (!raw) {
      drawPlain(view, canvas);
      setStatus("人物を見つけられませんでした。全身がはっきり写った写真で撮り直してください。", "is-error");
      pickLabel.textContent = "撮り直す";
      return;
    }
    const lm = raw.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height, v: p.visibility ?? 1 }));
    const check = kind === "front" ? checkFront(lm, canvas.width, canvas.height) : checkSide(lm, canvas.width, canvas.height);
    const data = kind === "front" ? analyzeFront(lm, state.height) : analyzeSide(lm, state.height);
    drawOverlay(view, canvas, lm, kind, data);
    pickLabel.textContent = "撮り直す";
    if (check.error) {
      setStatus(check.error, "is-error");
      return;
    }
    state[kind] = { canvas, lm, data };
    setStatus(check.warn || "検出できました。線が体の位置と合っていればOKです。", check.warn ? "is-warn" : "is-ok");
    next.hidden = false;
  } catch (err) {
    console.error(err);
    setStatus("うまく処理できませんでした。通信状況を確認して、もう一度お試しください。", "is-error");
  }
}

async function fileToCanvas(file, maxSide) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((ok, ng) => {
      img.onload = ok;
      img.onerror = () => ng(new Error("画像を読み込めませんでした"));
      img.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- 描画 ----------
const INK = "#2B2926", ACCENT = "#3F4A3C", WARN = "#B4442F", LIGHT = "rgba(251,249,245,.9)";

function drawPlain(view, src) {
  view.width = src.width; view.height = src.height;
  view.getContext("2d").drawImage(src, 0, 0);
}

function drawOverlay(view, src, lm, kind, data) {
  drawPlain(view, src);
  const ctx = view.getContext("2d");
  const u = Math.max(src.width, src.height) / 400; // 線の太さの基準
  const dot = (p, color = WARN) => {
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.2 * u, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 1.2 * u; ctx.strokeStyle = LIGHT; ctx.stroke();
  };
  const line = (a, b, color, w = 1.6, dash = []) => {
    ctx.save(); ctx.setLineDash(dash.map((d) => d * u));
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.lineWidth = (w + 1.6) * u; ctx.strokeStyle = LIGHT; ctx.stroke();
    ctx.lineWidth = w * u; ctx.strokeStyle = color; ctx.stroke();
    ctx.restore();
  };

  if (kind === "front") {
    const W = src.width;
    // 水平の基準線
    for (const y of [data.pts.shoulderMid.y, data.pts.hipMid.y]) {
      line({ x: W * 0.05, y }, { x: W * 0.95, y }, ACCENT, 1, [4, 4]);
    }
    // 体の中心の基準線（足元から垂直）
    const base = data.pts.ankleMid;
    line({ x: base.x, y: base.y }, { x: base.x, y: data.pts.earMid.y - 30 * u }, ACCENT, 1.4, [6, 4]);
    // 実際のライン
    line(lm[7], lm[8], WARN, 2.2);
    line(lm[11], lm[12], WARN, 2.2);
    line(lm[23], lm[24], WARN, 2.2);
    line(data.pts.ankleMid, data.pts.shoulderMid, WARN, 1.4);
    [7, 8, 11, 12, 23, 24, 25, 26, 27, 28].forEach((i) => dot(lm[i]));
  } else {
    const p = data.pts;
    // 理想の重心線（くるぶしの少し前から垂直）
    const px = p.plumbX;
    line({ x: px, y: p.ankle.y + 10 * u }, { x: px, y: p.ear.y - 40 * u }, ACCENT, 1.6, [6, 4]);
    // 実際のライン
    const chain = [p.ear, p.shoulder, p.hip, p.knee, p.ankle];
    for (let i = 0; i < chain.length - 1; i++) line(chain[i], chain[i + 1], WARN, 2.2);
    chain.forEach((q) => dot(q));
  }
}

// ---------- 判定 ----------
async function runAnalysis() {
  if (!state.front || !state.side) return;
  show("loading");
  const items = [...state.front.data.items, ...state.side.data.items];
  const result = scoreAll(items, state.age);
  await new Promise((r) => setTimeout(r, 1800)); // 結果発表の“間”
  renderResult(result);
  show("result");
  countUp($("#ageNum"), state.age, result.postureAge, 1400);
}

function renderResult(r) {
  const diff = r.postureAge - state.age;
  const diffEl = $("#ageDiff");
  if (diff > 0) {
    diffEl.className = "diff is-older";
    diffEl.innerHTML = `実年齢 ${state.age}歳より <b>+${diff}</b>歳`;
  } else if (diff < 0) {
    diffEl.className = "diff is-younger";
    diffEl.innerHTML = `実年齢 ${state.age}歳より <b>${Math.abs(diff)}</b>歳 若い姿勢です`;
  } else {
    diffEl.className = "diff";
    diffEl.innerHTML = `実年齢 ${state.age}歳と <b>同じ</b>`;
  }
  $("#verdict").textContent = verdict(diff);

  $("#frontImg").src = $(".capture[data-kind=front] .preview canvas").toDataURL("image/jpeg", 0.85);
  $("#sideImg").src = $(".capture[data-kind=side] .preview canvas").toDataURL("image/jpeg", 0.85);

  const worst = r.items.filter((i) => i.level > 0).sort((a, b) => b.level - a.level || b.penalty - a.penalty).slice(0, 2);
  $("#worst").innerHTML = worst.length
    ? worst.map((i) => `
      <div class="worst-item">
        <h4>${i.title}</h4>
        <p class="measure">${i.headline}</p>
        <p>${i.advice}</p>
      </div>`).join("")
    : `<div class="worst-item"><p>大きく崩れている項目はありませんでした。今の体の使い方を、ぜひこのまま続けてください。</p></div>`;

  $("#items").innerHTML = r.items.map((i) => `
    <li>
      <div class="row">
        <span class="name"><span class="view">${i.view === "front" ? "正面" : "横"}</span>${i.title}</span>
        <span class="tag lv${i.level}">${["良好", "やや注意", "要注意"][i.level]}</span>
      </div>
      <p class="text">${i.text}</p>
      <div class="bar"><i class="lv${i.level}" style="width:${Math.max(4, Math.min(100, i.ratio * 100))}%"></i></div>
    </li>`).join("");
}

function verdict(diff) {
  if (diff <= 0) return "年齢以上に整った姿勢です。崩れやすいのはここから。いい状態を保つ体の使い方を覚えておくと安心です。";
  if (diff <= 5) return "崩れが少しずつ出始めています。癖が固まる前のいまが、一番戻しやすいタイミングです。";
  if (diff <= 10) return "立ち姿で年齢以上に見られやすい崩れ方です。毎日の座り方・立ち方の癖が、そのまま体に残っています。";
  return "体が「楽な崩れ方」を覚えてしまっている状態です。ストレッチだけでは戻りにくいので、早めのリセットをおすすめします。";
}

function countUp(el, from, to, ms) {
  const start = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - start) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
