// 题库批量导入：解析表格文本并逐题检查。只解析，不写数据库。
const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg)$/i;
const LETTERS = ["A", "B", "C", "D"];
const NO_ANSWER = /^(majority|majority_choice|多数派|无|-)$/i;

/** 拆成行和单元格。Excel 粘贴的内容用 Tab 分隔，带换行的单元格会用双引号包住 */
function parseCells(text) {
  const raw = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!raw.includes("\t")) return raw.split("\n").map((l, i) => ({ line: i + 1, cells: l.split("|") }));
  const rows = [];
  let cells = [], cell = "", quoted = false, line = 1, start = 1;
  const endRow = () => { rows.push({ line: start, cells: [...cells, cell] }); cells = []; cell = ""; };
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quoted) {
      if (c === '"' && raw[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else { if (c === "\n") line++; cell += c; }
    } else if (c === '"' && cell === "" && /^"(?:[^"]|"")*"(?=[\t\n]|$)/.test(raw.slice(i))) quoted = true;
    else if (c === "\t") { cells.push(cell); cell = ""; }
    else if (c === "\n") { endRow(); line++; start = line; }
    else cell += c;
  }
  endRow();
  return rows;
}

/** 文件名比对：忽略大小写和路径；macOS 的文件名是分解形式，统一成 NFC */
const nameKey = (s) => String(s || "").normalize("NFC").trim().replace(/^.*[\\/]/, "").toLowerCase();
const stem = (s) => nameKey(s).replace(/\.[^.]+$/, "");

function findFile(wanted, files, ext) {
  const exact = files.find((f) => nameKey(f) === nameKey(wanted));
  if (exact) return exact;
  if (/\.[a-z0-9]{2,4}$/i.test(wanted.trim())) return null;
  // 没写扩展名时，按主文件名找唯一的一个
  const same = files.filter((f) => ext.test(f) && stem(f) === nameKey(wanted));
  return same.length === 1 ? same[0] : null;
}

/**
 * 列顺序：题干 选项A 选项B 选项C 选项D 正确答案 分值 时限秒 图片 音频
 * @param files 已选中的素材文件名
 */
export function parseQuestionBank(text, files = []) {
  const used = new Set();
  const questions = [];
  for (const { line, cells } of parseCells(text)) {
    const c = cells.map((s) => s.trim());
    if (c.every((s) => !s) || c[0] === "题干") continue;
    const [title, , , , , answer = "", points = "", seconds = "", image = "", audio = ""] = c;
    const errors = [];
    const options = LETTERS.map((id, i) => ({ id, label: c[i + 1] || "" })).filter((o) => o.label);
    if (!title) errors.push("没有填题干");
    if (options.length === 1) errors.push("只有 1 个选项，选择题至少要 2 个，填空题应全部留空");

    let type = "fill_in_blank", correct = "";
    if (options.length >= 2) {
      const letter = answer.toUpperCase();
      if (!answer || NO_ANSWER.test(answer)) type = "majority_choice";
      else {
        type = "choice";
        correct = letter;
        if (!LETTERS.includes(letter)) errors.push(`正确答案“${answer}”无效，应填 A、B、C、D 中的一个`);
        else if (!options.some((o) => o.id === letter)) errors.push(`正确答案是 ${letter}，但选项 ${letter} 是空的`);
      }
    } else if (!options.length) {
      const accepted = answer.split(/[,，/]/).map((s) => s.trim()).filter(Boolean);
      if (!accepted.length) errors.push("没有选项也没有答案");
      correct = JSON.stringify(accepted);
    }

    const positive = (value, name, fallback) => {
      if (!value) return fallback;
      const n = Number(value);
      if (Number.isInteger(n) && n > 0) return n;
      errors.push(`${name}“${value}”应为正整数`);
      return fallback;
    };
    const media = (value, name, ext, formats) => {
      if (!value) return "";
      const file = findFile(value, files, ext);
      if (!file) errors.push(`没有选中${name}文件“${value}”`);
      else if (!ext.test(file)) errors.push(`“${file}”不是支持的${name}格式（${formats}）`);
      else { used.add(file); return file; }
      return "";
    };
    questions.push({
      line, title, type, options, correct, errors,
      points: positive(points, "分值", 10),
      seconds: positive(seconds, "时限", 30),
      image: media(image, "图片", IMAGE_EXT, "JPG、PNG、WebP、GIF"),
      audio: media(audio, "音频", AUDIO_EXT, "MP3、M4A、AAC、WAV、OGG"),
    });
  }
  return { questions, unusedFiles: files.filter((f) => !used.has(f)) };
}
