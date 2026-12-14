// boss-line-unsent — one line to your boss you'd never send.
//
// The entry is a single line (134 of the allowed 200 characters). This
// program writes it to /output/entry.txt for the judge, and renders three
// poster screenshots of the unsent draft with a small stdlib-only PNG
// rasterizer (node:zlib + a 5x7 bitmap font), so the repository shows the
// moment the line came from: a 2:14am office, an AI notetaker's summary,
// and a message that was typed, stared at, and deleted.
//
// No dependencies. Deterministic: same bytes on every run.

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const LINE =
  'Your AI notetaker called our 1:1 a "productive alignment session"; ' +
  'you talked for 47 of the 50 minutes and I said "sounds good" twice.';

// ---------------------------------------------------------------- palette
const INK = [16, 20, 38]; // deep navy ink
const NIGHT_TOP = [9, 13, 32];
const NIGHT_BOT = [27, 34, 64];
const CREAM = [255, 246, 226];
const PAPER = [250, 248, 240];
const AMBER = [255, 176, 66];
const RED = [224, 64, 64];
const TEAL = [45, 196, 182];
const GREY = [148, 156, 184];
const DARK_PANEL = [18, 24, 48];

// ------------------------------------------------------------------- font
// 5x7 bitmap glyphs, one string of 7 rows joined by "/". Display text is
// uppercased; the judged line itself keeps its natural case in entry.txt.
const GLYPHS = {
  A: "01110/10001/10001/11111/10001/10001/10001",
  B: "11110/10001/10001/11110/10001/10001/11110",
  C: "01110/10001/10000/10000/10000/10001/01110",
  D: "11100/10010/10001/10001/10001/10010/11100",
  E: "11111/10000/10000/11110/10000/10000/11111",
  F: "11111/10000/10000/11110/10000/10000/10000",
  G: "01110/10001/10000/10111/10001/10001/01111",
  H: "10001/10001/10001/11111/10001/10001/10001",
  I: "01110/00100/00100/00100/00100/00100/01110",
  J: "00111/00010/00010/00010/00010/10010/01100",
  K: "10001/10010/10100/11000/10100/10010/10001",
  L: "10000/10000/10000/10000/10000/10000/11111",
  M: "10001/11011/10101/10101/10001/10001/10001",
  N: "10001/11001/10101/10011/10001/10001/10001",
  O: "01110/10001/10001/10001/10001/10001/01110",
  P: "11110/10001/10001/11110/10000/10000/10000",
  Q: "01110/10001/10001/10001/10101/10010/01101",
  R: "11110/10001/10001/11110/10100/10010/10001",
  S: "01111/10000/10000/01110/00001/00001/11110",
  T: "11111/00100/00100/00100/00100/00100/00100",
  U: "10001/10001/10001/10001/10001/10001/01110",
  V: "10001/10001/10001/10001/10001/01010/00100",
  W: "10001/10001/10001/10101/10101/10101/01010",
  X: "10001/01010/00100/00100/00100/01010/10001",
  Y: "10001/10001/01010/00100/00100/00100/00100",
  Z: "11111/00001/00010/00100/01000/10000/11111",
  "0": "01110/10001/10011/10101/11001/10001/01110",
  "1": "00100/01100/00100/00100/00100/00100/01110",
  "2": "01110/10001/00001/00010/00100/01000/11111",
  "3": "11111/00010/00100/00010/00001/10001/01110",
  "4": "00010/00110/01010/10010/11111/00010/00010",
  "5": "11111/10000/11110/00001/00001/10001/01110",
  "6": "00110/01000/10000/11110/10001/10001/01110",
  "7": "11111/00001/00010/00100/01000/01000/01000",
  "8": "01110/10001/10001/01110/10001/10001/01110",
  "9": "01110/10001/10001/01111/00001/00010/01100",
  ".": "00000/00000/00000/00000/00000/01100/01100",
  ",": "00000/00000/00000/00000/01100/00100/01000",
  "'": "00100/00100/01000/00000/00000/00000/00000",
  '"': "01010/01010/01010/00000/00000/00000/00000",
  "!": "00100/00100/00100/00100/00100/00000/00100",
  "?": "01110/10001/00001/00010/00100/00000/00100",
  "-": "00000/00000/00000/01110/00000/00000/00000",
  ":": "00000/01100/01100/00000/01100/01100/00000",
  ";": "00000/01100/01100/00000/01100/00100/01000",
  "(": "00010/00100/01000/01000/01000/00100/00010",
  ")": "01000/00100/00010/00010/00010/00100/01000",
  "/": "00001/00001/00010/00100/01000/10000/10000",
  "%": "11001/11010/00010/00100/01000/01011/10011",
  "+": "00000/00100/00100/01110/00100/00100/00000",
  "=": "00000/00000/01110/00000/01110/00000/00000",
  ">": "01000/00100/00010/00001/00010/00100/01000",
  "<": "00010/00100/01000/10000/01000/00100/00010",
  "#": "01010/01010/11111/01010/11111/01010/01010",
  " ": "00000/00000/00000/00000/00000/00000/00000",
};

