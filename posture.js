// 姿勢の計算ロジック（画面とは独立。座標はピクセル単位）
// MediaPipe Pose のランドマーク番号
const I = {
  nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lHip: 23, rHip: 24,
  lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lFoot: 31, rFoot: 32,
};
// 耳〜足首の高さは、身長のおよそ88%
const EAR_TO_ANKLE = 0.88;

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const deg = (r) => (r * 180) / Math.PI;
const tilt = (a, b) => deg(Math.atan2(Math.abs(b.y - a.y), Math.abs(b.x - a.x) || 1e-6));
const r1 = (n) => Math.round(n * 10) / 10;
const minVis = (lm, ids) => Math.min(...ids.map((i) => lm[i].v));

// ---------- 写真のチェック ----------
function frameCheck(lm, W, H, ids, vis = minVis(lm, ids)) {
  if (vis < 0.3) {
    return "体の一部がうまく見えていません。頭からつま先まで全身が入るように、体のラインがわかる服で撮り直してください。";
  }
  const ys = ids.map((i) => lm[i].y);
  const xs = ids.map((i) => lm[i].x);
  if (Math.max(...ys) > H * 0.995 || Math.min(...ys) < 0 || Math.min(...xs) < 0 || Math.max(...xs) > W) {
    return "体が画面からはみ出しています。少し離れて、全身が入るように撮り直してください。";
  }
  return null;
}

function bodyRatio(lm) {
  const earY = mid(lm[I.lEar], lm[I.rEar]).y;
  const ankY = mid(lm[I.lAnk], lm[I.rAnk]).y;
  const len = ankY - earY;
  return { len, shoulderRatio: Math.abs(lm[I.lSh].x - lm[I.rSh].x) / len };
}

export function checkFront(lm, W, H) {
  const ids = [I.lEar, I.rEar, I.lSh, I.rSh, I.lHip, I.rHip, I.lKnee, I.rKnee, I.lAnk, I.rAnk];
  const error = frameCheck(lm, W, H, ids);
  if (error) return { error };
  const { len, shoulderRatio } = bodyRatio(lm);
  if (len <= 0) return { error: "立った姿勢の写真を選んでください。" };
  if (shoulderRatio < 0.12) return { warn: "横向きの写真のようです。体の正面をカメラに向けて撮ると正確に測れます。" };
  if (len / H < 0.45) return { warn: "体が小さく写っています。もう少し近づくと精度が上がります。" };
  return {};
}

export function checkSide(lm, W, H) {
  const side = pickSide(lm);
  // 真横だと左右の脚が重なり、黒いレギンスでは膝・足首の「見えている度合い」が低く出やすい。
  // 位置は正しく取れていることが多い（ずれていても手で直せる）ので、脚はどちらかが少し見えていればよい
  const either = (a, b) => Math.max(lm[a].v, lm[b].v);
  const legsOk = Math.min(either(I.lKnee, I.rKnee), either(I.lAnk, I.rAnk)) >= 0.12;
  const vis = legsOk ? minVis(lm, [side.ear, side.sh, side.hip]) : 0;
  const error = frameCheck(lm, W, H, [side.ear, side.sh, side.hip, side.knee, side.ank], vis);
  if (error) return { error };
  const { len, shoulderRatio } = bodyRatio(lm);
  if (len <= 0) return { error: "立った姿勢の写真を選んでください。" };
  if (shoulderRatio > 0.15) return { warn: "正面寄りの写真のようです。真横から撮るとより正確に測れます。" };
  if (len / H < 0.45) return { warn: "体が小さく写っています。もう少し近づくと精度が上がります。" };
  return {};
}

