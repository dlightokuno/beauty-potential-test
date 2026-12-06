// 結果を1枚の画像（お客様の携帯に保存する用）にまとめる
import { SHORT_NAME } from "./tips.js";

const C = {
  plum: "#4C2340", plum2: "#6B3459", rose: "#EBC3CB", roseDeep: "#C77D92",
  blush: "#F8EFF1", mirror: "#F3D9DF", white: "#FFFCFD",
  ink: "#33202C", sub: "#6F5866", line: "#E6D3D9",
  pan: ["#CFE3DA", "#EAC98F", "#B8434F"],
};
const F = {
  latin: '"Gilda Display", "Zen Maru Gothic", serif',
  maru: '"Zen Maru Gothic", "Hiragino Maru Gothic ProN", "Hiragino Sans", sans-serif',
};
const W = 1080, PAD = 72;
const LEVEL = ["良好", "やや注意", "要注意"];
const VIEW = { front: "正面", side: "横", back: "後ろ" };
const PAN_ORDER = ["head", "headTilt", "shoulder", "trunk", "spine", "shift", "pelvis", "pelvisTilt", "knee"];

// 画面にまだ出ていない文字のフォントも読み込んでおく（読み込まないと別の字体になる）
async function loadFonts(text) {
  const specs = [`400 40px ${F.latin}`, `400 40px ${F.maru}`, `500 40px ${F.maru}`, `700 40px ${F.maru}`];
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

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const plain = (html) => html.replace(/<[^>]+>/g, "");
function measureOf(it) {
  const m = /<b>([\d.]+)<\/b>\s*(cm|°)/.exec(it.headline || "");
  return m ? { v: m[1], u: m[2] } : { v: "-", u: "" };
}

/**
 * @param {object} d { gymName, age, postureAge, type, items, potential:{now,goal,gain}, tips:{keep,list}, photos:{front,side,back}(canvas) }
 */
export async function buildCard(d) {
  const diff = d.postureAge - d.age;
  const tips = d.tips?.list || [];
  const allText = [d.gymName, d.type.name, d.type.catch, d.type.note,
    ...d.items.map((i) => plain(i.headline || "") + i.title), ...tips.flatMap((t) => [t.benefit, t.care, t.freq]),
    ...Object.values(SHORT_NAME),
    "ビューティポテンシャルテストあなたの姿勢年齢実年齢より歳若い同じいま整えると伸びしろ歳ぶん姿勢タイプ9か所のバランスもっと綺麗になる3つのことこの美しさをキープする正面横後ろ良好やや注意要注意理想のラインあなたのライン頻度見込み※写真から出しただいたいの目安です。病院の診断ではありません。0123456789.+−cm°Beauty Potential Test"].join("");
  await loadFonts(allText);

  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = 5200; // 長めに描いて、最後に切り取る
  const ctx = cv.getContext("2d");
  ctx.fillStyle = C.blush;
  ctx.fillRect(0, 0, W, cv.height);
  ctx.textBaseline = "alphabetic";
  const text = (str, x, y, font, color = C.ink, align = "left") => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, y);
  };
  const width = (str, font) => { ctx.font = font; return ctx.measureText(str).width; };

  // ---------- ヘッダー（プラム） ----------
  const heroH = 760;
  ctx.fillStyle = C.plum;
  ctx.fillRect(0, 0, W, heroH);
  let y = 104;
  text("Beauty Potential Test", PAD, y, `400 34px ${F.latin}`, C.rose);
  const now = new Date();
  const date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  text(date, W - PAD, y, `400 30px ${F.latin}`, C.rose, "right");
  y += 50;
  text("ビューティポテンシャルテスト", PAD, y, `500 26px ${F.maru}`, C.mirror);
  text(d.gymName, W - PAD, y, `500 24px ${F.maru}`, C.mirror, "right");

  y += 108;
  text("あなたの姿勢年齢", W / 2, y, `500 38px ${F.maru}`, C.rose, "center");
  y += 270;
  const numFont = `400 290px ${F.latin}`;
  const unitFont = `700 52px ${F.maru}`;
  const nw = width(String(d.postureAge), numFont), uw = width("歳", unitFont);
  const nx = (W - nw - uw - 12) / 2;
  text(String(d.postureAge), nx, y, numFont, C.white);
  text("歳", nx + nw + 12, y, unitFont, C.rose);
  y += 96;
  if (diff > 0) {
    const a = `実年齢 ${d.age}歳より `, b = `+${diff}`, c = " 歳";
    const fa = `500 36px ${F.maru}`, fb = `400 66px ${F.latin}`;
    const tw = width(a, fa) + width(b, fb) + width(c, fa);
    let x = (W - tw) / 2;
    text(a, x, y, fa, C.mirror); x += width(a, fa);
    text(b, x, y + 4, fb, "#F4B3BC"); x += width(b, fb);
    text(c, x, y, fa, C.mirror);
  } else if (diff < 0) {
    text(`実年齢 ${d.age}歳より ${-diff}歳 若い姿勢です`, W / 2, y, `500 36px ${F.maru}`, C.mirror, "center");
  } else {
    text(`実年齢 ${d.age}歳と同じ`, W / 2, y, `500 36px ${F.maru}`, C.mirror, "center");
  }

  // ---------- ビューティポテンシャル ----------
  y = heroH + 56;
  const pot = d.potential;
  const boxH = 250;
  rrect(ctx, PAD, y, W - PAD * 2, boxH, 40); ctx.fillStyle = C.white; ctx.fill();
  text("ビューティポテンシャル", PAD + 44, y + 70, `700 36px ${F.maru}`, C.plum);
  const lead = pot.gain > 0 ? `伸びしろ ${pot.gain}歳ぶん` : "理想に近い姿勢をキープ";
  text(lead, W - PAD - 44, y + 70, `700 30px ${F.maru}`, C.roseDeep, "right");
  const ty = y + 196;
  text("いま", PAD + 90, ty - 92, `500 24px ${F.maru}`, C.sub, "center");
  text(String(pot.now), PAD + 90, ty, `400 92px ${F.latin}`, C.sub, "center");
  text("整えると", W - PAD - 100, ty - 92, `500 24px ${F.maru}`, C.sub, "center");
  text(String(pot.goal), W - PAD - 100, ty, `400 92px ${F.latin}`, C.plum, "center");
  const bx = PAD + 170, bw = W - PAD * 2 - 360;
  rrect(ctx, bx, ty - 42, bw, 18, 9); ctx.fillStyle = C.line; ctx.fill();
  rrect(ctx, bx, ty - 42, bw, 18, 9); ctx.fillStyle = C.roseDeep; ctx.fill();
  y += boxH;

  // ---------- 姿勢タイプ ----------
  y += 92;
  text("あなたの姿勢タイプ", PAD, y, `500 28px ${F.maru}`, C.sub);
  y += 74;
  text(d.type.name, PAD, y, `700 58px ${F.maru}`, C.plum);
  ctx.font = `400 31px ${F.maru}`;
  for (const ln of wrap(ctx, d.type.catch, W - PAD * 2)) { y += 54; text(ln, PAD, y, `400 31px ${F.maru}`); }
  if (d.type.note) {
    ctx.font = `500 27px ${F.maru}`;
    for (const ln of wrap(ctx, d.type.note, W - PAD * 2)) { y += 46; text(ln, PAD, y, `500 27px ${F.maru}`, "#8A5E17"); }
  }

  // ---------- 写真3枚 ----------
  y += 52;
  const gap = 18, pw = (W - PAD * 2 - gap * 2) / 3, ph = pw * 1.5;
  ["front", "side", "back"].forEach((k, i) => {
    const x = PAD + i * (pw + gap);
    ctx.save();
    rrect(ctx, x, y, pw, ph, 28); ctx.fillStyle = C.white; ctx.fill(); ctx.clip();
    const src = d.photos[k];
    if (src) {
      const s = Math.min(pw / src.width, ph / src.height);
      const w = src.width * s, h = src.height * s;
      ctx.drawImage(src, x + (pw - w) / 2, y + (ph - h) / 2, w, h);
    }
    ctx.restore();
    text(VIEW[k], x + pw / 2, y + ph + 40, `500 25px ${F.maru}`, C.sub, "center");
  });
  y += ph + 92;
  text("点線＝理想のライン　赤線＝あなたのライン", W / 2, y, `400 23px ${F.maru}`, C.sub, "center");

  // ---------- 9か所のパレット ----------
  y += 92;
  text("9か所のバランス", PAD, y, `700 38px ${F.maru}`, C.plum);
  y += 34;
  const list = PAN_ORDER.map((k) => d.items.find((i) => i.key === k)).filter(Boolean);
  const rows = Math.ceil(list.length / 3);
  const cPad = 26, cGap = 16, panW = (W - PAD * 2 - cPad * 2 - cGap * 2) / 3, panH = 164;
  const caseH = cPad * 2 + rows * panH + (rows - 1) * cGap;
  rrect(ctx, PAD, y, W - PAD * 2, caseH, 48); ctx.fillStyle = C.plum; ctx.fill();
  list.forEach((it, i) => {
    const x = PAD + cPad + (i % 3) * (panW + cGap);
    const py = y + cPad + Math.floor(i / 3) * (panH + cGap);
    rrect(ctx, x, py, panW, panH, 28); ctx.fillStyle = C.pan[it.level]; ctx.fill();
    const fg = it.level === 2 ? C.white : C.ink;
    text(SHORT_NAME[it.key], x + 22, py + 46, `700 26px ${F.maru}`, fg);
    const m = measureOf(it);
    const vf = `400 54px ${F.latin}`;
    text(m.v, x + 22, py + 112, vf, fg);
    if (m.u === "°") text("°", x + 22 + width(m.v, vf) + 2, py + 112, vf, fg);
    else text(m.u, x + 22 + width(m.v, vf) + 4, py + 112, `500 22px ${F.maru}`, fg);
    text(LEVEL[it.level], x + 22, py + 146, `500 21px ${F.maru}`, fg);
  });
  y += caseH;

  // ---------- 改善ポイント ----------
  if (tips.length) {
    y += 100;
    text(d.tips.keep ? "この美しさをキープする3つのこと" : "もっと綺麗になる3つのこと", PAD, y, `700 38px ${F.maru}`, C.plum);
    y += 24;
    tips.forEach((t, i) => {
      ctx.font = `700 31px ${F.maru}`;
      const ben = wrap(ctx, t.benefit, W - PAD * 2 - 140);
      const h = 172 + ben.length * 48;
      y += 26;
      rrect(ctx, PAD, y, W - PAD * 2, h, 36); ctx.fillStyle = C.white; ctx.fill();
      ctx.beginPath(); ctx.arc(PAD + 64, y + 72, 30, 0, Math.PI * 2); ctx.fillStyle = C.rose; ctx.fill();
      text(String(i + 1), PAD + 64, y + 88, `400 42px ${F.latin}`, C.plum, "center");
      let ly = y + 62;
      ben.forEach((ln) => { ly += 0; text(ln, PAD + 120, ly + 22, `700 31px ${F.maru}`, C.plum); ly += 48; });
      ly += 34;
      text(`${t.care}`, PAD + 120, ly, `700 26px ${F.maru}`, C.ink);
      ly += 44;
      const meta = t.years ? `${t.freq}　｜　姿勢年齢 −${t.years}歳の見込み` : t.freq;
      text(meta, PAD + 120, ly, `400 23px ${F.maru}`, C.sub);
      y += h;
    });
  }

  // ---------- 注意書き ----------
  y += 76;
  text("※写真から出した、だいたいの目安です。病院の診断ではありません。", PAD, y, `400 22px ${F.maru}`, C.sub);
  y += 76;

  const out = document.createElement("canvas");
  out.width = W;
  out.height = Math.ceil(y);
  out.getContext("2d").drawImage(cv, 0, 0);
  return out;
}

export function toBlob(canvas, type = "image/jpeg", q = 0.9) {
  return new Promise((ok) => canvas.toBlob(ok, type, q));
}