// ----------------------------------------------------------------- canvas
function makeCanvas(w, h) {
  const px = Buffer.alloc(w * h * 3);
  const cv = { w, h, px };
  cv.set = (x, y, c) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 3;
    px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
  };
  cv.rect = (x, y, rw, rh, c) => {
    for (let j = Math.max(0, y); j < Math.min(h, y + rh); j++)
      for (let i = Math.max(0, x); i < Math.min(w, x + rw); i++) cv.set(i, j, c);
  };
  cv.roundRect = (x, y, rw, rh, r, c) => {
    for (let j = y; j < y + rh; j++)
      for (let i = x; i < x + rw; i++) {
        const dx = Math.max(x + r - i, i - (x + rw - r - 1), 0);
        const dy = Math.max(y + r - j, j - (y + rh - r - 1), 0);
        if (dx * dx + dy * dy <= r * r) cv.set(i, j, c);
      }
  };
  cv.circle = (cx, cy, r, c) => {
    for (let j = cy - r; j <= cy + r; j++)
      for (let i = cx - r; i <= cx + r; i++)
        if ((i - cx) * (i - cx) + (j - cy) * (j - cy) <= r * r) cv.set(i, j, c);
  };
  cv.ring = (cx, cy, r, t, c) => {
    for (let j = cy - r; j <= cy + r; j++)
      for (let i = cx - r; i <= cx + r; i++) {
        const d = Math.sqrt((i - cx) * (i - cx) + (j - cy) * (j - cy));
        if (d <= r && d > r - t) cv.set(i, j, c);
      }
  };
  cv.line = (x0, y0, x1, y1, t, c) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= steps; s++) {
      const x = x0 + ((x1 - x0) * s) / steps;
      const y = y0 + ((y1 - y0) * s) / steps;
      cv.circle(Math.round(x), Math.round(y), Math.floor(t / 2), c);
    }
  };
  cv.gradient = (top, bot) => {
    for (let j = 0; j < h; j++) {
      const f = j / (h - 1);
      const c = [
        Math.round(top[0] + (bot[0] - top[0]) * f),
        Math.round(top[1] + (bot[1] - top[1]) * f),
        Math.round(top[2] + (bot[2] - top[2]) * f),
      ];
      cv.rect(0, j, w, 1, c);
    }
  };
  // Text: scale = pixels per glyph cell. Advance is 6 cells per character.
  cv.textW = (s, scale) => s.length * 6 * scale - scale;
  cv.text = (s, x, y, scale, c) => {
    let cx = x;
    for (const raw of s.toUpperCase()) {
      const glyph = GLYPHS[raw] || GLYPHS["?"];
      const rows = glyph.split("/");
      for (let r = 0; r < 7; r++)
        for (let col = 0; col < 5; col++)
          if (rows[r][col] === "1")
            cv.rect(cx + col * scale, y + r * scale, scale, scale, c);
      cx += 6 * scale;
    }
    return cx - x;
  };
  cv.textCentered = (s, cx, y, scale, c) =>
    cv.text(s, Math.round(cx - cv.textW(s, scale) / 2), y, scale, c);
  return cv;
}

