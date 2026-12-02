import { PoseLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { CONFIG } from "./config.js";
import { classify, typeFigure } from "./types.js";
import { analyzeFront, analyzeSide, analyzeBack, checkFront, checkSide, checkBack, scoreAll } from "./posture.js";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";
const DEFAULT_HEIGHT = { female: 158, male: 171, none: 164 };

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const state = { age: null, gender: null, height: null, front: null, side: null, back: null };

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
  if (!act) return;
  const a = act.dataset.action;
  if (a === "analyze") runAnalysis();
  if (a === "restart") location.reload();
  if (a === "camera") openCamera(act.closest(".capture"));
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

// ---------- 写真を選ぶ ----------
$$(".capture").forEach((box) => {
  const input = $("input[type=file]", box);
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setStatus(box, "写真を読み込んでいます…");
    try {
      await processCanvas(box, await fileToCanvas(file, 1280));
    } catch (err) {
      console.error(err);
      setStatus(box, "写真を読み込めませんでした。別の写真でお試しください。", "is-error");
    }
  });
});

function setStatus(box, msg, cls = "") {
  const s = $(".status", box);
  s.textContent = msg;
  s.className = "status " + cls;
}

// ---------- カメラ（タイマー撮影） ----------
const cam = { box: null, stream: null, facing: "user", run: 0, seconds: loadSeconds() };
const camEl = $("#camera");
const video = $("#camVideo");
const countEl = $("#camCount");
const shutter = $("#camShutter");
const camMsg = $("#camMsg");

$("#camClose").addEventListener("click", closeCamera);
$("#camFlip").addEventListener("click", () => {
  cam.facing = cam.facing === "user" ? "environment" : "user";
  startStream();
});
shutter.addEventListener("click", shoot);

// タイマーの秒数（5秒／10秒）。選んだ秒数はこの端末に覚えておく
function loadSeconds() {
  try {
    const v = Number(localStorage.getItem("timerSeconds"));
    if (v === 5 || v === 10) return v;
  } catch {}
  return CONFIG.timerSeconds === 10 ? 10 : 5;
}
function setSeconds(sec) {
  cam.seconds = sec;
  $("#camSec").textContent = sec;
  $$(".cam-timer button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.sec) === sec)));
  try { localStorage.setItem("timerSeconds", String(sec)); } catch {}
}
$$(".cam-timer button").forEach((b) => b.addEventListener("click", () => setSeconds(Number(b.dataset.sec))));
setSeconds(cam.seconds);

// ---------- 水平器（スマホの傾きセンサー） ----------
// スマホが床に対してまっすぐ立っているか。左右の傾き(roll)と前後の傾き(pitch)を見る
const LEVEL_ROLL_MAX = 1.5; // 左右の傾きの許容（度）
// 前後の傾きの許容（度）。立てかけると10°前後は倒れるので、左右よりゆるめにする
// （前後の傾きは左右ほど測定結果に響かない）
const LEVEL_PITCH_MAX = 10;
const level = { sensor: null, roll: 0, pitch: 0, ok: false, timer: 0 };
const levelEl = $("#level");
const levelLine = $("#levelLine");
const levelBadge = $("#levelBadge");

function onOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
  // 画面から見た「真上」の向き（端末の座標で）
  const ux = -Math.sin(g) * Math.cos(b);
  const uy = Math.sin(b);
  const uz = Math.cos(g) * Math.cos(b);
  const roll = (Math.atan2(ux, uy) * 180) / Math.PI;
  const pitch = (Math.atan2(uz, Math.hypot(ux, uy)) * 180) / Math.PI;
  // 手ぶれで数字が暴れないよう、少しだけならす
  level.roll = level.sensor ? level.roll * 0.6 + roll * 0.4 : roll;
  level.pitch = level.sensor ? level.pitch * 0.6 + pitch * 0.4 : pitch;
  level.sensor = true;
  updateLevel();
}

