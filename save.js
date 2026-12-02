// 結果を1枚の画像（お客様の携帯に保存する用）にまとめる
const C = {
  bg: "#F4F1EC", paper: "#FBF9F5", ink: "#2B2926", sub: "#6E6860", line: "#D9D3C9",
  accent: "#3F4A3C", mild: "#A27C3F", warn: "#8E3B2F",
};
const F = {
  num: '"Marcellus", "Zen Old Mincho", serif',
  min: '"Zen Old Mincho", "Yu Mincho", serif',
  goth: '"Zen Kaku Gothic New", "Hiragino Sans", sans-serif',
};
const W = 1080, PAD = 72;
const LEVEL = ["良好", "やや注意", "要注意"];
const LEVEL_COLOR = [C.accent, C.mild, C.warn];
const VIEW = { front: "正面", side: "横", back: "後ろ" };

// 画面にまだ出ていない文字のフォントも読み込んでおく（読み込まないと別の字体になる）
async function loadFonts(text) {
  const specs = [`400 40px ${F.num}`, `400 40px ${F.min}`, `600 40px ${F.min}`, `400 40px ${F.goth}`, `500 40px ${F.goth}`, `700 40px ${F.goth}`];
  await Promise.all(specs.map((s) => document.fonts.load(s, text).catch(() => {})));
}

// 日本語の折り返し（句読点が行頭に来ないようにする）
function wrap(ctx, text, maxW) {
  const lines = [];
  let cur = "";
  for (const ch of text) {
    if (ctx.measureText(cur + ch).width > maxW && cur && !"、。）」』・".includes(ch)) {
      lines.push(cur);
      cur = ch;
    } else {
      cur += ch;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * @param {object} d { gymName, age, postureAge, type, items, photos: {front, side, back}(canvas) }
 */
export async function buildCard(d) {
  const diff = d.postureAge - d.age;
  const allText = [d.gymName, d.type.name, d.type.catch, d.type.note, ...d.items.flatMap((i) => [i.title, i.text]),
    "姿勢年齢チェックあなたのタイプ実年齢より歳若い同じ測定結果一覧正面横後ろ良好やや注意要注意※写真から出しただいたいの目安です。病院の診断ではありません。0123456789.+−POSTURE AGE CHECK"].join("");
  await loadFonts(allText);

  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = 4200; // 長めに描いて、最後に切り取る
  const ctx = cv.getContext("2d");
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, cv.height);
  ctx.textBaseline = "alphabetic";
  const text = (str, x, y, font, color = C.ink, align = "left") => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, y);
  };
  const rule = (y, color = C.line, w = 2) => { ctx.fillStyle = color; ctx.fillRect(PAD, y, W - PAD * 2, w); };

  // ヘッダー
  let y = 110;
  text("POSTURE AGE CHECK", PAD, y, `400 26px ${F.num}`, C.sub);
  const now = new Date();
  const date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  text(date, W - PAD, y, `400 26px ${F.num}`, C.sub, "right");
  y += 46;
  text(d.gymName, W - PAD, y, `400 24px ${F.goth}`, C.sub, "right");

  // 姿勢年齢
  y += 50;
  text("あなたの姿勢年齢", PAD, y, `400 40px ${F.min}`);
  y += 250;
  ctx.font = `400 250px ${F.num}`;
  const numW = ctx.measureText(String(d.postureAge)).width;
  text(String(d.postureAge), PAD - 6, y, `400 250px ${F.num}`);
  text("歳", PAD + numW + 14, y, `400 56px ${F.min}`);
  y += 80;
  const lead = `実年齢 ${d.age}歳より `;
  text(lead, PAD, y, `400 36px ${F.goth}`);
  ctx.font = `400 36px ${F.goth}`;
  const lx = PAD + ctx.measureText(lead).width;
  if (diff > 0) {
    text(`+${diff}`, lx, y + 4, `400 60px ${F.num}`, C.warn);
    ctx.font = `400 60px ${F.num}`;
    text("歳", lx + ctx.measureText(`+${diff}`).width + 8, y, `400 36px ${F.goth}`);
  } else if (diff < 0) {
    text(`${-diff}`, lx, y + 4, `400 60px ${F.num}`, C.accent);
    ctx.font = `400 60px ${F.num}`;
    text("歳 若い", lx + ctx.measureText(`${-diff}`).width + 8, y, `400 36px ${F.goth}`);
  } else {
    text("同じ", lx, y, `500 36px ${F.goth}`);
  }

  // 姿勢タイプ
  y += 60;
  rule(y, C.ink, 2);
  y += 64;
  text("あなたの姿勢タイプ", PAD, y, `400 26px ${F.goth}`, C.sub);
  y += 76;
  text(d.type.name, PAD, y, `600 60px ${F.min}`);
  ctx.font = `400 32px ${F.goth}`;
  for (const ln of wrap(ctx, d.type.catch, W - PAD * 2)) { y += 54; text(ln, PAD, y, `400 32px ${F.goth}`); }
  if (d.type.note) {
    ctx.font = `400 28px ${F.goth}`;
    for (const ln of wrap(ctx, d.type.note, W - PAD * 2)) { y += 46; text(ln, PAD, y, `400 28px ${F.goth}`, C.mild); }
  }

  // 写真3枚
  y += 50;
  const gap = 20, pw = (W - PAD * 2 - gap * 2) / 3, ph = pw * 1.5;
  ["front", "side", "back"].forEach((k, i) => {
    const x = PAD + i * (pw + gap);
    ctx.fillStyle = C.paper; ctx.fillRect(x, y, pw, ph);
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, pw - 2, ph - 2);
    const src = d.photos[k];
    if (src) {
      const s = Math.min(pw / src.width, ph / src.height);
      const w = src.width * s, h = src.height * s;
      ctx.drawImage(src, x + (pw - w) / 2, y + (ph - h) / 2, w, h);
    }
    text(VIEW[k], x + 14, y + ph + 40, `400 26px ${F.goth}`, C.sub);
  });
  y += ph + 50;
  text("点線＝理想のライン　赤線＝あなたのライン", PAD, y + 34, `400 22px ${F.goth}`, C.sub);
  y += 60;

  // 測定結果
  y += 50;
  text("測定結果の一覧", PAD, y, `400 36px ${F.min}`);
  y += 26;
  rule(y, C.ink, 2);
  for (const it of d.items) {
    y += 58;
    text(VIEW[it.view], PAD, y, `400 22px ${F.goth}`, C.sub);
    text(it.title, PAD + 70, y, `500 30px ${F.goth}`);
    text(LEVEL[it.level], W - PAD, y, `${it.level === 2 ? 700 : 400} 26px ${F.goth}`, LEVEL_COLOR[it.level], "right");
    ctx.font = `400 26px ${F.goth}`;
    for (const ln of wrap(ctx, it.text, W - PAD * 2 - 70)) { y += 42; text(ln, PAD + 70, y, `400 26px ${F.goth}`, C.sub); }
    y += 26;
    rule(y);
  }

  // 注意書き
  y += 60;
  text("※写真から出した、だいたいの目安です。病院の診断ではありません。", PAD, y, `400 22px ${F.goth}`, C.sub);
  y += 70;

  const out = document.createElement("canvas");
  out.width = W;
  out.height = Math.ceil(y);
  out.getContext("2d").drawImage(cv, 0, 0);
  return out;
}

export function toBlob(canvas, type = "image/jpeg", q = 0.9) {
  return new Promise((ok) => canvas.toBlob(ok, type, q));
}