// ---------- 正面 ----------
// back を渡すと、肩・骨盤の左右差は正面と後ろの平均を使う
export function analyzeFront(lm, heightCm, back = null) {
  const earMid = mid(lm[I.lEar], lm[I.rEar]);
  const shoulderMid = mid(lm[I.lSh], lm[I.rSh]);
  const hipMid = mid(lm[I.lHip], lm[I.rHip]);
  const ankleMid = mid(lm[I.lAnk], lm[I.rAnk]);
  const cm = (heightCm * EAR_TO_ANKLE) / (ankleMid.y - earMid.y); // 1pxあたりのcm

  // 画像の y は下向きが正。大きい方が「下がっている」
  const lowerSide = (l, r) => (lm[r].y > lm[l].y ? "右" : "左");

  const avg = (f, b) => (b == null ? f : (f + b) / 2);
  const shDeg = avg(tilt(lm[I.lSh], lm[I.rSh]), back?.shDeg);
  const shCm = avg(Math.abs(lm[I.lSh].y - lm[I.rSh].y) * cm, back?.shCm);
  const hipDeg = avg(tilt(lm[I.lHip], lm[I.rHip]), back?.hipDeg);
  const hipCm = avg(Math.abs(lm[I.lHip].y - lm[I.rHip].y) * cm, back?.hipCm);
  const headDeg = tilt(lm[I.lEar], lm[I.rEar]);
  const headSide = lowerSide(I.lEar, I.rEar);
  const shiftCm = (shoulderMid.x - ankleMid.x) * cm;
  // 画像上で右へずれている＝本人から見て左（他人が撮った写真の場合）
  const shiftSide = shiftCm > 0 ? "左" : "右";

  const items = [
    {
      key: "shoulder", view: "front", title: "肩の高さの左右差",
      value: shDeg, ok: 1.2, bad: 4, max: 3,
      text: shDeg < 1.2 ? "左右の肩の高さはほぼそろっています。" : `${lowerSide(I.lSh, I.rSh)}肩が約${r1(shCm)}cm下がっています（${r1(shDeg)}°）。`,
      headline: `${lowerSide(I.lSh, I.rSh)}肩が <b>${r1(shCm)}</b>cm 下がっています`,
      advice: "バッグをいつも同じ側で持つ、片側で頬杖をつくなどの癖で起こりやすい崩れです。肩こりの左右差や、服のシルエットの崩れにつながります。",
    },
    {
      key: "pelvisTilt", view: "front", title: "骨盤の高さの左右差",
      value: hipDeg, ok: 1.2, bad: 4, max: 3,
      text: hipDeg < 1.2 ? "骨盤の高さはほぼそろっています。" : `${lowerSide(I.lHip, I.rHip)}側の骨盤が約${r1(hipCm)}cm下がっています（${r1(hipDeg)}°）。`,
      headline: `${lowerSide(I.lHip, I.rHip)}側の骨盤が <b>${r1(hipCm)}</b>cm 下がっています`,
      advice: "片足重心で立つ、脚を組んで座る癖がある方によく見られます。骨盤が傾くと、その上に乗る背骨や肩も連動して傾きます。",
    },
    {
      key: "headTilt", view: "front", title: "頭の傾き",
      value: headDeg, ok: 3, bad: 8, max: 2,
      text: headDeg < 3 ? "頭はまっすぐ保てています。" : `頭が${headSide}に約${r1(headDeg)}°傾いています。`,
      headline: `頭が${headSide}に <b>${r1(headDeg)}</b>° 傾いています`,
      advice: "首まわりの筋肉の左右差が出ているサインです。肩の高さの差とセットで起こることが多い崩れです。",
    },
    {
      key: "shift", view: "front", title: "上半身の左右のずれ",
      value: Math.abs(shiftCm), ok: 1.5, bad: 5, max: 2,
      text: Math.abs(shiftCm) < 1.5 ? "上半身は足の真上に乗っています。" : `上半身が足の中心から${shiftSide}へ約${r1(Math.abs(shiftCm))}cmずれています。`,
      headline: `上半身が${shiftSide}へ <b>${r1(Math.abs(shiftCm))}</b>cm ずれています`,
      advice: "左右どちらかの脚に体重を預けて立つ癖があると起こります。片側の腰やひざに負担が偏りやすい立ち方です。",
    },
  ];
  return { items, pts: { earMid, shoulderMid, hipMid, ankleMid } };
}

// ---------- 横 ----------
export function pickSide(lm) {
  const L = { ear: I.lEar, sh: I.lSh, hip: I.lHip, knee: I.lKnee, ank: I.lAnk, heel: I.lHeel, foot: I.lFoot };
  const R = { ear: I.rEar, sh: I.rSh, hip: I.rHip, knee: I.rKnee, ank: I.rAnk, heel: I.rHeel, foot: I.rFoot };
  const vis = (s) => Object.values(s).reduce((a, i) => a + lm[i].v, 0);
  return vis(L) >= vis(R) ? L : R;
}