// iPhone はセンサーの使用許可が必要。ボタンを押した直後に呼ぶこと
function startLevel() {
  level.sensor = null;
  updateLevel();
  const listen = () => {
    window.addEventListener("deviceorientation", onOrientation);
    clearTimeout(level.timer);
    level.timer = setTimeout(() => { if (level.sensor === null) { level.sensor = false; updateLevel(); } }, 1500);
  };
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === "function") {
    D.requestPermission()
      .then((r) => (r === "granted" ? listen() : ((level.sensor = false), updateLevel())))
      .catch(() => { level.sensor = false; updateLevel(); });
  } else if (D) {
    listen();
  } else {
    level.sensor = false;
    updateLevel();
  }
}

function stopLevel() {
  window.removeEventListener("deviceorientation", onOrientation);
  clearTimeout(level.timer);
}

function updateLevel() {
  const landscape = window.innerWidth > window.innerHeight;
  const r = Math.abs(level.roll), pt = Math.abs(level.pitch);
  let msg;
  if (landscape) {
    level.ok = false;
    msg = "スマホを縦向きにしてください";
  } else if (level.sensor === false) {
    level.ok = true; // センサーが使えない端末では止めない
    msg = "この端末では傾きを測れません。目で見てまっすぐ立ててください";
  } else if (level.sensor === null) {
    level.ok = false;
    msg = "傾きを確認しています…";
  } else if (r > LEVEL_ROLL_MAX) {
    level.ok = false;
    msg = "左右に傾いています。線が重なるように回してください";
  } else if (pt > LEVEL_PITCH_MAX) {
    level.ok = false;
    // pitch > 0：画面が空のほうを向いている（後ろに倒れている）
    msg = level.pitch > 0
      ? "画面が上を向いています。もう少しまっすぐ立ててください"
      : "画面が下を向いています。もう少しまっすぐ立ててください";
  } else {
    level.ok = true;
    msg = "水平OK";
  }
  levelLine.style.transform = `rotate(${level.sensor ? level.roll : 0}deg)`;
  levelEl.hidden = level.sensor === false;
  levelEl.classList.toggle("is-ok", level.ok);
  levelBadge.textContent = msg;
  // 左右・前後それぞれの角度も出す（どちらがずれているか分かるように）
  if (level.sensor === true && !landscape) {
    const sub = document.createElement("span");
    sub.className = "level-nums";
    const part = (label, v, max) => {
      const s = document.createElement("b");
      s.textContent = `${label} ${v.toFixed(1)}°`;
      s.className = v <= max ? "ok" : "ng";
      return s;
    };
    sub.append(part("左右", r, LEVEL_ROLL_MAX), part("前後", pt, LEVEL_PITCH_MAX));
    levelBadge.append(sub);
  }
  levelBadge.classList.toggle("is-ok", level.ok && level.sensor === true);
  if (!camEl.classList.contains("is-counting")) {
    shutter.disabled = !level.ok;
    shutter.classList.toggle("is-ng", !level.ok);
  }
}
window.addEventListener("resize", updateLevel);

async function openCamera(box) {
  startLevel(); // 先に呼ぶ（iPhoneの許可ダイアログはタップ直後でないと出ない）
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus(box, "このブラウザではカメラを起動できません。「写真を選ぶ」から撮影してください。", "is-error");
    return;
  }
  cam.box = box;
  $("#camTitle").textContent = box.dataset.title;
  camEl.hidden = false;
  document.body.classList.add("cam-open");
  resetShutter();
  await startStream();
}

async function startStream() {
  stopStream();
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: cam.facing, width: { ideal: 1920 }, height: { ideal: 1920 } },
      audio: false,
    });
    video.srcObject = cam.stream;
    video.classList.toggle("is-mirror", cam.facing === "user");
    await video.play();
    fitGuide();
  } catch (err) {
    console.error(err);
    const box = cam.box;
    closeCamera();
    setStatus(box, "カメラを起動できませんでした。カメラの使用を許可するか、「写真を選ぶ」から撮影してください。", "is-error");
  }
}

// ガイド線を、実際に映っている映像の範囲に合わせる
function fitGuide() {
  const g = $("#camGuide");
  const vw = video.videoWidth, vh = video.videoHeight;
  const bw = video.clientWidth, bh = video.clientHeight;
  if (!vw || !bw) return;
  const k = Math.min(bw / vw, bh / vh);
  const w = vw * k, h = vh * k;
  Object.assign(g.style, { left: `${(bw - w) / 2}px`, top: `${(bh - h) / 2}px`, width: `${w}px`, height: `${h}px` });
}
video.addEventListener("loadedmetadata", fitGuide);
window.addEventListener("resize", fitGuide);

