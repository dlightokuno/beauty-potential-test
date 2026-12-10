// 結果を1枚の画像（お客様の携帯に保存する用）にまとめる
import { SHORT_NAME } from "./tips.js";
import { phrases } from "./phrase.js";

const C = {
  rose: "#9A4F58", roseSoft: "#E3BDBB", field: "#F2E6E3", nude: "#EBDAD5",
  ground: "#FAF6F4", white: "#FFFFFF",
  ink: "#2B2526", sub: "#6F6365", line: "#E7DCD8",
  pan: ["#DCE6DC", "#F1E2C4", "#EBC2C4"],
};
const F = {
  latin: '"Gilda Display", "Shippori Mincho", serif',
  min: '"Shippori Mincho", "Hiragino Mincho ProN", serif',
  maru: '"Zen Kaku Gothic New", "Hiragino Sans", sans-serif',
};
const W = 1080, PAD = 72;
const LEVEL = ["良好", "やや注意", "要注意"];
const VIEW = { front: "正面", side: "横", back: "後ろ" };
const PAN_ORDER = ["head", "headTilt", "shoulder", "trunk", "spine", "shift", "pelvis", "pelvisTilt", "knee"];

// 画面にまだ出ていない文字のフォントも読み込んでおく（読み込まないと別の字体になる）
async function loadFonts(text) {
  const specs = [`400 40px ${F.latin}`, `500 40px ${F.min}`, `400 40px ${F.maru}`, `500 40px ${F.maru}`];
  await Promise.all(specs.map((s) => document.fonts.load(s, text).catch(() => {})));
}