export function analyzeSide(lm, heightCm) {
  const s = pickSide(lm);
  const ear = lm[s.ear], shoulder = lm[s.sh], hip = lm[s.hip], knee = lm[s.knee], ankle = lm[s.ank];
  const cm = (heightCm * EAR_TO_ANKLE) / (ankle.y - ear.y);

  // 顔の向き：鼻が耳より前。わかりにくければつま先とかかとで判断
  let facing = Math.sign(lm[I.nose].x - ear.x);
  if (Math.abs(lm[I.nose].x - ear.x) * cm < 2) facing = Math.sign(lm[s.foot].x - lm[s.heel].x) || facing || 1;
  const fwd = (a, b) => (a.x - b.x) * facing * cm; // a が b より何cm前にあるか

  // 理想の重心線：くるぶしの約2cm前
  const PLUMB_OFFSET = 2;
  const plumbX = ankle.x + (PLUMB_OFFSET / cm) * facing;

  const head = fwd(ear, shoulder);
  const trunk = fwd(shoulder, hip);
  const pelvis = fwd(hip, ankle) - PLUMB_OFFSET;
  const t = (knee.y - hip.y) / (ankle.y - hip.y);
  const lineX = hip.x + (ankle.x - hip.x) * t;
  const kneeDev = (knee.x - lineX) * facing * cm;

  const items = [
    {
      key: "head", view: "side", signed: head, title: "頭の前への突き出し",
      value: Math.max(0, head), ok: 2.5, bad: 8, max: 8,
      text: head < 2.5 ? "頭は肩の真上に乗っています。" : `耳が肩より約${r1(head)}cm前に出ています（ストレートネック傾向）。`,
      headline: `頭が肩より <b>${r1(head)}</b>cm 前に出ています`,
      advice: "スマホやパソコンを見るときの姿勢がそのまま定着した状態です。頭は約5kgあり、前に出るほど首と肩にかかる負担が増えます。横顔のあごのラインがぼやけて見える原因にもなります。",
    },
    {
      key: "trunk", view: "side", signed: trunk, title: Math.abs(trunk) < 2.5 ? "猫背・巻き肩" : trunk > 0 ? "猫背・巻き肩" : "上半身の後ろ反り",
      value: Math.abs(trunk), ok: 2.5, bad: 8, max: 6,
      text: Math.abs(trunk) < 2.5 ? "肩は骨盤の真上にあります。" : trunk > 0 ? `肩が骨盤より約${r1(trunk)}cm前に出ています（猫背・巻き肩傾向）。` : `肩が骨盤より約${r1(-trunk)}cm後ろにあり、上半身が後ろに倒れています。`,
      headline: trunk > 0 ? `肩が骨盤より <b>${r1(trunk)}</b>cm 前に出ています` : `上半身が <b>${r1(-trunk)}</b>cm 後ろに倒れています`,
      advice: trunk > 0
        ? "背中が丸まり、肩が内側に入り込んでいる状態です。背が低く、疲れて見えやすい姿勢で、呼吸も浅くなりがちです。"
        : "骨盤を前に突き出して、上半身を後ろに預けて立つ癖がある状態です。一見よい姿勢に見えて、腰や背中に負担が集中します。",
    },
    {
      key: "pelvis", view: "side", signed: pelvis, title: Math.abs(pelvis) < 2.5 ? "骨盤の前後の位置" : pelvis > 0 ? "骨盤の前への突き出し" : "お尻の後ろへの引け（反り腰傾向）",
      value: Math.abs(pelvis), ok: 2.5, bad: 8, max: 5,
      text: Math.abs(pelvis) < 2.5 ? "骨盤は重心線の上にあります。" : pelvis > 0 ? `骨盤が重心線より約${r1(pelvis)}cm前に出ています。` : `お尻が重心線より約${r1(-pelvis)}cm後ろに引けています（反り腰傾向）。`,
      headline: pelvis > 0 ? `骨盤が <b>${r1(pelvis)}</b>cm 前に出ています` : `お尻が <b>${r1(-pelvis)}</b>cm 後ろに引けています`,
      advice: pelvis > 0
        ? "下腹がぽっこり出て見えやすい立ち方です。お腹まわりの筋肉が働きにくくなっています。"
        : "腰を反らせてバランスを取っている状態です。腰に負担がかかりやすく、お腹が前に出て見えることもあります。",
    },
    {
      key: "knee", view: "side", signed: kneeDev, title: Math.abs(kneeDev) < 1.5 ? "膝の伸び具合" : kneeDev > 0 ? "膝の曲がり" : "膝の反りすぎ",
      value: Math.abs(kneeDev), ok: 1.5, bad: 4.5, max: 3,
      text: Math.abs(kneeDev) < 1.5 ? "膝はまっすぐ伸びています。" : kneeDev > 0 ? `膝が約${r1(kneeDev)}cm前に出て、曲がり気味です。` : `膝が約${r1(-kneeDev)}cm後ろに入り、反り気味です。`,
      headline: kneeDev > 0 ? `膝が <b>${r1(kneeDev)}</b>cm 前に曲がっています` : `膝が <b>${r1(-kneeDev)}</b>cm 後ろに反っています`,
      advice: kneeDev > 0
        ? "膝が曲がったまま立つと、太ももの前側ばかりが使われ、脚が太く見えやすくなります。"
        : "膝をロックして立つ癖があり、太ももの裏やお尻が使えていない状態です。ふくらはぎの張りにもつながります。",
    },
  ];
  return { items, pts: { ear, shoulder, hip, knee, ankle, plumbX } };
}