function stopStream() {
  cam.stream?.getTracks().forEach((t) => t.stop());
  cam.stream = null;
}

function closeCamera() {
  cam.run++; // 進行中のカウントダウンを止める
  stopStream();
  stopLevel();
  video.srcObject = null;
  camEl.hidden = true;
  document.body.classList.remove("cam-open");
  countEl.textContent = "";
}

function resetShutter(msg = "頭からつま先まで、上下の点線の間に入るように置いてください") {
  camEl.classList.remove("is-counting");
  camMsg.textContent = msg;
  updateLevel();
}

async function shoot() {
  if (!cam.stream || !level.ok) return;
  const run = ++cam.run;
  shutter.disabled = true;
  camEl.classList.add("is-counting");
  camMsg.textContent = "力を抜いて、いつも通りに立ってください";
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = AC ? new AC() : null;
  for (let n = cam.seconds; n >= 1; n--) {
    if (run !== cam.run) return ac?.close();
    countEl.textContent = n;
    beep(ac, 880, 0.12);
    await wait(1000);
  }
  if (run !== cam.run) return ac?.close();
  countEl.textContent = "";
  // 撮る瞬間にもう一度、水平かどうかを確かめる
  if (!level.ok) {
    beep(ac, 330, 0.5);
    setTimeout(() => ac?.close(), 700);
    resetShutter("撮る瞬間にスマホが傾いていました。水平を合わせて、もう一度押してください");
    return;
  }
  beep(ac, 1320, 0.3);
  camEl.classList.add("is-flash");
  setTimeout(() => camEl.classList.remove("is-flash"), 250);

  const full = document.createElement("canvas");
  full.width = video.videoWidth;
  full.height = video.videoHeight;
  full.getContext("2d").drawImage(video, 0, 0);
  setTimeout(() => ac?.close(), 400);

  const box = cam.box;
  await wait(250);
  closeCamera();
  setStatus(box, "撮影しました。体の位置を確認しています…");
  await processCanvas(box, downscale(full, 1280));
}

function beep(ac, freq, sec) {
  if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.25, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + sec);
  o.connect(g).connect(ac.destination);
  o.start();
  o.stop(ac.currentTime + sec);
}

// ---------- 検出 ----------
const CHECKS = { front: checkFront, side: checkSide, back: checkBack };
const ANALYZE = { front: analyzeFront, side: analyzeSide, back: analyzeBack };