// --------------------------------------------------------------- PNG out
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++)
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(cv) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cv.w, 0);
  ihdr.writeUInt32BE(cv.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB
  const raw = Buffer.alloc(cv.h * (1 + cv.w * 3));
  for (let j = 0; j < cv.h; j++) {
    raw[j * (1 + cv.w * 3)] = 0; // filter: none
    cv.px.copy(raw, j * (1 + cv.w * 3) + 1, j * cv.w * 3, (j + 1) * cv.w * 3);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- scene bits
// A 2am office window: blinds, a moon, lit windows in the tower opposite.
function officeWindow(cv, x, y, w, h) {
  cv.roundRect(x, y, w, h, 10, [13, 18, 42]);
  cv.circle(x + w - 52, y + 52, 26, [240, 238, 214]); // moon
  cv.circle(x + w - 64, y + 44, 22, [13, 18, 42]); // crescent bite
  for (let i = 0; i < 46; i++) {
    // deterministic pseudo-random lit windows / stars
    const sx = x + 14 + ((i * 137) % (w - 28));
    const sy = y + 16 + ((i * 89) % (h - 60));
    cv.rect(sx, sy, 5, 7, i % 5 === 0 ? AMBER : [70, 84, 130]);
  }
  for (let j = y + 8; j < y + h - 6; j += 26) cv.rect(x + 6, j, w - 12, 5, [22, 30, 60]);
  cv.rect(x, y, w, 6, [38, 48, 84]);
  cv.rect(x, y + h - 6, w, 6, [38, 48, 84]);
  cv.rect(x, y, 6, h, [38, 48, 84]);
  cv.rect(x + w - 6, y, 6, h, [38, 48, 84]);
  cv.rect(x + Math.floor(w / 2) - 3, y, 6, h, [38, 48, 84]);
}

// Talk-time bar: the whole meeting in one strip. Boss 47, me the rest.
function talkBar(cv, x, y, w) {
  const bossW = Math.round((w * 47) / 50);
  cv.roundRect(x, y, w, 34, 8, [30, 38, 72]);
  cv.roundRect(x, y, bossW, 34, 8, RED);
  cv.rect(x + bossW - 10, y, 10, 34, RED);
  cv.roundRect(x + bossW, y, w - bossW, 34, 8, TEAL);
  cv.text("BOSS 47:00", x + 16, y + 8, 3, CREAM);
  cv.text("ME", x + bossW + 10, y + 8, 3, INK);
}

function stamp(cv, x, y, word, c) {
  const scale = 5;
  const w = cv.textW(word, scale) + 44;
  const h = 7 * scale + 30;
  for (let t = 0; t < 5; t++) {
    cv.rect(x + t, y + t, w - 2 * t, 3, c);
    cv.rect(x + t, y + h - 3 - t, w - 2 * t, 3, c);
    cv.rect(x + t, y + t, 3, h - 2 * t, c);
    cv.rect(x + w - 3 - t, y + t, 3, h - 2 * t, c);
  }
  cv.text(word, x + 22, y + 15, scale, c);
  return { w, h };
}

// ------------------------------------------------------------ screenshot 1
// Hero: the unsent bubble, huge, over a dark office.
function shotHero() {
  const cv = makeCanvas(1280, 800);
  cv.gradient(NIGHT_TOP, NIGHT_BOT);
  officeWindow(cv, 952, 56, 272, 360);
  // desk silhouette + a cold mug along the bottom
  cv.rect(0, 716, 1280, 84, [8, 10, 24]);
  cv.roundRect(856, 656, 52, 48, 6, [200, 84, 60]); // mug, clear of the stamp
  cv.ring(920, 680, 16, 6, [200, 84, 60]);
  cv.line(872, 640, 866, 616, 4, GREY); // steam
  cv.line(892, 640, 898, 612, 4, GREY);

  cv.text("2:14 AM - DRAFT, NOT SENT", 64, 52, 3, AMBER);
  cv.text("TO: BOSS", 64, 92, 3, GREY);

  // the bubble
  cv.roundRect(64, 140, 1088, 448, 28, CREAM);
  // bubble tail, bottom-left
  for (let i = 0; i < 44; i++) cv.rect(150 + i, 588 + i, 60 - i, 2, CREAM);

  const lines = [
    [["YOUR AI NOTETAKER CALLED", INK]],
    [["OUR 1:1 A ", INK], ['"PRODUCTIVE', RED]],
    [['ALIGNMENT SESSION";', RED]],
    [["YOU TALKED FOR ", INK], ["47", RED], [" OF THE", INK]],
    [["50 MINUTES. I SAID", INK]],
    [['"SOUNDS GOOD" ', TEAL], ["TWICE.", INK]],
  ];
  let ly = 178;
  for (const segments of lines) {
    let lx = 112;
    for (const [s, c] of segments) lx += cv.text(s, lx, ly, 6, c);
    ly += 66;
  }

  talkBar(cv, 64, 640, 760);
  stamp(cv, 952, 622, "UNSENT", RED);
  return cv;
}

// ------------------------------------------------------------ screenshot 2
// The notetaker's version of the meeting, with the waveform to prove it.
function shotTranscript() {
  const cv = makeCanvas(1280, 800);
  cv.gradient(NIGHT_TOP, NIGHT_BOT);
  cv.textCentered("THE AI NOTETAKER'S VERSION", 640, 48, 4, GREY);

  cv.roundRect(140, 110, 1000, 520, 24, PAPER);
  cv.circle(212, 182, 30, TEAL);
  cv.textCentered("AI", 212, 168, 4, INK);
  cv.text("MEETING SUMMARY - 1:1", 268, 158, 4, INK);
  cv.text("GENERATED AUTOMATICALLY", 268, 196, 2, GREY);
  cv.rect(188, 240, 904, 3, [220, 216, 200]);

  cv.textCentered('"PRODUCTIVE', 640, 272, 7, RED);
  cv.textCentered('ALIGNMENT SESSION"', 640, 336, 7, RED);

  // waveform: 50 minutes, boss red, my two replies teal
  const x0 = 188, x1 = 1092, midY = 512;
  for (let i = 0; i < 100; i++) {
    const x = x0 + i * 9;
    const mine = i === 46 || i === 97;
    const amp = mine ? 34 : 26 + Math.round(38 * Math.abs(Math.sin(i * 1.7)));
    cv.roundRect(x, midY - amp, mine ? 8 : 6, amp * 2, 3, mine ? TEAL : RED);
    if (mine) cv.circle(x + 4, midY - amp - 16, 7, TEAL); // marker dot
  }
  cv.text("0:00", x0, 592, 2, GREY);
  cv.text("50:00", x1 - 60, 592, 2, GREY);
  cv.textCentered("MY ENTIRE CONTRIBUTION, IN TEAL", 640, 592, 2, GREY);

  // stat row
  const stats = [
    ["47:00", "BOSS TALKING", RED],
    ["0:04", "ME TALKING", TEAL],
    ["2", '"SOUNDS GOOD"', AMBER],
  ];
  stats.forEach(([big, small, c], i) => {
    const cx = 300 + i * 340;
    cv.textCentered(big, cx, 668, 6, c);
    cv.textCentered(small, cx, 722, 2, GREY);
  });
  return cv;
}

// ------------------------------------------------------------ screenshot 3
// Typed. Stared at. Deleted. The chat window at 2:14am.
function shotDraft() {
  const cv = makeCanvas(1280, 800);
  cv.gradient(NIGHT_TOP, NIGHT_BOT);

  const verbs = [["TYPED.", CREAM], ["STARED.", AMBER], ["DELETED.", RED]];
  verbs.forEach(([s, c], i) => cv.text(s, 72, 210 + i * 110, 7, c));
  cv.text("EVERY JOB HAS", 72, 560, 3, GREY);
  cv.text("THIS MESSAGE.", 72, 596, 3, GREY);

  // chat panel
  cv.roundRect(560, 64, 640, 672, 28, DARK_PANEL);
  cv.circle(632, 136, 30, [90, 104, 160]);
  cv.textCentered("B", 632, 122, 4, CREAM);
  cv.text("BOSS", 684, 116, 4, CREAM);
  cv.text("LAST SEEN 6:02 PM", 684, 152, 2, GREY);
  cv.rect(596, 190, 568, 3, [38, 48, 84]);

  // boss bubble
  cv.roundRect(596, 224, 430, 92, 20, [44, 54, 96]);
  cv.text("GREAT ALIGNMENT", 628, 244, 3, CREAM);
  cv.text("TODAY!", 628, 274, 3, CREAM);
  cv.text("6:02 PM", 596, 328, 2, GREY);

  // my draft bubble: the line itself, wrapped for the panel
  cv.roundRect(636, 372, 528, 216, 20, CREAM);
  const draft = [
    "YOUR AI NOTETAKER",
    'CALLED OUR 1:1 A',
    '"PRODUCTIVE',
    'ALIGNMENT SESSION";',
    "YOU TALKED FOR 47 OF",
    "THE 50 MINUTES AND I",
    'SAID "SOUNDS GOOD"',
    "TWICE.",
  ];
  draft.forEach((s, i) => cv.text(s, 668, 392 + i * 24, 3, INK));
  cv.text("DRAFT - 2:14 AM", 900, 600, 2, AMBER);

  // delete / send
  cv.roundRect(636, 644, 240, 60, 14, RED);
  cv.textCentered("DELETE", 756, 662, 3, CREAM);
  cv.roundRect(908, 644, 240, 60, 14, [38, 48, 84]);
  cv.textCentered("SEND", 1028, 662, 3, GREY);
  cv.line(928, 696, 1128, 652, 6, RED); // crossed out, obviously
  return cv;
}

// -------------------------------------------------------------------- run
function writeEntry() {
  // The judge reads /output/entry.txt. A copy also lands in ./out so the
  // repository carries the exact judged text; either one alone suffices.
  const targets = ["/output/entry.txt", path.join(__dirname, "out", "entry.txt")];
  let written = null;
  let lastErr = null;
  for (const target of targets) {
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, LINE + "\n", "utf8");
      if (!written) written = target;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!written) throw lastErr;
  return written;
}

function writeScreenshots() {
  const dir = path.join(__dirname, "screenshots");
  fs.mkdirSync(dir, { recursive: true });
  const shots = [
    ["01-unsent-bubble.png", shotHero()],
    ["02-notetaker-summary.png", shotTranscript()],
    ["03-typed-stared-deleted.png", shotDraft()],
  ];
  for (const [name, cv] of shots) fs.writeFileSync(path.join(dir, name), encodePng(cv));
  return shots.map(([name]) => name);
}

const entryPath = writeEntry();
let shotNames = [];
try {
  shotNames = writeScreenshots();
} catch (err) {
  // Screenshots are for the repository; never fail the judged entry for them.
  console.error("screenshot render skipped:", err.message);
}
console.log(LINE);
console.log(`(${LINE.length} chars) written to ${entryPath}`);
if (shotNames.length) console.log("screenshots:", shotNames.join(", "));