// ---------- 後ろ ----------
// 後ろ姿は耳や顔が見えないので、肩〜足首の高さ（身長のおよそ78%）で縮尺を出す
const SHOULDER_TO_ANKLE = 0.78;
const BACK_IDS = [I.lSh, I.rSh, I.lHip, I.rHip, I.lKnee, I.rKnee, I.lAnk, I.rAnk];

export function checkBack(lm, W, H) {
  const error = frameCheck(lm, W, H, BACK_IDS);
  if (error) return { error };
  const len = mid(lm[I.lAnk], lm[I.rAnk]).y - mid(lm[I.lSh], lm[I.rSh]).y;
  if (len <= 0) return { error: "立った姿勢の写真を選んでください。" };
  if (Math.abs(lm[I.lSh].x - lm[I.rSh].x) / len < 0.14) return { warn: "横向きの写真のようです。背中をまっすぐカメラに向けて撮ると正確に測れます。" };
  if (len / H < 0.4) return { warn: "体が小さく写っています。もう少し近づくと精度が上がります。" };
  return {};
}

export function analyzeBack(lm, heightCm) {
  const shoulderMid = mid(lm[I.lSh], lm[I.rSh]);
  const hipMid = mid(lm[I.lHip], lm[I.rHip]);
  const ankleMid = mid(lm[I.lAnk], lm[I.rAnk]);
  const cm = (heightCm * SHOULDER_TO_ANKLE) / (ankleMid.y - shoulderMid.y);

  // 背骨の傾き：骨盤の中心→肩の中心の線が、垂直からどれだけ傾いているか
  const dx = shoulderMid.x - hipMid.x;
  const spineDeg = deg(Math.atan2(Math.abs(dx), hipMid.y - shoulderMid.y));
  // 後ろから撮った写真では、画像の右＝本人の右
  const spineSide = dx > 0 ? "右" : "左";

  const items = [
    {
      key: "spine", view: "back", title: "背骨の左右の傾き",
      value: spineDeg, ok: 1.5, bad: 5, max: 3,
      text: spineDeg < 1.5 ? "背骨は骨盤の真上にまっすぐ立っています。" : `上半身が${spineSide}に約${r1(spineDeg)}°傾いています（肩の中心が約${r1(Math.abs(dx) * cm)}cmずれています）。`,
      headline: `上半身が${spineSide}に <b>${r1(spineDeg)}</b>° 傾いています`,
      advice: "背骨が片側に傾くと、反対側の腰や背中の筋肉が引っ張られ続けます。左右どちらかだけが張る、こるという方に多い崩れ方です。",
    },
  ];
  return {
    items,
    pts: { shoulderMid, hipMid, ankleMid },
    shDeg: tilt(lm[I.lSh], lm[I.rSh]),
    shCm: Math.abs(lm[I.lSh].y - lm[I.rSh].y) * cm,
    hipDeg: tilt(lm[I.lHip], lm[I.rHip]),
    hipCm: Math.abs(lm[I.lHip].y - lm[I.rHip].y) * cm,
  };
}

// ---------- 姿勢年齢 ----------
// 各項目のズレを「何歳ぶん」に換算して合計する。
// すべて良好なら実年齢より少し若く、崩れが大きいほど年齢が上がる。
const BASELINE = -3;

export function scoreAll(items, age) {
  const scored = items.map((it) => {
    const over = (it.value - it.ok) / (it.bad - it.ok);
    const penalty = Math.max(0, Math.min(over, 1.4)) * it.max;
    const level = it.value <= it.ok ? 0 : it.value <= it.ok + (it.bad - it.ok) * 0.5 ? 1 : 2;
    return { ...it, penalty, level, ratio: it.value / (it.bad * 1.25) };
  });
  const total = scored.reduce((a, i) => a + i.penalty, 0);
  const postureAge = Math.max(age - 5, Math.round(age + BASELINE + total));
  return { items: scored, total, postureAge };
}
