// 「もっと綺麗になる」ための改善ポイント
// 測定項目ごとに、見た目がどう変わるか・自分でできるケア・頻度・日常のコツをまとめる。
// 医療的な表現（治る・改善する・診断）は使わない。

const TIPS = {
  head: {
    benefit: "横顔のあごラインがすっきりして、首が長く見えます",
    care: "あご引きエクササイズ",
    steps: ["壁に背中と後頭部をつけて立つ", "あごを軽く引いて、後頭部で壁を5秒押す", "ふっと力を抜く。これを10回"],
    freq: "1日2セット。スマホを見たあとに",
    habit: "スマホは胸の前ではなく、目の高さまで上げて見る",
  },
  trunkFwd: {
    benefit: "デコルテが開いて、バストラインと二の腕がすっきり見えます",
    care: "胸ひらきストレッチ",
    steps: ["両手を背中で組む", "肩甲骨を寄せて、胸を斜め上へ向ける", "気持ちよく伸びたところで20秒。3回"],
    freq: "1日1回。お風呂上がりがおすすめ",
    habit: "座るときはお尻の骨で座り、画面を少し高くする",
  },
  trunkBack: {
    benefit: "お腹まわりがすっきりして、立ち姿がまっすぐに見えます",
    care: "壁立ちリセット",
    steps: ["かかと・お尻・背中・後頭部を壁につける", "腰と壁のすき間が手のひら1枚分になるよう、お腹を軽く引く", "そのまま30秒、ゆっくり呼吸"],
    freq: "1日1回。朝の身支度のついでに",
    habit: "壁や机に寄りかかって立たない",
  },
  pelvisFwd: {
    benefit: "下腹のぽっこりが目立たず、ヒップが上がって見えます",
    care: "ヒップリフト",
    steps: ["あお向けで膝を立てる", "お尻をしめて持ち上げ、肩から膝を一直線に", "3秒キープしてゆっくり下ろす。10回"],
    freq: "1日1セット。寝る前に",
    habit: "片足に体重をのせて立たない。両足に均等に",
  },
  pelvisBack: {
    benefit: "お腹がぺたんと見えて、脚がまっすぐ長く見えます",
    care: "太もも前のストレッチ",
    steps: ["片膝立ちになる", "お尻をキュッとしめたまま、体を少し前へ", "太ももの前が伸びたら20秒。左右2回ずつ"],
    freq: "1日1回",
    habit: "立つときは、おへそを軽く引き上げる意識を",
  },
  kneeBent: {
    benefit: "脚がまっすぐ、長く見えます",
    care: "ふくらはぎ・もも裏ストレッチ",
    steps: ["階段などの段差につま先をのせる", "かかとをゆっくり下ろして膝を伸ばす", "20秒キープ。左右とも"],
    freq: "1日1回",
    habit: "ヒールの高い靴が続いた日は、ストレッチを長めに",
  },
  kneeBack: {
    benefit: "ふくらはぎがすっきり、脚のラインがなめらかに見えます",
    care: "膝ゆるめ立ち",
    steps: ["膝をピンと伸ばしきらず、ほんの少しゆるめる", "足の裏のまん中に体重をのせる", "その感覚のまま30秒立つ"],
    freq: "毎日。信号待ちや歯みがき中に",
    habit: "膝を後ろに押しこむ「休め」の立ち方をやめる",
  },
  shoulder: {
    benefit: "肩のラインがそろって、服がきれいに着こなせます",
    care: "肩すくめリセット",
    steps: ["両肩を耳に近づけるように上げて5秒", "一気に力を抜いてストンと落とす", "これを5回"],
    freq: "1日2回。仕事の合間に",
    habit: "バッグは左右交互に持つ。頬杖をつかない",
  },
  pelvisTilt: {
    benefit: "スカートやパンツのすそがまっすぐになり、脚の長さがそろって見えます",
    care: "お尻のストレッチ（4の字）",
    steps: ["イスに座り、片方の足首を反対の膝にのせる", "背すじを伸ばしたまま体を前へ倒す", "お尻が伸びたら20秒。左右とも"],
    freq: "1日1回",
    habit: "脚を組まない。片足重心で立たない",
  },
  headTilt: {
    benefit: "顔がまっすぐ正面を向き、写真写りがよくなります",
    care: "首の横ストレッチ",
    steps: ["背すじを伸ばして座る", "頭をゆっくり真横に倒す（耳を肩に近づける）", "20秒ずつ左右。つっぱる側を長めに"],
    freq: "1日1回",
    habit: "スマホを見るとき、首をかしげない",
  },
  shift: {
    benefit: "立ち姿がまっすぐに見え、脚のラインが左右そろいます",
    care: "両足均等立ち",
    steps: ["足を腰幅に開いて立つ", "両足の親指・小指・かかとの3点に、均等に体重をのせる", "鏡の前で30秒キープ"],
    freq: "毎日。鏡を見るたびに",
    habit: "片足に体重をあずけて立たない",
  },
  spine: {
    benefit: "背中のラインがまっすぐになり、後ろ姿が若々しく見えます",
    care: "体の横伸ばし",
    steps: ["両手を頭の上で組む", "息を吐きながら、体をゆっくり真横に倒す", "20秒ずつ左右。つっぱる側を長めに"],
    freq: "1日1回",
    habit: "座るとき、片側のひじかけにもたれない",
  },
};

// 項目（とずれの向き）から、使うケアを選ぶ
function tipKey(it) {
  if (it.key === "trunk") return it.signed < 0 ? "trunkBack" : "trunkFwd";
  if (it.key === "pelvis") return it.signed > 0 ? "pelvisFwd" : "pelvisBack";
  if (it.key === "knee") return it.signed < 0 ? "kneeBack" : "kneeBent";
  return it.key;
}

// 気になる項目の上位3つ。どれも良好なら「キープのための3つ」を返す
// 気になる項目が3つに満たないときは、年齢とともに崩れやすい場所の「予防ケア」で埋める
const KEEP = ["trunkFwd", "pelvisBack", "head"];

export function pickTips(items) {
  const on = items.filter((i) => i.level > 0).sort((a, b) => b.penalty - a.penalty).slice(0, 3);
  const list = on.map((it) => ({ ...TIPS[tipKey(it)], key: tipKey(it), title: it.title, years: Math.max(0.5, Math.round(it.penalty * 2) / 2) }));
  for (const k of KEEP) {
    if (list.length >= 3) break;
    if (!list.some((t) => t.key === k)) list.push({ ...TIPS[k], key: k, title: null, prevent: true, years: 0 });
  }
  return { keep: on.length === 0, list };
}

// 項目の短い名前（パレットの小さな枠に入れる用）
export const SHORT_NAME = {
  shoulder: "肩の高さ", pelvisTilt: "骨盤の高さ", headTilt: "頭の傾き", shift: "重心",
  head: "頭の位置", trunk: "背中・肩", pelvis: "骨盤の位置", knee: "膝", spine: "背骨",
};
