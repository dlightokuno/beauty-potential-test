// ===== お店ごとに書き換える設定 =====
// 【】の部分を実際の情報に差し替えてください。
// （「教えて、ゆーさん」用の設定は ../variants/yusan/config.js にあります）

export const CONFIG = {
  // 名前（最初の画面の下・結果の案内・保存画像に表示）
  gymName: "D／LIGHT",

  // 結果画面のいちばん下のボタンの飛び先（予約フォーム・予約システムのURL）
  bookingUrl: "https://book.squareup.com/appointments/jqg8slb8u0tfya/location/L7PXPNPQZ5DK2/services/FWAMEEOBMGXZHUNLBHNCTKZQ", // Square「★LINE友達限定★ビューティポテンシャル特典｜80分体験」

  // そのボタンの文言
  bookingLabel: "体験トレーニングを予約する",

  // 「LINEに戻る」の飛び先（公式LINEのURL。@から始まるIDを入れる）
  // ボタンの飛び先と同じなら、「LINEに戻る」は出さない
  lineUrl: "https://lin.ee/v4NK1TV", // D／LIGHT の公式LINE（LPと同じ）

  // 結果画面の案内の見出しと文章（{name} は上の名前に置きかわる）
  ctaTitle: "プロと一緒なら、もっと早く",
  ctaLead: "写真でわかるのは「どこがずれているか」まで。なぜずれたのか、どう整えればいいのかは人によってちがいます。{name}の体験トレーニングでは、トレーナーがあなたの体を直接見て、あなたに合った整え方をお伝えします。",

  // 「結果を画像で保存」の下の説明
  saveNote: "写真3枚と結果を1枚の画像にまとめて、スマホに保存できます。体験トレーニングのときに見せていただくと、より詳しくお話しできます。",

  // カメラのタイマーの最初の秒数（0・5・10 のどれか。0 は人に撮ってもらうとき用。画面でも切り替えられる）
  timerSeconds: 5,
};
