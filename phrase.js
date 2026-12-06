// 日本語の文を「意味のまとまり（文節）」に区切る。
// 画面では区切りの位置にだけ <wbr> を入れ、CSS の word-break: keep-all と組み合わせて
// 「伸び / しろ」「お / 伝え」のような言葉の途中での改行を防ぐ。
// （word-break: auto-phrase は iPhone の Safari では効かないため、自前で区切る）

const SEG = typeof Intl !== "undefined" && Intl.Segmenter
  ? new Intl.Segmenter("ja", { granularity: "word" }) : null;

const JA = /[぀-ヿ一-鿿]/;
const HIRA = /[ぁ-ゟ]/;
const HIRA_ONLY = /^[ぁ-ゟー]+$/;
// 中身の文字（漢字・カタカナ・英数字）。これどうしは複合語としてつなげる（スマホ、姿勢年齢、Tシャツ）
const CONTENT = /[゠-ヿ一-鿿々A-Za-z0-9０-９]/;
const PUNCT = /[、。！？!?]/;
const OPEN = /^[（「『【〔〈《(\[［“‘]/;
const CLOSE_END = /[）」』】〕〉》)\]］”’]$/;
const ATTACH = /^[、。，．・：；！？!?）」』】〕〉》)\]］”’…‥ー〜～%％\s]/;
// ひらがなでも、ここから始まる語は前の言葉の一部（助動詞・助詞など）なので切らない
const AUX = /^(ます|ませ|まし|ない|なく|なかっ|なけれ|てい|てお|てし|てく|られ|れる|れま|せる|させ|たい|たら|たり|ても|でも|ので|のに|から|まで|より|ほど|など|だけ|しか|ばかり|くらい|ぐらい|こと|もの|ところ|よう|そう|です|でし|だっ|だろ|なら|ため|つつ|ながら|ずつ|ごと|すぎ|やす|にく|かた|がち)/;

function canBreak(cur, s) {
  const last = cur.slice(-1), first = s[0];
  if (ATTACH.test(s)) return false;                 // 句読点・閉じかっこは前につける
  if (cur.length === 1 && !PUNCT.test(last)) return false; // 1文字だけで行末に残さない
  if (PUNCT.test(last)) return true;                // 「、」「。」のあと
  if (OPEN.test(first)) return true;                // 開きかっこの前
  if (/[（「『【〔〈《(\[［“‘]$/.test(cur)) return false;
  if (CLOSE_END.test(cur)) return !HIRA.test(first);
  if (/[おご]$/.test(cur) && CONTENT.test(first)) return false; // お伝え・ご相談・お尻
  if (/か$/.test(cur) && /^[所月]/.test(s)) return false; // 9か所・3か月
  if (/^方/.test(s)) return false;                   // 撮り方・立ち方
  if (/[\u4E00-\u9FFF][りみきしっちけびいえぎ]$/.test(cur) && /^[\u4E00-\u9FFF]/.test(s)) return false; // 撮り直す・反り腰・突き出る
  if (HIRA.test(last) && CONTENT.test(first)) return true;  // 助詞・送りがなのあとに次の言葉
  if (/[がをにでとはもへやの]$/.test(cur) && HIRA_ONLY.test(s) && s.length >= 3 && !AUX.test(s)) return true; // 〜が|すっきり
  return false;
}

export function phrases(text) {
  if (!SEG || !JA.test(text)) return [text];
  const out = [];
  let cur = "";
  for (const { segment: s } of SEG.segment(text)) {
    if (cur && canBreak(cur, s)) { out.push(cur); cur = s; }
    else cur += s;
  }
  if (cur) out.push(cur);
  return out;
}

// ---------- 画面の文字に <wbr> を入れる ----------
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "TITLE", "OPTION", "INPUT", "CANVAS"]);
const done = new WeakSet();

function fixText(node) {
  if (done.has(node)) return;
  done.add(node);
  const p = node.parentNode;
  if (!p || SKIP.has(p.nodeName) || p.closest?.("svg")) return;
  const parts = phrases(node.data);
  if (parts.length < 2) return;
  const frag = document.createDocumentFragment();
  parts.forEach((t, i) => {
    if (i) frag.appendChild(document.createElement("wbr"));
    const tn = document.createTextNode(t);
    done.add(tn);
    frag.appendChild(tn);
  });
  p.replaceChild(frag, node);
}

function walk(root) {
  if (root.nodeType === 3) { fixText(root); return; }
  if (root.nodeType !== 1 || SKIP.has(root.nodeName)) return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const list = [];
  while (tw.nextNode()) if (JA.test(tw.currentNode.data)) list.push(tw.currentNode);
  list.forEach(fixText);
}

export function startPhraseBreaks(root = document.body) {
  if (!SEG) return;
  walk(root);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") { done.delete(m.target); fixText(m.target); }
      else m.addedNodes.forEach(walk);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}