// 日本語の折り返し（句読点が行頭に来ないようにする）
// 文節（意味のまとまり）単位で折り返す。1つの文節が1行に入らないときだけ文字で切る
function wrap(ctx, text, maxW) {
  const lines = [];
  let cur = "";
  const fits = (t) => ctx.measureText(t).width <= maxW;
  for (const ph of phrases(text)) {
    if (fits(cur + ph)) { cur += ph; continue; }
    if (cur) { lines.push(cur); cur = ""; }
    if (fits(ph)) { cur = ph; continue; }
    for (const ch of ph) {
      if (!fits(cur + ch) && cur && !"、。）」』・".includes(ch)) { lines.push(cur); cur = ch; }
      else cur += ch;
    }
  }
  if (cur) lines.push(cur);
  return lines;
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
  const allText = [d.gymName, d.appName, ...Object.values(d.words || {}), d.wordmark?.toUpperCase(), d.type.name, d.type.catch, d.type.note,
    ...d.items.map((i) => plain(i.headline || "") + i.title), ...tips.flatMap((t) => [t.benefit, t.care, t.freq]),
    ...Object.values(SHORT_NAME),
    "※姿勢年齢は、9か所のずれの大きさを年齢に置きかえた、このテスト独自の目安です。体の年齢や健康状態をあらわすものではありません。「整えると」の年齢や「−◯歳の見込み」は、整った場合の目安です。効果を約束するものではありません。ビューティポテンシャルテストあなたの姿勢年齢実年齢より歳若い同じいま整えると伸びしろ歳ぶん姿勢タイプ9か所のバランスもっと綺麗になる3つのコツこの美しさをキープする正面横後ろ良好やや注意要注意理想のラインあなたのライン頻度見込み※写真から出しただいたいの目安です。病院の診断ではありません。0123456789.+−cm°Beauty Potential Test"].join("");
  await loadFonts(allText);

  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = 5200; // 長めに描いて、最後に切り取る
  const ctx = cv.getContext("2d");
  ctx.fillStyle = C.ground;
  ctx.fillRect(0, 0, W, cv.height);
  ctx.textBaseline = "alphabetic";
  const text = (str, x, y, font, color = C.ink, align = "left") => {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(str, x, y);
  };
  const width = (str, font) => { ctx.font = font; return ctx.measureText(str).width; };

  // ---------- ヘッダー ----------
  const heroH = 760;
  ctx.fillStyle = C.field;
  ctx.fillRect(0, 0, W, heroH);
  let y = 104;
  text((d.wordmark || "Beauty Potential Test").toUpperCase(), PAD, y, `400 28px ${F.latin}`, C.rose);
  const now = new Date();
  const date = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, "0")}.${String(now.getDate()).padStart(2, "0")}`;
  text(date, W - PAD, y, `400 28px ${F.latin}`, C.rose, "right");
  y += 50;
  text(d.appName || "ビューティポテンシャルテスト", PAD, y, `500 26px ${F.min}`, C.ink);
  text(d.gymName, W - PAD, y, `500 24px ${F.maru}`, C.sub, "right");

  y += 108;
  text("あなたの姿勢年齢", W / 2, y, `500 38px ${F.min}`, C.ink, "center");
  y += 270;
  const numFont = `400 290px ${F.latin}`;
  const unitFont = `500 48px ${F.min}`;
  const nw = width(String(d.postureAge), numFont), uw = width("歳", unitFont);
  const nx = (W - nw - uw - 12) / 2;
  text(String(d.postureAge), nx, y, numFont, C.ink);
  text("歳", nx + nw + 12, y, unitFont, C.ink);
  y += 96;
  if (diff > 0) {
    const a = `実年齢 ${d.age}歳より `, b = `+${diff}`, c = " 歳";
    const fa = `400 36px ${F.maru}`, fb = `400 66px ${F.latin}`;
    const tw = width(a, fa) + width(b, fb) + width(c, fa);
    let x = (W - tw) / 2;
    text(a, x, y, fa, C.ink); x += width(a, fa);
    text(b, x, y + 4, fb, C.rose); x += width(b, fb);
    text(c, x, y, fa, C.ink);
  } else if (diff < 0) {
    text(`実年齢 ${d.age}歳より ${-diff}歳 若い姿勢です`, W / 2, y, `400 36px ${F.maru}`, C.ink, "center");
  } else {
    text(`実年齢 ${d.age}歳と同じ`, W / 2, y, `400 36px ${F.maru}`, C.ink, "center");
  }

  // ---------- ビューティポテンシャル ----------
  y = heroH + 56;
  const pot = d.potential;
  const boxH = 250;
  ctx.fillStyle = C.white; ctx.fillRect(PAD, y, W - PAD * 2, boxH);
  text(d.words?.potentialTitle || "ビューティポテンシャル", PAD + 44, y + 70, `500 36px ${F.min}`, C.ink);
  const lead = pot.gain > 0 ? `伸びしろ ${pot.gain}歳ぶん` : "理想に近い姿勢をキープ";
  text(lead, W - PAD - 44, y + 70, `500 28px ${F.maru}`, C.rose, "right");
  const ty = y + 196;
  text("いま", PAD + 90, ty - 92, `400 24px ${F.maru}`, C.sub, "center");
  text(String(pot.now), PAD + 90, ty, `400 92px ${F.latin}`, C.sub, "center");
  text("整えると", W - PAD - 100, ty - 92, `400 24px ${F.maru}`, C.sub, "center");
  text(String(pot.goal), W - PAD - 100, ty, `400 92px ${F.latin}`, C.rose, "center");
  const bx = PAD + 170, bw = W - PAD * 2 - 360;
  ctx.fillStyle = C.rose; ctx.fillRect(bx, ty - 34, bw, 4);
  ctx.beginPath(); ctx.arc(bx + bw, ty - 32, 9, 0, Math.PI * 2); ctx.fill();
  y += boxH;

  // ---------- 姿勢タイプ ----------
  y += 92;
  text("あなたの姿勢タイプ", PAD, y, `400 28px ${F.maru}`, C.sub);
  y += 74;
  text(d.type.name, PAD, y, `500 56px ${F.min}`, C.ink);
  ctx.font = `400 31px ${F.maru}`;
  for (const ln of wrap(ctx, d.type.catch, W - PAD * 2)) { y += 54; text(ln, PAD, y, `400 31px ${F.maru}`); }
  if (d.type.note) {
    ctx.font = `400 27px ${F.maru}`;
    for (const ln of wrap(ctx, d.type.note, W - PAD * 2)) { y += 46; text(ln, PAD, y, `400 27px ${F.maru}`, "#8A6420"); }
  }

  // ---------- 写真3枚 ----------
  y += 52;
  const gap = 6, pw = (W - PAD * 2 - gap * 2) / 3, ph = pw * 1.5;
  ["front", "side", "back"].forEach((k, i) => {
    const x = PAD + i * (pw + gap);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, pw, ph); ctx.fillStyle = C.white; ctx.fill(); ctx.clip();
    const src = d.photos[k];
    if (src) {
      const s = Math.min(pw / src.width, ph / src.height);
      const w = src.width * s, h = src.height * s;
      ctx.drawImage(src, x + (pw - w) / 2, y + (ph - h) / 2, w, h);
    }
    ctx.restore();
    text(VIEW[k], x + pw / 2, y + ph + 40, `400 25px ${F.maru}`, C.sub, "center");
  });
  y += ph + 92;
  text("点線＝理想のライン　赤線＝あなたのライン", W / 2, y, `400 23px ${F.maru}`, C.sub, "center");

  // ---------- 9か所のパレット ----------
  y += 92;
  text("9か所のバランス", PAD, y, `500 38px ${F.min}`, C.ink);
  y += 34;
  const list = PAN_ORDER.map((k) => d.items.find((i) => i.key === k)).filter(Boolean);
  const rows = Math.ceil(list.length / 3);
  const cPad = 18, cGap = 10, panW = (W - PAD * 2 - cPad * 2 - cGap * 2) / 3, panH = 164;
  const caseH = cPad * 2 + rows * panH + (rows - 1) * cGap;
  ctx.fillStyle = C.nude; ctx.fillRect(PAD, y, W - PAD * 2, caseH);
  list.forEach((it, i) => {
    const x = PAD + cPad + (i % 3) * (panW + cGap);
    const py = y + cPad + Math.floor(i / 3) * (panH + cGap);
    ctx.fillStyle = C.pan[it.level]; ctx.fillRect(x, py, panW, panH);
    const fg = C.ink;
    text(SHORT_NAME[it.key], x + 22, py + 46, `500 25px ${F.maru}`, fg);
    const m = measureOf(it);
    const vf = `400 54px ${F.latin}`;
    text(m.v, x + 22, py + 112, vf, fg);
    if (m.u === "°") text("°", x + 22 + width(m.v, vf) + 2, py + 112, vf, fg);
    else text(m.u, x + 22 + width(m.v, vf) + 4, py + 112, `400 22px ${F.maru}`, fg);
    text(LEVEL[it.level], x + 22, py + 146, `400 21px ${F.maru}`, fg);
  });
  y += caseH;

  // ---------- 改善ポイント ----------
  if (tips.length) {
    y += 100;
    text(d.tips.keep ? (d.words?.tipsKeepTitle || "この美しさをキープする3つのコツ") : (d.words?.tipsTitle || "もっと綺麗になる3つのコツ"), PAD, y, `500 38px ${F.min}`, C.ink);
    y += 24;
    tips.forEach((t, i) => {
      ctx.font = `500 31px ${F.min}`;
      const ben = wrap(ctx, t.benefit, W - PAD * 2 - 180);
      const h = 172 + ben.length * 48;
      y += 26;
      ctx.fillStyle = C.white; ctx.fillRect(PAD, y, W - PAD * 2, h);
      text(`0${i + 1}`, PAD + 40, y + 92, `400 52px ${F.latin}`, C.rose);
      let ly = y + 62;
      ben.forEach((ln) => { ly += 0; text(ln, PAD + 140, ly + 22, `500 31px ${F.min}`, C.ink); ly += 48; });
      ly += 34;
      text(`${t.care}`, PAD + 140, ly, `500 26px ${F.maru}`, C.ink);
      ly += 44;
      const meta = t.years ? `${t.freq}　｜　姿勢年齢 −${t.years}歳の見込み` : t.freq;
      text(meta, PAD + 140, ly, `400 23px ${F.maru}`, C.sub);
      y += h;
    });
  }

  // ---------- 注意書き ----------
  y += 76;
  const notes = [
    "※姿勢年齢は、9か所のずれの大きさを年齢に置きかえた、このテスト独自の目安です。体の年齢や健康状態をあらわすものではありません。",
    "※「整えると」の年齢や「−◯歳の見込み」は、整った場合の目安です。効果を約束するものではありません。",
    "※写真から出した、だいたいの目安です。病院の診断ではありません。",
  ];
  ctx.font = `400 22px ${F.maru}`;
  notes.forEach((n, i) => {
    wrap(ctx, n, W - PAD * 2).forEach((ln, j) => {
      if (i || j) y += 36;
      text(ln, PAD, y, `400 22px ${F.maru}`, C.sub);
    });
    y += 8;
  });
  y += 68;

  const out = document.createElement("canvas");
  out.width = W;
  out.height = Math.ceil(y);
  out.getContext("2d").drawImage(cv, 0, 0);
  return out;
}

export function toBlob(canvas, type = "image/jpeg", q = 0.9) {
  return new Promise((ok) => canvas.toBlob(ok, type, q));
}