async function processCanvas(box, canvas) {
  const kind = box.dataset.kind;
  const next = $(".btn-next", box);
  const preview = $(".preview", box);
  next.hidden = true;
  state[kind] = null;
  try {
    setStatus(box, "体の位置を検出しています…（初回は10秒ほどかかります）");
    const landmarker = await loadModel();
    const raw = landmarker.detect(canvas).landmarks?.[0];
    preview.hidden = false;
    const view = $("canvas", preview);
    $$(".retake-label", box).forEach((el) => (el.textContent = el.dataset.retake));
    if (!raw) {
      drawPlain(view, canvas);
      setStatus(box, "人物を見つけられませんでした。全身がはっきり写るように撮り直してください。", "is-error");
      return;
    }
    const lm = raw.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height, v: p.visibility ?? 1 }));
    const check = CHECKS[kind](lm, canvas.width, canvas.height);
    const data = ANALYZE[kind](lm, state.height);
    drawOverlay(view, canvas, lm, kind, data);
    if (check.error) {
      setStatus(box, check.error, "is-error");
      return;
    }
    state[kind] = { canvas, lm, data };
    setStatus(box, check.warn || "検出できました。線が体の位置と合っていればOKです。", check.warn ? "is-warn" : "is-ok");
    next.hidden = false;
  } catch (err) {
    console.error(err);
    setStatus(box, "うまく処理できませんでした。通信状況を確認して、もう一度お試しください。", "is-error");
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
    return downscale(img, maxSide, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function downscale(src, maxSide, w = src.width, h = src.height) {
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c;
}

// ---------- 描画 ----------
const ACCENT = "#3F4A3C", WARN = "#B4442F", LIGHT = "rgba(251,249,245,.9)";

function drawPlain(view, src) {
  view.width = src.width; view.height = src.height;
  view.getContext("2d").drawImage(src, 0, 0);
}

function drawOverlay(view, src, lm, kind, data) {
  drawPlain(view, src);
  const ctx = view.getContext("2d");
  const u = Math.max(src.width, src.height) / 400; // 線の太さの基準
  const W = src.width;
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
  const p = data.pts;

  if (kind === "front" || kind === "back") {
    for (const y of [p.shoulderMid.y, p.hipMid.y]) {
      line({ x: W * 0.05, y }, { x: W * 0.95, y }, ACCENT, 1, [4, 4]);
    }
    // 垂直の基準線（正面：足元の中心から／後ろ：骨盤の中心から）
    if (kind === "front") {
      line(p.ankleMid, { x: p.ankleMid.x, y: p.earMid.y - 30 * u }, ACCENT, 1.4, [6, 4]);
    } else {
      line({ x: p.hipMid.x, y: p.hipMid.y + 40 * u }, { x: p.hipMid.x, y: p.shoulderMid.y - 60 * u }, ACCENT, 1.4, [6, 4]);
    }
    if (kind === "front") line(lm[7], lm[8], WARN, 2.2);
    line(lm[11], lm[12], WARN, 2.2);
    line(lm[23], lm[24], WARN, 2.2);
    if (kind === "front") line(p.ankleMid, p.shoulderMid, WARN, 1.4);
    else line(p.hipMid, p.shoulderMid, WARN, 2.2); // 背骨のライン
    const ids = kind === "front" ? [7, 8, 11, 12, 23, 24, 25, 26, 27, 28] : [11, 12, 23, 24, 25, 26, 27, 28];
    ids.forEach((i) => dot(lm[i]));
    if (kind === "back") { dot(p.shoulderMid); dot(p.hipMid); }
  } else {
    // 理想の重心線（くるぶしの少し前から垂直）
    line({ x: p.plumbX, y: p.ankle.y + 10 * u }, { x: p.plumbX, y: p.ear.y - 40 * u }, ACCENT, 1.6, [6, 4]);
    const chain = [p.ear, p.shoulder, p.hip, p.knee, p.ankle];
    for (let i = 0; i < chain.length - 1; i++) line(chain[i], chain[i + 1], WARN, 2.2);
    chain.forEach((q) => dot(q));
  }
}

// ---------- 判定 ----------
async function runAnalysis() {
  if (!state.front || !state.side || !state.back) return;
  show("loading");
  const back = state.back.data;
  // 肩・骨盤の左右差は、正面と後ろの両方から測って平均する
  const front = analyzeFront(state.front.lm, state.height, back);
  const items = [...front.items, ...back.items, ...state.side.data.items];
  const result = scoreAll(items, state.age);
  await wait(1800); // 結果発表の“間”
  renderResult(result);
  show("result");
  countUp($("#ageNum"), state.age, result.postureAge, 1400);
}

const VIEW_LABEL = { front: "正面", side: "横", back: "後ろ" };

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

  const t = classify(r.items);
  $("#ptypeFig").innerHTML = typeFigure(t.id);
  $("#ptypeName").textContent = t.name;
  $("#ptypeCatch").textContent = t.catch;
  $("#ptypeLook").textContent = t.look;
  $("#ptypeTrouble").textContent = t.trouble;
  $("#ptypeHabit").textContent = t.habit;
  $("#ptypePoint").textContent = t.point;
  $("#ptypeNote").textContent = t.note;
  $("#ptypeNote").hidden = !t.note;

  for (const k of ["front", "side", "back"]) {
    $(`#${k}Img`).src = $(`.capture[data-kind=${k}] .preview canvas`).toDataURL("image/jpeg", 0.85);
  }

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
        <span class="name"><span class="view">${VIEW_LABEL[i.view]}</span>${i.title}</span>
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
