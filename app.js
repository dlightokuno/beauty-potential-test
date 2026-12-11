import { CONFIG } from "./config.js?v=4";
import { classify, typeFigure } from "./types.js";
import { buildCard, toBlob } from "./save.js?v=4";
import { pickTips, SHORT_NAME } from "./tips.js";
import { startPhraseBreaks } from "./phrase.js";
import { analyzeFront, analyzeSide, analyzeBack, checkFront, checkSide, checkBack, scoreAll, pickSide } from "./posture.js";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task";
const DEFAULT_HEIGHT = { female: 158, male: 171, none: 164 };

// 日本語を文節の切れ目でだけ改行する（あとから書き換わる文字にも効く）
startPhraseBreaks();

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const state = { age: null, gender: null, height: null, front: null, side: null, back: null };

// ---------- 設定の反映 ----------
// テストの名前と最初の説明文（設定にあれば差し替える。なければ index.html のまま）
const APP_NAME = CONFIG.appName || "ビューティポテンシャルテスト";
const WORDMARK = CONFIG.wordmark || "Beauty Potential Test";
const WORDS = {
  potentialTitle: "ビューティポテンシャル",
  tipsTitle: "もっと綺麗になる3つのコツ",
  tipsKeepTitle: "この美しさをキープする3つのコツ",
  keepWord: "美しさ",
  ...CONFIG.words,
};
$("#potential .sec-title").textContent = WORDS.potentialTitle;
document.title = APP_NAME;
if (CONFIG.appTitleHtml) $(".intro-title").innerHTML = CONFIG.appTitleHtml;
if (CONFIG.wordmark) $(".wordmark").textContent = CONFIG.wordmark;
if (CONFIG.introLead) $(".intro-lead").innerHTML = CONFIG.introLead;
if (CONFIG.description) $('meta[name="description"]').content = CONFIG.description;
$("#cardImg").alt = `${APP_NAME}の結果`;
$$("[data-gym]").forEach((el) => (el.textContent = CONFIG.gymName));
$("#bookingBtn").href = CONFIG.bookingUrl;
$("#bookingBtn").textContent = CONFIG.bookingLabel;
$("#lineBtn").href = CONFIG.lineUrl;
$("#lineBtn").hidden = CONFIG.lineUrl === CONFIG.bookingUrl;
$(".cta-title").textContent = CONFIG.ctaTitle;
$(".cta-lead").textContent = CONFIG.ctaLead.replaceAll("{name}", CONFIG.gymName);
$(".save-note").textContent = CONFIG.saveNote;

