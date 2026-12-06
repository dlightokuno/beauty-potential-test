// 姿勢タイプの判定と説明
// 横から見た前後のずれ（頭・肩・骨盤・膝）と、正面・後ろの左右差から1つに決める

export const TYPES = {
  nekoze: {
    name: "猫背タイプ",
    catch: "背中が丸まって、肩が前に入っているタイプです。",
    look: "背が低く見える。疲れて見える。あごのラインがぼやけやすい。",
    trouble: "肩こり・首こり。呼吸が浅くなりやすい。",
    habit: "デスクワーク、下を向いてスマホを見る時間が長い。",
    point: "かたくなった胸の前をゆるめて、背中の筋肉を使えるようにすると戻りやすくなります。",
    shape: [12, 8, 0, 0], // 頭・肩・骨盤・膝が、理想の線より何ミリ前か（図用）
  },
  sori: {
    name: "反り腰タイプ",
    catch: "腰が反って、お尻が後ろに出ているタイプです。",
    look: "お腹がぽっこり出て見える。お尻が後ろに突き出て見える。",
    trouble: "腰のはり。太ももの前がパンパンになりやすい。",
    habit: "ヒールの靴をよくはく。立ち仕事が多い。お腹に力が入っていない。",
    point: "太ももの前と腰をゆるめて、お腹とお尻の筋肉を使えるようにすると戻りやすくなります。",
    shape: [3, -2, -9, 0],
  },
  nekozeSori: {
    name: "猫背＋反り腰タイプ",
    catch: "背中は丸いのに、腰は反っている「ねじれ」タイプです。",
    look: "上半身は丸く、お腹とお尻は出て見える。",
    trouble: "肩こりと腰のはりの両方が出やすい。",
    habit: "座りっぱなしの時間が長く、立つと腰だけで体を支えている。",
    point: "背中と腰、両方からバランスを整える必要があります。自己流のストレッチだけでは戻りにくいタイプです。",
    shape: [12, 7, -8, 0],
  },
  sway: {
    name: "スウェイバックタイプ",
    catch: "骨盤が前に出て、上半身が後ろにもたれているタイプです。",
    look: "下腹がぽっこり出る。お尻が平らに見える。膝が反りやすい。",
    trouble: "腰や膝のはり。太ももの外側が張りやすい。",
    habit: "片足に体重をかけて立つ。壁や机に寄りかかって立つ。",
    point: "お尻とお腹の奥の筋肉を目覚めさせて、骨盤を体の真ん中に戻していきます。",
    shape: [9, -6, 9, -4],
  },
  sumaho: {
    name: "スマホ首タイプ",
    catch: "体はまっすぐなのに、頭だけが前に出ているタイプです。",
    look: "横顔のあごのラインがぼやける。首が短く見える。",
    trouble: "首こり。頭が重く感じやすい。",
    habit: "スマホやパソコンを見る時間が長い。",
    point: "首の後ろをゆるめて、頭を肩の上に戻す力をつけていきます。",
    shape: [13, 0, 0, 0],
  },
  lr: {
    name: "左右アンバランスタイプ",
    catch: "前後よりも、左右のかたよりが目立つタイプです。",
    look: "肩の高さや、服のすそが左右でずれる。",
    trouble: "片側だけがこる、はる。",
    habit: "バッグをいつも同じ側で持つ。脚を組む。片足に体重をかけて立つ。",
    point: "使いすぎている側をゆるめて、使えていない側を目覚めさせていきます。",
    shape: null, // 正面の図で描く
  },
  balance: {
    name: "バランスタイプ",
    catch: "大きなかたよりがない、理想に近いタイプです。",
    look: "すっきりと、実際の身長どおりに見えやすい。",
    trouble: "今のところ、姿勢からくる負担は少なめです。",
    habit: "体の使い方に大きな癖がない状態です。",
    point: "この状態をキープできる筋力と体の使い方を、いまのうちに身につけておくのがおすすめです。",
    shape: [0, 0, 0, 0],
  },
};

const LR_KEYS = ["shoulder", "pelvisTilt", "headTilt", "shift", "spine"];
const SAG_KEYS = ["head", "trunk", "pelvis", "knee"];

export function classify(items) {
  const g = (k) => items.find((i) => i.key === k);
  const on = (it) => it && it.level > 0;
  const head = g("head"), trunk = g("trunk"), pelvis = g("pelvis");

  let id = null;
  if (on(pelvis) && pelvis.signed > 0) id = "sway";
  else if (on(pelvis) && pelvis.signed < 0) id = on(trunk) && trunk.signed > 0 ? "nekozeSori" : "sori";
  else if (on(trunk) && trunk.signed > 0) id = "nekoze";
  else if (on(trunk) && trunk.signed < 0) id = "sway";
  else if (on(head)) id = "sumaho";

  // 前後のずれより、左右のかたよりのほうが大きければ「左右アンバランス」
  const lr = items.filter((i) => LR_KEYS.includes(i.key));
  const lrScore = lr.reduce((a, i) => a + i.penalty, 0);
  const sagScore = items.filter((i) => SAG_KEYS.includes(i.key)).reduce((a, i) => a + i.penalty, 0);
  if (lrScore >= 3 && lrScore > sagScore) id = "lr";
  if (!id) id = "balance";

  // 左右のかたよりが「おまけ」としてあれば一言そえる
  const lrOn = lr.filter((i) => i.level > 0).map((i) => SHORT[i.key]);
  const note = id !== "lr" && lrOn.length ? `左右のかたよりも少しあります（${lrOn.join("・")}）。` : "";
  return { id, ...TYPES[id], note };
}

const SHORT = { shoulder: "肩の高さ", pelvisTilt: "骨盤の高さ", headTilt: "頭の傾き", shift: "体の重心", spine: "背骨の傾き" };

// タイプのかんたんな図（SVG文字列）
export function typeFigure(id) {
  const t = TYPES[id];
  const ideal = "#3F7D6B", mine = "#B8434F";
  if (!t.shape) {
    // 左右アンバランス：正面から見た図
    return `<svg viewBox="0 0 120 220" class="type-fig" aria-hidden="true">
      <line x1="60" y1="6" x2="60" y2="214" stroke="${ideal}" stroke-dasharray="4 4"/>
      <circle cx="58" cy="28" r="14" fill="none" stroke="${mine}" stroke-width="2"/>
      <path d="M32 52 L86 60 M40 116 L80 110 M59 56 L61 113 M44 114 L46 206 M76 111 L74 206" fill="none" stroke="${mine}" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`;
  }
  const [h, s, p, k] = t.shape.map((v) => v * 1.6);
  const x = 56;
  const pts = [[x + h, 34], [x + s, 60], [x + p, 118], [x + k, 164], [x, 206]];
  const path = pts.map((q, i) => (i ? "L" : "M") + q.join(" ")).join(" ");
  return `<svg viewBox="0 0 120 220" class="type-fig" aria-hidden="true">
    <line x1="${x}" y1="6" x2="${x}" y2="214" stroke="${ideal}" stroke-dasharray="4 4"/>
    <circle cx="${x + h + 4}" cy="22" r="13" fill="none" stroke="${mine}" stroke-width="2"/>
    <path d="${path} M${x} 206 H${x + 18}" fill="none" stroke="${mine}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    ${pts.slice(0, 4).map(([a, b]) => `<circle cx="${a}" cy="${b}" r="3.2" fill="${mine}"/>`).join("")}
  </svg>`;
}