// ---------- 画面遷移 ----------
function show(name) {
  $$(".screen").forEach((s) => s.classList.toggle("is-active", s.dataset.screen === name));
  document.body.dataset.screen = name;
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
  if (a === "save") openSave();
  if (a === "close-save") closeSave();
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
      // AIの部品は後から読み込む（画面の操作を先に使えるようにするため）
      const { PoseLandmarker, FilesetResolver } = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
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
      const hi = await fileToCanvas(file, 2400);
      await processCanvas(box, downscale(hi, 1280), hi);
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

// タイマーの秒数（0秒＝人に撮ってもらうとき／5秒／10秒）。選んだ秒数はこの端末に覚えておく
function loadSeconds() {
  try {
    const v = Number(localStorage.getItem("timerSeconds"));
    if ([0, 5, 10].includes(v) && localStorage.getItem("timerSeconds") !== null) return v;
  } catch {}
  return [0, 5, 10].includes(CONFIG.timerSeconds) ? CONFIG.timerSeconds : 5;
}
function setSeconds(sec) {
  cam.seconds = sec;
  $("#camShotLabel").textContent = sec ? `撮影（${sec}秒後）` : "撮影する";
  $$(".cam-timer button, .timer-pick button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.sec) === sec)));
  $$(".tp-hint").forEach((el) => (el.textContent = sec
    ? `「撮影」を押して${sec}秒後に撮れます。ひとりで撮るときに。`
    : "「撮影」を押すとすぐ撮れます。人に撮ってもらうときに。"));
  try { localStorage.setItem("timerSeconds", String(sec)); } catch {}
}
$$(".cam-timer button, .timer-pick button").forEach((b) => b.addEventListener("click", () => setSeconds(Number(b.dataset.sec))));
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
  await processCanvas(box, downscale(full, 1280), full);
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

// canvas：表示・計算用（長辺1280px）／ hi：高解像度の元画像（頭と肩の再測定に使う）
async function processCanvas(box, canvas, hi = canvas) {
  const kind = box.dataset.kind;
  const next = $(".btn-next", box);
  const preview = $(".preview", box);
  const editBtn = $(".edit-toggle", box);
  next.hidden = true;
  editBtn.hidden = true;
  box.classList.remove("is-editing");
  state[kind] = null;
  try {
    setStatus(box, "体の位置を検出しています…（初回は20秒ほどかかります）");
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
    let lm = raw.map((p) => ({ x: p.x * canvas.width, y: p.y * canvas.height, v: p.visibility ?? 1 }));
    lm = refineUpper(landmarker, canvas, hi, lm);
    const check = CHECKS[kind](lm, canvas.width, canvas.height);
    const data = ANALYZE[kind](lm, state.height);
    drawOverlay(view, canvas, lm, kind, data);
    if (check.error) {
      setStatus(box, check.error, "is-error");
      return;
    }
    state[kind] = { canvas, lm, data, edit: false, active: null };
    setStatus(box, check.warn || "検出できました。点が体の位置と合っていればOKです。", check.warn ? "is-warn" : "is-ok");
    editBtn.hidden = false;
    editBtn.textContent = "点がずれていたら、指で動かして直す";
    next.hidden = false;
  } catch (err) {
    console.error(err);
    setStatus(box, "うまく処理できませんでした。通信状況を確認して、もう一度お試しください。", "is-error");
  }
}

// 頭〜骨盤のあたりだけを高解像度で切り出して、もう一度測る。
// 体が大きく写るので、耳・肩・顔の位置がより細かく取れる。
const UPPER_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
function refineUpper(landmarker, canvas, hi, lm) {
  try {
    const k = hi.width / canvas.width; // canvas座標 → hi座標
    const earY = Math.min(lm[7].y, lm[8].y);
    const shY = (lm[11].y + lm[12].y) / 2;
    const hipY = (lm[23].y + lm[24].y) / 2;
    const ankY = (lm[27].y + lm[28].y) / 2;
    const unit = Math.max(10, shY - earY); // 耳〜肩の高さ
    const xs = [0, 7, 8, 11, 12, 23, 24].map((i) => lm[i].x);
    const top = Math.max(0, earY - unit * 1.8);
    const bottom = Math.min(canvas.height, hipY + unit * 0.6);
    const h = bottom - top;
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const w = Math.min(canvas.width, Math.max(Math.max(...xs) - Math.min(...xs) + unit * 3, h * 0.8));
    const left = Math.max(0, Math.min(canvas.width - w, cx - w / 2));
    const scale = Math.min(4, 1280 / (Math.max(w, h) * k)); // 切り出しを長辺1280pxに
    const c = document.createElement("canvas");
    c.width = Math.round(w * k * scale);
    c.height = Math.round(h * k * scale);
    c.getContext("2d").drawImage(hi, left * k, top * k, w * k, h * k, 0, 0, c.width, c.height);
    const raw = landmarker.detect(c).landmarks?.[0];
    if (!raw) return lm;
    const limit = (ankY - earY) * 0.05; // 体の高さの5%以上ずれた点は、取り違えとみなして使わない
    const out = lm.slice();
    for (const i of UPPER_IDS) {
      const p = raw[i];
      if ((p.visibility ?? 1) < 0.5) continue;
      const q = { x: left + p.x * w, y: top + p.y * h, v: Math.max(lm[i].v, p.visibility ?? 1) };
      if (Math.hypot(q.x - lm[i].x, q.y - lm[i].y) > limit) continue;
      out[i] = q;
    }
    return out;
  } catch (err) {
    console.warn("refine skipped", err);
    return lm;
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

// ---------- 点の手直し ----------
const EDIT_IDS = {
  front: () => [7, 8, 11, 12, 23, 24, 25, 26, 27, 28],
  back: () => [11, 12, 23, 24, 25, 26, 27, 28],
  side: (lm) => { const s = pickSide(lm); return [s.ear, s.sh, s.hip, s.knee, s.ank]; },
};
const POINT_LABEL = { 7: "耳", 8: "耳", 11: "肩", 12: "肩", 23: "骨盤", 24: "骨盤", 25: "膝", 26: "膝", 27: "くるぶし", 28: "くるぶし" };
const EDIT_HELP = "点を指で押さえて、正しい位置まで動かしてください。耳＝耳の穴のあたり、肩＝肩の骨の出っぱり、骨盤＝腰の横の骨、くるぶし＝外くるぶし。";
const loupe = $("#loupe");

function renderPreview(kind) {
  const s = state[kind];
  const view = $(`.capture[data-kind=${kind}] .preview canvas`);
  drawOverlay(view, s.canvas, s.lm, kind, s.data, { edit: s.edit, active: s.active });
}

// 画面上の指の位置 → 写真上の座標（object-fit: contain の余白も考える）
function toImage(view, e) {
  const r = view.getBoundingClientRect();
  const k = Math.max(view.width / r.width, view.height / r.height);
  const ox = (r.width - view.width / k) / 2, oy = (r.height - view.height / k) / 2;
  return { x: (e.clientX - r.left - ox) * k, y: (e.clientY - r.top - oy) * k, k };
}

function showLoupe(view, e, s, i) {
  const SIZE = 132, ZOOM = 3.2;
  loupe.hidden = false;
  let top = e.clientY - SIZE - 56;
  if (top < 8) top = e.clientY + 56;
  const left = Math.min(window.innerWidth - SIZE - 8, Math.max(8, e.clientX - SIZE / 2));
  Object.assign(loupe.style, { left: `${left}px`, top: `${top}px`, width: `${SIZE}px`, height: `${SIZE}px` });
  const ctx = loupe.getContext("2d");
  const k = toImage(view, e).k || 1; // 画面1pxが写真の何pxか
  const src = (SIZE / ZOOM) * k; // 写真上で切り出す幅
  const p = s.lm[i];
  ctx.fillStyle = "#1E0F19";
  ctx.fillRect(0, 0, loupe.width, loupe.height);
  ctx.drawImage(s.canvas, p.x - src / 2, p.y - src / 2, src, src, 0, 0, loupe.width, loupe.height);
  const c = loupe.width / 2;
  ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(c, 0); ctx.lineTo(c, c - 12); ctx.moveTo(c, c + 12); ctx.lineTo(c, loupe.height);
  ctx.moveTo(0, c); ctx.lineTo(c - 12, c); ctx.moveTo(c + 12, c); ctx.lineTo(loupe.width, c); ctx.stroke();
  ctx.strokeStyle = "#A84F5A"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(c, c, 7, 0, Math.PI * 2); ctx.stroke();
}

$$(".capture").forEach((box) => {
  const kind = box.dataset.kind;
  const view = $(".preview canvas", box);
  const btn = $(".edit-toggle", box);
  btn.addEventListener("click", () => {
    const s = state[kind];
    if (!s) return;
    s.edit = !s.edit;
    box.classList.toggle("is-editing", s.edit);
    btn.textContent = s.edit ? "直し終わった" : "点がずれていたら、指で動かして直す";
    if (s.edit) setStatus(box, EDIT_HELP);
    else setStatus(box, "点の位置を直しました。この位置で計算します。", "is-ok");
    renderPreview(kind);
  });

  let drag = null;
  view.addEventListener("pointerdown", (e) => {
    const s = state[kind];
    if (!s?.edit) return;
    const pt = toImage(view, e);
    let best = null, bestD = 40 * pt.k; // 指から40px以内の点をつかむ
    for (const i of EDIT_IDS[kind](s.lm)) {
      const d = Math.hypot(s.lm[i].x - pt.x, s.lm[i].y - pt.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best == null) return;
    e.preventDefault();
    view.setPointerCapture(e.pointerId);
    drag = { i: best, dx: s.lm[best].x - pt.x, dy: s.lm[best].y - pt.y };
    s.active = best;
    renderPreview(kind);
    showLoupe(view, e, s, best);
  });
  view.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const s = state[kind];
    const pt = toImage(view, e);
    const x = Math.min(view.width, Math.max(0, pt.x + drag.dx));
    const y = Math.min(view.height, Math.max(0, pt.y + drag.dy));
    s.lm[drag.i] = { ...s.lm[drag.i], x, y };
    s.data = ANALYZE[kind](s.lm, state.height);
    renderPreview(kind);
    showLoupe(view, e, s, drag.i);
  });
  const end = () => {
    if (!drag) return;
    drag = null;
    state[kind].active = null;
    loupe.hidden = true;
    renderPreview(kind);
  };
  view.addEventListener("pointerup", end);
  view.addEventListener("pointercancel", end);
});

// ---------- 描画 ----------
const ACCENT = "#4F7A68", WARN = "#A84F5A", LIGHT = "rgba(255,252,253,.9)";

function drawPlain(view, src) {
  view.width = src.width; view.height = src.height;
  view.getContext("2d").drawImage(src, 0, 0);
}

function drawOverlay(view, src, lm, kind, data, opt = {}) {
  drawPlain(view, src);
  const ctx = view.getContext("2d");
  const u = Math.max(src.width, src.height) / 400; // 線の太さの基準
  const W = src.width;
  const dot = (p, color = WARN, r = 3.2) => {
    ctx.beginPath(); ctx.arc(p.x, p.y, r * u, 0, Math.PI * 2);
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
    if (!opt.edit) {
      EDIT_IDS[kind](lm).forEach((i) => dot(lm[i]));
      if (kind === "back") { dot(p.shoulderMid); dot(p.hipMid); }
    }
  } else {
    // 理想の重心線（くるぶしの少し前から垂直）
    line({ x: p.plumbX, y: p.ankle.y + 10 * u }, { x: p.plumbX, y: p.ear.y - 40 * u }, ACCENT, 1.6, [6, 4]);
    const chain = [p.ear, p.shoulder, p.hip, p.knee, p.ankle];
    for (let i = 0; i < chain.length - 1; i++) line(chain[i], chain[i + 1], WARN, 2.2);
    if (!opt.edit) chain.forEach((q) => dot(q));
  }

  // 手直しモード：つかめる点を大きく、名前つきで出す
  if (opt.edit) {
    ctx.font = `500 ${Math.round(9 * u)}px "Zen Kaku Gothic New", sans-serif`;
    ctx.textBaseline = "middle";
    for (const i of EDIT_IDS[kind](lm)) {
      const q = lm[i];
      const on = opt.active === i;
      ctx.beginPath(); ctx.arc(q.x, q.y, (on ? 9 : 7) * u, 0, Math.PI * 2);
      ctx.fillStyle = on ? "rgba(184,67,79,.25)" : "rgba(255,252,253,.35)"; ctx.fill();
      ctx.lineWidth = 1.6 * u; ctx.strokeStyle = WARN; ctx.stroke();
      dot(q, WARN, 2.2);
      const label = POINT_LABEL[i];
      const tx = q.x + 11 * u, tw = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(30,15,25,.72)"; ctx.fillRect(tx - 3 * u, q.y - 6.5 * u, tw + 6 * u, 13 * u);
      ctx.fillStyle = "#FFFCFD"; ctx.fillText(label, tx, q.y);
    }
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
  state.result = r;
  state.type = t;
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

  renderPotential(r);
  renderPalette(r.items);
  renderTips(r.items);
}

// ---------- ビューティポテンシャル（整えたら何歳の姿勢になるか） ----------
function potentialOf(r) {
  const goal = state.age - 3; // すべて「良好」になったときの姿勢年齢（posture.js の計算と同じ）
  return { now: r.postureAge, goal: Math.min(goal, r.postureAge), gain: Math.max(0, r.postureAge - goal) };
}

function renderPotential(r) {
  const p = potentialOf(r);
  const box = $("#potential");
  $("#potNow").innerHTML = `${p.now}<small>歳</small>`;
  $("#potGoal").innerHTML = `${p.goal}<small>歳</small>`;
  $("#potLead").innerHTML = p.gain > 0
    ? `姿勢を整えると、姿勢年齢は <b>${p.goal}歳</b> まで若返る見込みです。あなたの伸びしろは <b>${p.gain}歳ぶん</b>。`
    : `いまの姿勢は、すでに理想に近い状態です。この${WORDS.keepWord}を<b>キープ</b>していきましょう。`;
  box.classList.remove("is-on");
  requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add("is-on")));
}

// ---------- 9か所のパレット ----------
const LEVEL_LABEL = ["良好", "やや注意", "要注意"];

function measureOf(it) {
  const m = /<b>([\d.]+)<\/b>\s*(cm|°)/.exec(it.headline || "");
  return m ? { v: m[1], u: m[2] } : { v: "-", u: "" };
}

// 上から 頭 → 肩 → 背中 → 骨盤 → 脚 の順に並べる
const PAN_ORDER = ["head", "headTilt", "shoulder", "trunk", "spine", "shift", "pelvis", "pelvisTilt", "knee"];

function renderPalette(items) {
  const pal = $("#palette");
  const list = PAN_ORDER.map((k) => items.find((i) => i.key === k)).filter(Boolean);
  const first = [...list].sort((a, b) => b.penalty - a.penalty)[0];
  pal.classList.remove("is-filled");
  pal.innerHTML = list.map((it) => {
    const m = measureOf(it);
    return `<button type="button" class="pan lv${it.level}" role="tab" data-key="${it.key}" aria-selected="false" aria-controls="panDetail">
      <span class="pan-name">${SHORT_NAME[it.key]}</span>
      <span class="pan-val">${m.v}${m.u === "°" ? "°" : `<small>${m.u}</small>`}</span>
      <span class="pan-lv">${LEVEL_LABEL[it.level]}</span>
    </button>`;
  }).join("");
  const select = (key) => {
    const it = list.find((i) => i.key === key);
    $$(".pan", pal).forEach((b) => b.setAttribute("aria-selected", String(b.dataset.key === key)));
    $("#panDetail").innerHTML = `
      <h3>${it.title}<span class="tag lv${it.level}">${LEVEL_LABEL[it.level]}</span></h3>
      <p class="measure">${it.headline}</p>
      <p class="txt">${it.text}</p>
      ${it.level > 0 ? `<p class="txt">${it.advice}</p>` : ""}`;
  };
  pal.onclick = (e) => {
    const b = e.target.closest(".pan");
    if (b) select(b.dataset.key);
  };
  if (first) select(first.key);
  // 結果が出たら、パンに色が順番にのっていく
  $$(".pan", pal).forEach((b, i) => (b.style.transitionDelay = `${0.4 + i * 0.09}s`));
  requestAnimationFrame(() => requestAnimationFrame(() => pal.classList.add("is-filled")));
}

// ---------- もっと綺麗になる3つのコツ ----------
// 一覧はカードだけ。タップすると、背景が薄くなって説明と写真が前に出る
function renderTips(items) {
  const t = pickTips(items);
  state.tips = t;
  $("#tipsTitle").textContent = t.keep ? WORDS.tipsKeepTitle : WORDS.tipsTitle;
  $("#tipsLead").textContent = t.keep
    ? "大きな崩れはありませんでした。年齢とともに崩れやすい場所を、いまのうちから整えておきましょう。タップすると、やり方を写真で見られます。"
    : "伸びしろの大きい順に並べました。どれも1日数分、おうちでできます。タップすると、やり方を写真で見られます。";
  $("#tips").innerHTML = t.list.map((x, i) => `
    <li class="tip">
      <button type="button" class="tip-open" data-i="${i}" aria-haspopup="dialog">
        <span class="tip-head">
          ${x.title ? `<span class="tip-for">${x.title}を整えると</span>` : !t.keep ? `<span class="tip-for">これからの予防に</span>` : ""}
          <span class="tip-benefit">${x.benefit}</span>
          ${x.years ? `<span class="tip-years">姿勢年齢 <b>−${x.years}</b>歳の見込み</span>` : ""}
        </span>
        <span class="tip-foot"><span class="tip-care">${x.care}</span><span class="tip-more">やり方を見る</span></span>
      </button>
    </li>`).join("");
}

const tipDialog = $("#tipDialog");
function openTip(i) {
  const x = state.tips.list[i];
  $("#tipDlgBody").innerHTML = `
    <button type="button" class="tdlg-x" data-close aria-label="閉じる"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg></button>
    <figure class="tdlg-photo"><img src="img/tips/${x.key}.jpg?v=1" width="960" height="720" alt="${x.care}をしているところ"></figure>
    <div class="tdlg-text">
      <p class="tdlg-num" aria-hidden="true">0${i + 1}</p>
      <h3 class="tdlg-care" id="tipDlgTitle">${x.care}</h3>
      <p class="tdlg-benefit">${x.benefit}</p>
      ${x.years ? `<p class="tip-years">姿勢年齢 <b>−${x.years}</b>歳の見込み</p>` : ""}
      <ol class="tip-steps">${x.steps.map((s) => `<li>${s}</li>`).join("")}</ol>
      <dl class="tip-meta"><dt>頻度</dt><dd>${x.freq}</dd><dt>ふだん</dt><dd>${x.habit}</dd></dl>
      <button type="button" class="btn btn-outline tdlg-close" data-close>閉じる</button>
    </div>`;
  document.body.classList.add("dlg-open");
  tipDialog.classList.remove("is-closing");
  tipDialog.showModal();
  tipDialog.scrollTop = 0;
}
function closeTip() {
  if (!tipDialog.open || tipDialog.classList.contains("is-closing")) return;
  const done = () => { tipDialog.classList.remove("is-closing"); tipDialog.close(); };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
  tipDialog.classList.add("is-closing");
  setTimeout(done, 220);
}
$("#tips").addEventListener("click", (e) => {
  const b = e.target.closest(".tip-open");
  if (b) openTip(Number(b.dataset.i));
});
// 閉じるボタン、または薄くなった背景をタップで閉じる
tipDialog.addEventListener("click", (e) => {
  if (e.target === tipDialog || e.target.closest("[data-close]")) closeTip();
});
tipDialog.addEventListener("cancel", (e) => { e.preventDefault(); closeTip(); });
tipDialog.addEventListener("close", () => document.body.classList.remove("dlg-open"));

function verdict(diff) {
  if (diff <= 0) return `年齢よりも若々しい、整った立ち姿です。崩れやすいのはここから。いまの${WORDS.keepWord}を保つ体の使い方を覚えておくと安心です。`;
  if (diff <= 5) return "崩れが少しずつ出始めています。癖が固まる前のいまが、いちばん整えやすいタイミングです。";
  if (diff <= 10) return "立ち姿が実年齢より上に見られやすい状態です。裏を返せば、そのぶん伸びしろが大きいということ。";
  return "体が「楽な崩れ方」を覚えてしまっている状態です。そのぶん、整えたときの変化がいちばん大きく出るタイプです。";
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

// ---------- 保存（お客様の携帯へ） ----------
const sheet = $("#saveSheet");
let saveFiles = [];
let saveUrls = [];

async function openSave() {
  sheet.hidden = false;
  document.body.classList.add("cam-open");
  $("#saveStatus").hidden = false;
  $("#saveStatus").textContent = "画像を作っています…";
  $("#saveReady").hidden = true;
  try {
    const previews = Object.fromEntries(["front", "side", "back"].map((k) => [k, $(`.capture[data-kind=${k}] .preview canvas`)]));
    const card = await buildCard({
      gymName: CONFIG.gymName,
      appName: APP_NAME,
      wordmark: WORDMARK,
      words: WORDS,
      age: state.age,
      postureAge: state.result.postureAge,
      type: state.type,
      items: state.result.items,
      potential: potentialOf(state.result),
      tips: state.tips,
      photos: previews,
    });
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const blobs = [
      [await toBlob(card), `${APP_NAME.replace(/[、？?！!／/\s]/g, "")}_${stamp}.jpg`, "#cardImg"],
      [await toBlob(state.front.canvas), `姿勢_正面_${stamp}.jpg`, "#rawFront"],
      [await toBlob(state.side.canvas), `姿勢_横_${stamp}.jpg`, "#rawSide"],
      [await toBlob(state.back.canvas), `姿勢_後ろ_${stamp}.jpg`, "#rawBack"],
    ];
    saveUrls.forEach((u) => URL.revokeObjectURL(u));
    saveUrls = [];
    saveFiles = blobs.map(([b, name, sel]) => {
      const url = URL.createObjectURL(b);
      saveUrls.push(url);
      $(sel).src = url;
      return new File([b], name, { type: "image/jpeg" });
    });
    // 共有メニュー（iPhoneなら「画像を保存」）が使える端末ではボタンを出す
    const canShare = !!(navigator.canShare && navigator.canShare({ files: saveFiles }));
    $("#shareBtn").hidden = !canShare;
    $("#saveStatus").hidden = true;
    $("#saveReady").hidden = false;
  } catch (err) {
    console.error(err);
    $("#saveStatus").textContent = "画像を作れませんでした。もう一度お試しください。";
  }
}

function closeSave() {
  sheet.hidden = true;
  document.body.classList.remove("cam-open");
}

$("#shareBtn").addEventListener("click", async () => {
  try {
    await navigator.share({ files: saveFiles, title: `${APP_NAME}の結果` });
  } catch (err) {
    if (err?.name !== "AbortError") console.error(err);
  }
});
