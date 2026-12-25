/*
 * 정시(수능위주전형) 입시결과 조회
 * 대학발표 2024·2025·2026 정시(수능위주) 입시결과를 모집단위별로 3개년 비교.
 * 헤드라인 지표는 수능 평균백분위 70%컷(국·수·탐 영역 평균). 표의 값은 발표 원본 그대로이고,
 * 연도 간 비교값(a)만 2025를 2026과 같은 방식으로 다시 계산한 값일 수 있다(af="c", 상세에 발표값 병기).
 * 다른 해와 다른 기준으로 적힌 것으로 보이는 값(bf)에는 ※ 와 이유를 붙인다(값은 그대로).
 */
let DATA = { metadata: {}, records: [] };
const DATA_VERSION = "24";
const DATA_URL = `./data/jeongsi-data.json?v=${DATA_VERSION}`;
const DEFAULT_HIDDEN_UNV_CDS = new Set(["0000053", "0000065"]);
// 대학발표 정시 입시결과 3개년. 반영 과목수는 일부 모집단위만 배지 표기.
const RESULT_YEAR = 2026;             // 헤드라인·정렬 기준(최근 발표 결과)
const YEARS = [2024, 2025, 2026];      // 대학발표 전형 결과
const GUN_NAMES = ["가", "나", "다", "라", "마"];

// 권역 빠른 선택(어디가 지역 이름 기준 — 2026-12 자료부터 광주·전남은 '전남광주' 하나)
const REGION_GROUPS = [
  { name: "수도권", regions: ["서울", "경기", "인천"] },
  { name: "충청", regions: ["대전", "세종", "충남", "충북"] },
  { name: "호남·제주", regions: ["전남광주", "광주", "전남", "전북", "제주"] },
  { name: "영남", regions: ["대구", "경북", "부산", "울산", "경남"] },
  { name: "강원", regions: ["강원"] },
];
const TRACKS = [
  { key: "인문", label: "인문" },
  { key: "자연", label: "자연" },
  { key: "예체능", label: "예체능" },
  { key: "통합", label: "통합(계열 구분 없음)" },
];
const KINDS = ["일반", "지역인재", "농어촌", "기회균형", "특성화고", "그 밖의 특별전형"];
const UGROUPS = [
  { key: "s", label: "서울 주요 15개 대학", title: "서울대·연세대·고려대·서강대·성균관대·한양대·중앙대·경희대·한국외대·서울시립대·이화여대·건국대·동국대·홍익대·숙명여대(본교만)" },
  { key: "k", label: "거점국립대", title: "서울대·강원대·경북대·경상국립대·부산대·전남대·전북대·제주대·충남대·충북대" },
  { key: "e", label: "교대·한국교원대", title: "교육대학교 10곳과 한국교원대학교" },
  { key: "w", label: "여자대학", title: "덕성여대·동덕여대·서울여대·성신여대·숙명여대·이화여대·광주여대" },
];
const AF_TEXT = {
  s: "백분위가 아닌 합계 점수로 발표된 값",
  g: "등급처럼 보이는 값",
};
// 기준이 다른 해로 보이는 값(bf)의 짧은 이름. 없는 코드는 BF_DEFAULT. 판정은 scripts/basis_flags.py
const BF_DEFAULT = "기준이 다른 해로 보임";
const BF_LABEL = {
  s: "세 영역 합계로 보임",
  o: "한 영역 값",
  l: "반영하지 않는 영역이 든 평균으로 보임",
  n: "평균 낸 영역 수가 다름",
  z: "빈 영역을 0으로 센 평균으로 보임",
  x: "빈칸을 채운 숫자로 보임",
};
const AREA_NAME = { "국": "국어", "수": "수학", "탐": "탐구" };
const TK_NAME = { "사": "사회탐구", "과": "과학탐구", "직": "직업탐구" };
const SORT_OPTIONS = [
  ["avg70_desc", "평균백분위 70% 높은순"],
  ["avg70_asc", "평균백분위 70% 낮은순"],
  ["near", "내 백분위 근접순"],
  ["delta_desc", "작년보다 많이 오른 순(25→26)"],
  ["delta_asc", "작년보다 많이 내린 순(25→26)"],
  ["comp_desc", "경쟁률 높은순"],
  ["uni_asc", "대학명순"],
];

const state = {
  query: "",
  university: "",
  major: "",
  regions: new Set(),
  guns: new Set(),
  tracks: new Set(),
  fields: new Set(),
  kinds: new Set(),
  ugs: new Set(),
  showNoCut: false,
  percentile: "",
  band: "3",
  sort: "avg70_desc",
  view: "list",          // list(목록+상세) | wide(3년 한눈에)
  pageSize: 80,
  page: 1,
  selectedId: null,
  drawerOpen: false,
};
const ui = { fieldGroup: "" };   // 분야 목록에서 펼친 묶음

let lastView = [];
let lastHiddenNoCut = 0;
let FACETS = { region: {}, gun: {}, tr: {}, fd: {}, kd: {}, ug: {}, nc: 0 };
const mqDrawer = window.matchMedia("(max-width: 1540px)");
const mqMobile = window.matchMedia("(max-width: 1040px)");

/* ---------- 유틸 ---------- */
function byId(id) { return DATA.records.find((r) => r.id === id); }

function normalize(value) {
  return String(value || "").trim().toLowerCase()
    .replace(/\s+/g, "").replace(/[\(\)\[\]\{\}·ㆍ・‧•∙,./_\-:]/g, "");
}
function toNumber(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function fmt(v) { return v === "" || v == null ? "–" : String(v); }
function fmtNum(v, digits = 1) {
  if (v == null || !Number.isFinite(v)) return "–";
  const p = 10 ** digits;
  return String(Math.round(v * p) / p);
}
function escapeHtml(v) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}
function escapeAttr(v) { return escapeHtml(v); }
function debounce(fn, wait = 160) {
  let t = null;
  return (...a) => { if (t) clearTimeout(t); t = setTimeout(() => { t = null; fn(...a); }, wait); };
}
function gunLabel(g) { return GUN_NAMES.includes(g) ? `${g}군` : (g || "기타"); }
function isDrawerMode() { return state.view === "wide" || mqDrawer.matches; }

/* ---------- 연도별 접근 ---------- */
function yearData(record, year) { return record.years?.[String(year)] || null; }
// 연도 간 비교값: 평균백분위 70%컷(국·수·탐 영역 평균).
// 2025는 2026과 같은 방식으로 다시 계산한 값일 수 있음(af="c"). 합계·등급형 발표값(af="s"/"g")은 비움.
function avg70(record, year) {
  const d = yearData(record, year);
  return d ? toNumber(d.a) : null;
}
// 대학이 발표한 평균백분위 70%컷(원래 값)
function pubAvg70(record, year) {
  const d = yearData(record, year);
  return d ? toNumber(d.p70?.avg) : null;
}
function competition(record, year) {
  const d = yearData(record, year);
  return d ? toNumber(d.c) : null;
}
function recruit(record, year) {
  const d = yearData(record, year);
  return d ? toNumber(d.m?.[2]) : null;
}
function chungwon(record, year) {
  const d = yearData(record, year);
  return d ? toNumber(d.w) : null;
}
function hwansan70(record, year) {
  const d = yearData(record, year);
  return d ? toNumber(d.hs?.[1]) : null;
}
// 25→26 평균백분위 70%컷 변화
function avgDelta(record) {
  const a = avg70(record, 2026);
  const b = avg70(record, 2025);
  return a === null || b === null ? null : Math.round((a - b) * 100) / 100;
}
// 다시 계산한 비교값 설명(툴팁·상세용)
function calcNote(record, year) {
  const d = yearData(record, year);
  if (!d || d.af !== "c") return "";
  const areas = d.ac ? `${d.ac} 두 영역` : "국·수·탐 세 영역";
  return `${areas} 평균으로 다시 계산한 값(대학 발표 ${d.p70?.avg ?? "–"})`;
}

/* ---------- 기준이 다른 해로 보이는 값(bf) ---------- */
function basisFlags(record, year) { return yearData(record, year)?.bf || []; }
// 받침에 맞는 조사: josa("2026", "은", "는") → "2026은"
function josa(word, withFinal, without) {
  const ch = String(word).slice(-1);
  const final = /[0-9]/.test(ch) ? "013678".includes(ch) : (ch.charCodeAt(0) - 0xac00) % 28 > 0;
  return `${word}${final ? withFinal : without}`;
}
// {2024: -17.6, 2026: -21.3} → "2024보다 17.6, 2026보다 21.3 낮습니다"
function diffText(diffs) {
  const part = (sign) => Object.entries(diffs).filter(([, d]) => Math.sign(d) === sign)
    .map(([y, d]) => `${y}보다 ${Math.abs(d)}`).join(", ");
  const low = part(-1), high = part(1);
  if (low && high) return `${low} 낮고 ${high} 높습니다`;
  return low ? `${low} 낮습니다` : `${high} 높습니다`;
}
function basisReason(record, year, [code, x, v, prev]) {
  const d = yearData(record, year);
  const first = d.bf[0][0] === code;      // 둘째 이유부터는 짧게
  const areas = (text) => text.split("·").map((a) => a.replace(/^./, (k) => AREA_NAME[k] || k)).join("·");
  if (code === "u") return `이 대학은 ${year} 평균만 모집단위 중앙값으로 ${diffText(x)}. 환산점수 70%컷은 거의 그대로여서 평균을 다른 기준으로 적은 것으로 보입니다.`;
  if (code === "c") return `이 대학의 ${year} 값은 환산점수를 100점 만점으로 바꾼 값과 같거나 거의 같습니다. 영어나 반영 비율이 섞여 국·수·탐 백분위 평균과 다릅니다.${Object.keys(x).length ? ` 모집단위 중앙값으로 ${diffText(x)}.` : ""}`;
  if (code === "w") {
    const own = d.p50?.avg ? ` 이 모집단위의 50%컷 평균은 ${d.p50.avg}입니다.` : "";
    return first
      ? `이 대학의 ${year} 70%컷 평균은 같은 해 50%컷 평균보다 중앙값으로 ${x} 낮습니다(다른 대학은 보통 1~2 차이). 70%컷을 다른 기준으로 적은 것으로 보입니다.${own}`
      : `같은 해 50%컷 평균보다도 중앙값으로 ${x} 낮습니다(다른 대학은 보통 1~2 차이).${own}`;
  }
  if (code === "t") return first ? `이 대학은 ${year} 탐구 백분위가 2026의 절반 수준으로 적혀 있어 평균도 낮습니다.` : "탐구 백분위도 2026의 절반 수준으로 적혀 있습니다.";
  if (code === "x") return "환산점수가 9999로 적혀 있어 실제 성적이 아니라 빈칸을 채운 숫자로 보입니다.";
  if (code === "s") return `이 대학은 ${year}에 평균 대신 세 영역 합계를 낸 것으로 보입니다. 3으로 나누면 ${fmtNum(d.a / 3)}입니다.`;
  if (code === "z") return `${josa(areas(x), "이", "가")} 빈칸인데 0으로 세어 3으로 나눈 평균으로 보입니다. 나머지 영역만 평균 내면 ${v}입니다.`;
  if (code === "o") return `평균이 아니라 ${areas(x)} 백분위 하나입니다. 세 영역 평균과 바로 견줄 수 없고, 학생 백분위도 ${areas(x)}만 놓고 견주어야 합니다.`;
  if (code === "l") {
    const name = x.split("·").map((a) => AREA_NAME[a[0]]).join("·");
    const out = `${josa(name, "을", "를")} 빼면 평균이 ${v}입니다.`;
    return prev
      ? `2025에는 ${prev}만 평균 냈는데 ${year}에는 ${areas(x)}까지 넣었습니다. ${out}`
      : `${josa(areas(x), "이", "가")} 평균에 들어 있습니다. 대학이 반영하지 않거나 거의 반영하지 않는 영역으로 보이며, ${out}`;
  }
  if (code === "n" && year === RESULT_YEAR) return `${year}은 탐구가 발표되지 않아 ${x} 두 영역 평균입니다. 그 전 해는 세 영역 평균으로 보여 바로 견줄 수 없습니다.`;
  if (code === "n") {
    return x
      ? `${year}는 ${x} 두 영역 평균이고 2026은 세 영역 평균이라 바로 견줄 수 없습니다. 2026도 ${x}만 평균 내면 ${v}입니다.`
      : `이 대학의 ${year} 평균은 두 영역 평균으로 보이고 2026은 세 영역 평균이라 바로 견줄 수 없습니다.`;
  }
  // h·q: 환산점수 70%컷은 비슷한데 평균만 크게 다름
  const years = x.split("·");
  const diffs = Object.fromEntries(years.map((y) => [y, Math.round((d.a - avg70(record, y)) * 10) / 10]));
  const same = v ? `비슷한데(만점의 ${v}% 안)` : "같은데";
  const end = code === "q" ? "어느 해가 어긋난 값인지는 가릴 수 없습니다." : "다른 기준으로 적은 값일 수 있습니다.";
  return `환산점수 70%컷은 ${josa(years.join("·"), "과", "와")} ${same} 평균만 ${diffText(diffs)}. ${end}`;
}
// 표시가 없으면 "", 있으면 "한 영역 값 — 이유"
function basisText(record, year) {
  const flags = basisFlags(record, year);
  if (!flags.length) return "";
  return `${BF_LABEL[flags[0][0]] || BF_DEFAULT} — ${flags.map((f) => basisReason(record, year, f)).join(" ")}`;
}
function basisMark(record, year) {
  const flags = basisFlags(record, year);
  return flags.length ? `<sup class="bf-mark" role="img" aria-label="${BF_LABEL[flags[0][0]] || BF_DEFAULT}">※</sup>` : "";
}

function resultScore(record, year) {
  const pct = avg70(record, year);
  if (pct !== null) {
    const note = calcNote(record, year), basis = basisText(record, year);
    return {
      type: "pct", value: pct, mark: basisMark(record, year),
      title: `${year} 평균백분위 70%컷${note ? ` — ${note}` : ""}${basis ? `\n※ ${basis}` : ""}`,
    };
  }
  const scale = hwansan70(record, year);
  if (scale !== null) return { type: "scale", value: scale, title: `${year} 대학별 환산점수 70%컷` };
  const af = yearData(record, year)?.af;
  if (af === "s" || af === "g") {
    const pub = yearData(record, year)?.p70?.avg ?? "";
    return { type: "off", value: pub, title: `${year} 대학 발표 ${pub} — ${AF_TEXT[af]}이라 비교에서 뺐습니다` };
  }
  return { type: "empty", value: null, title: `${year} 점수 미제공` };
}
function hasHwansanFallback(record) {
  return YEARS.some((y) => avg70(record, y) === null && hwansan70(record, y) !== null);
}

/* ---------- 필터 / 정렬 ---------- */
function tokenize(value) {
  return String(value || "").split(/[\s,]+/).map(normalize).filter(Boolean);
}
function passesTokens(tokens, hay) { return tokens.every((t) => hay.includes(t)); }
function isDefaultHiddenRecord(record) {
  return DEFAULT_HIDDEN_UNV_CDS.has(record.unvCd);
}
function hasMeaningfulResult(record) {
  return YEARS.some((y) => {
    const d = yearData(record, y);
    if (!d) return false;
    if (avg70(record, y) !== null || hwansan70(record, y) !== null) return true;
    if (recruit(record, y) !== null && recruit(record, y) > 0) return true;
    if (competition(record, y) !== null) return true;
    return false;
  });
}

function filteredRecords() {
  const queryTokens = tokenize(state.query);
  const uniTokens = tokenize(state.university);
  const majorTokens = tokenize(state.major);
  const target = toNumber(state.percentile);
  const band = toNumber(state.band) ?? 3;
  let hiddenNoCut = 0;
  const out = DATA.records.filter((r) => {
    if (!r._ok) return false;
    if (!uniTokens.length && isDefaultHiddenRecord(r)) return false;
    if (queryTokens.length && !passesTokens(queryTokens, r._s)) return false;
    if (uniTokens.length && !passesTokens(uniTokens, r._u)) return false;
    if (majorTokens.length && !passesTokens(majorTokens, r._m)) return false;
    if (state.regions.size && !state.regions.has(r.region)) return false;
    if (state.guns.size && !state.guns.has(r.gun)) return false;
    if (state.tracks.size && !state.tracks.has(r.tr)) return false;
    if (state.fields.size && !state.fields.has(r.fd)) return false;
    if (state.kinds.size && !state.kinds.has(r.kd)) return false;
    if (state.ugs.size && ![...state.ugs].some((k) => (r.ug || "").includes(k))) return false;
    if (target !== null) {
      const cut = latest(r, avg70);
      if (cut === null || Math.abs(cut - target) > band) return false;
    }
    if (r.nc && !state.showNoCut) { hiddenNoCut += 1; return false; }
    return true;
  });
  lastHiddenNoCut = hiddenNoCut;
  return out;
}

// 내 평균백분위와 최신 70%컷의 차(양수=내가 더 높음)
function pctDiff(record) {
  const target = toNumber(state.percentile);
  const cut = latest(record, avg70);
  if (target === null || cut === null) return null;
  return target - cut;
}


function latest(record, accessor) {
  for (const y of [2026, 2025, 2024]) {
    const v = accessor(record, y);
    if (v !== null) return v;
  }
  return null;
}
function latestEntry(record, accessor) {
  for (const y of [2026, 2025, 2024]) {
    const v = accessor(record, y);
    if (v !== null) return { year: y, value: v };
  }
  return null;
}

function admissionFamily(value) {
  const text = normalize(value);
  if (!text) return "";
  if (text.includes("지역인재") && (text.includes("저소득") || text.includes("기회") || text.includes("기균"))) return "지역인재저소득";
  if (text.includes("지역인재")) return "지역인재";
  if (text.includes("농어촌")) return "농어촌";
  if (text.includes("특성화고")) return "특성화고";
  if (text.includes("저소득") || text.includes("기초생활") || text.includes("차상위") || text.includes("한부모")) return "저소득";
  if (text.includes("기회") || text.includes("기균") || text.includes("고른기회")) return "기회균형";
  if (text.includes("장애") || text.includes("특수교육")) return "장애인등";
  if (text.includes("만학") || text.includes("성인학습")) return "만학도";
  if (text.includes("사회배려") || text.includes("사회다양") || text.includes("사회통합") || text.includes("사회기여")) return "사회배려";
  if (text.includes("보훈")) return "국가보훈";
  if (text.includes("서해")) return "서해5도";
  if (text.includes("재외") || text.includes("북한")) return "재외·북한";
  if (text.includes("일반학생") || text.includes("일반전형") || text.includes("일반")) return "일반";
  if (text.includes("실기") || text.includes("실적")) return "실기";
  if (text.includes("수능위주") || text.includes("수능100") || text.includes("미래인재") || text.includes("약학대학")) return "일반";
  if (text.startsWith("수능") || text.startsWith("정시")) return "일반";
  return text;
}

function shortAdmission(value) {
  const text = normalize(value);
  if (!text) return "전형";
  if (text.includes("지역인재") && (text.includes("저소득") || text.includes("기회") || text.includes("기균"))) return "지역인재기회";
  if (text.includes("지역인재")) return "지역인재";
  if (text.includes("농어촌")) return "농어촌";
  if (text.includes("특성화고")) return "특성화고";
  if (text.includes("기초생활") || text.includes("차상위")) return "기초·차상위";
  if (text.includes("저소득")) return "저소득";
  if (text.includes("지역기회")) return "지역기회";
  if (text.includes("기회") || text.includes("기균") || text.includes("고른기회")) return "기회균형";
  if (text.includes("장애") || text.includes("특수교육")) return "장애인등";
  if (text.includes("만학") || text.includes("성인학습")) return "만학도";
  if (text.includes("사회배려") || text.includes("사회다양") || text.includes("사회통합") || text.includes("사회기여")) return "사회배려";
  if (text.includes("보훈")) return "국가보훈";
  if (text.includes("서해")) return "서해5도";
  if (text.includes("재외") || text.includes("북한")) return "재외·북한";
  if (text.includes("실기") || text.includes("실적")) return "실기";
  if (text.includes("일반학생") || text.includes("일반전형") || text.includes("일반") || text.includes("수능위주")) return "일반";
  return String(value || "전형")
    .replace(/^수능위주전형/, "")
    .replace(/^수능위주/, "")
    .replace(/^수능/, "")
    .replace(/정시모집/g, "")
    .replace(/[()\[\]_:：]/g, " ")
    .replace(/전형/g, "")
    .replace(/\s+/g, " ")
    .trim() || "전형";
}

function hasAnyYearData(record) {
  return YEARS.some((y) => yearData(record, y));
}

function relatedDept(a, b) {
  const left = normalize(a);
  const right = normalize(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const [shorter, longer] = left.length < right.length ? [left, right] : [right, left];
  return shorter.length >= 5 && longer.includes(shorter);
}

function relatedHistory(record) {
  const family = admissionFamily(record.jname);
  const uniKey = record.unvCd || record.university;
  if (!record.dept || !family || !uniKey) return [];
  return DATA.records
    .filter((r) => (
      r.id !== record.id &&
      (r.unvCd || r.university) === uniKey &&
      relatedDept(r.dept, record.dept) &&
      admissionFamily(r.jname) === family &&
      hasAnyYearData(r)
    ))
    .sort((a, b) => (
      String(a.gun || "").localeCompare(String(b.gun || ""), "ko") ||
      String(a.jname || "").localeCompare(String(b.jname || ""), "ko")
    ));
}

// 정렬: "키_방향"(avg70_desc 등). 값이 없는 모집단위는 방향과 관계없이 맨 뒤.
const SORT_KEYS = {
  avg70: (r) => latest(r, avg70),
  comp: (r) => latest(r, competition),
  delta: avgDelta,
};
for (const y of YEARS) {
  SORT_KEYS[`a${y}`] = (r) => avg70(r, y);
  SORT_KEYS[`c${y}`] = (r) => competition(r, y);
  SORT_KEYS[`m${y}`] = (r) => recruit(r, y);
  SORT_KEYS[`w${y}`] = (r) => chungwon(r, y);
}
function parseSort(value) {
  const m = /^(.*)_(asc|desc)$/.exec(value || "");
  if (m) return { key: m[1], dir: m[2] };
  return { key: value || "avg70", dir: value === "uni" ? "asc" : "desc" };
}
function nextSort(key) {
  const cur = parseSort(state.sort);
  if (cur.key === key) return `${key}_${cur.dir === "desc" ? "asc" : "desc"}`;
  return `${key}_${key === "uni" ? "asc" : "desc"}`;
}
function byUniName(a, b) {
  return a.university.localeCompare(b.university, "ko") || a.dept.localeCompare(b.dept, "ko");
}
function sortRecords(records) {
  const sorted = [...records];
  const { key, dir } = parseSort(state.sort);
  const big = (v) => (v == null ? -Infinity : v);
  if (key === "near") {
    return sorted.sort((a, b) => {
      const da = pctDiff(a), db = pctDiff(b);
      return Math.abs(da ?? Infinity) - Math.abs(db ?? Infinity) || big(latest(b, avg70)) - big(latest(a, avg70));
    });
  }
  if (key === "uni") {
    return sorted.sort((a, b) => (dir === "desc" ? -1 : 1) * byUniName(a, b));
  }
  const f = SORT_KEYS[key] || SORT_KEYS.avg70;
  const sign = dir === "asc" ? 1 : -1;
  const vals = new Map(sorted.map((r) => [r, f(r)]));
  return sorted.sort((a, b) => {
    const va = vals.get(a), vb = vals.get(b);
    if (va == null && vb == null) return byUniName(a, b);
    if (va == null) return 1;
    if (vb == null) return -1;
    return sign * (va - vb) || byUniName(a, b);
  });
}

function visibleRecords() {
  lastView = sortRecords(filteredRecords());
  if (!state.selectedId || !lastView.some((r) => r.id === state.selectedId)) {
    state.selectedId = lastView[0]?.id || null;
    state.drawerOpen = false;
  }
  const maxPage = Math.max(1, Math.ceil(lastView.length / state.pageSize));
  if (state.page > maxPage) state.page = maxPage;
  return lastView;
}

/* ---------- 마운트 ---------- */
function mount() {
  const app = document.querySelector("#app");
  app.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <div class="brand-mark" aria-hidden="true">정</div>
          <div>
            <h1>정시(수능위주) 입시결과 조회</h1>
            <p>대학발표 2024·2025·2026 정시 입시결과 — 수능 백분위·환산점수·경쟁률 3개년 비교</p>
          </div>
        </div>
        <div class="top-actions">
          <a class="button secondary home-link" href="/" aria-label="메인으로 이동"><span aria-hidden="true">⌂</span> 메인</a>
          <a class="button secondary" href="/2026results-download.html" title="대학별 입시결과 원문 다운로드">원문 다운로드</a>
          <button class="button" data-action="reset">초기화</button>
        </div>
      </div>
    </header>

    <div class="notice-bar" role="note">
      <span class="notice-tag">⚠ 주의</span>
      <span>평균백분위 70%컷은 국어·수학·탐구 영역의 평균입니다. 2025는 대학마다 평균 계산 방식이 달라 2026과 같은 방식으로 다시 계산해 비교합니다(대학 발표값은 상세 화면에 함께 표시). 파란 '환'은 대학별 환산점수라 대학끼리 비교할 수 없습니다.</span>
      <span class="notice-bf"><b class="bf-mark">※</b> 표시는 다른 해와 다른 기준으로 적힌 것으로 보이는 값입니다. 값은 그대로 두었으니 작년·2년 전 컷으로 쓸 때는 빼고 보세요. 이유는 값에 마우스를 올리거나 상세를 열면 나옵니다.</span>
    </div>

    <main class="main-layout">
      <aside class="sidebar">${renderFilterPanel(!mqMobile.matches)}</aside>
      <section class="content">
        <div class="panel">
          <div class="toolbar">
            <div class="field">
              <label for="query">통합 검색</label>
              <input id="query" class="control" value="${escapeAttr(state.query)}" placeholder="대학, 학과, 전형, 지역, 분야" />
            </div>
            <div class="field">
              <label for="university">대학명</label>
              <input id="university" class="control" value="${escapeAttr(state.university)}" placeholder="예: 서울시립대" />
            </div>
            <div class="field">
              <label for="major">모집단위·전형</label>
              <input id="major" class="control" value="${escapeAttr(state.major)}" placeholder="예: 컴퓨터, 일반" />
            </div>
            <div class="field">
              <label for="sort">정렬</label>
              <select id="sort" class="select">
                ${SORT_OPTIONS.map(([v, label]) => option(v, label, state.sort)).join("")}
              </select>
            </div>
          </div>
          <div id="resultSummary" class="result-summary"></div>
          <div class="view-bar">
            <div class="seg" role="group" aria-label="보기 방식">
              <button type="button" class="seg-btn" data-view="list" aria-pressed="${state.view === "list"}">목록 + 상세</button>
              <button type="button" class="seg-btn" data-view="wide" aria-pressed="${state.view === "wide"}">3년 한눈에(넓은 표)</button>
            </div>
            <span class="view-hint">모집단위를 누르면 상세가 열립니다.</span>
            <button type="button" class="button secondary dl-button" data-action="download" title="지금 조건에 맞는 모집단위 전체를 엑셀 파일로 받습니다">${DL_LABEL}</button>
          </div>
          <div id="tabContent" class="tab-content"></div>
        </div>
        <footer class="site-footer">
          <div><strong>제작</strong> 충청남도교육청진로융합교육원 교육연구사 정재연</div>
          <div><strong>출처</strong> 대학발표 정시(수능위주전형) 입시결과</div>
        </footer>
      </section>
    </main>
    <div id="drawerHost"></div>
  `;
  bindStaticEvents();
  renderDynamic();
}
const DL_LABEL = `<span aria-hidden="true">⬇</span> 엑셀로 받기`;

function renderFilterPanel(open = true) {
  return `
    <details class="filter-fold"${open ? " open" : ""}>
      <summary class="filter-fold-sum"><b>필터</b><span>지역·계열·분야·모집군·전형</span></summary>
      <section class="panel panel-pad">
        <div class="section-title"><h2>필터</h2><span>정시 입결</span></div>
        <div class="field-grid">
          <div class="field">
            <label for="percentile">내 평균백분위</label>
            <div class="range-row">
              <input id="percentile" class="control" type="number" min="0" max="100" step="0.1" value="${escapeAttr(state.percentile)}" placeholder="예: 85" inputmode="decimal" />
              <select id="band" class="select" aria-label="허용 범위">
                ${option("1", "±1", state.band)}${option("2", "±2", state.band)}${option("3", "±3", state.band)}${option("5", "±5", state.band)}
              </select>
            </div>
            <span class="field-hint">최근 평균백분위 70%컷이 내 백분위 ±범위인 모집단위만. 환산점수만 있는 칸은 제외</span>
          </div>
          ${regionField()}
          ${trackField()}
          ${fieldField()}
          <div class="field">
            <span class="label">모집군</span>
            <div class="check-list compact">
              ${checks("gun", gunNames().map((n) => ({ name: n, count: FACETS.gun[n] || 0 })))}
            </div>
          </div>
          <div class="field">
            <span class="label">전형 구분</span>
            <div class="check-list compact">
              ${checks("kind", KINDS.filter((k) => FACETS.kd[k]).map((k) => ({ name: k, count: FACETS.kd[k] })))}
            </div>
          </div>
          <div class="field">
            <span class="label">대학 묶음</span>
            <div class="check-list compact">
              ${checks("ug", UGROUPS.filter((g) => FACETS.ug[g.key]).map((g) => ({ name: g.key, label: g.label, title: g.title, count: FACETS.ug[g.key] })))}
            </div>
          </div>
          ${noCutField()}
        </div>
      </section>
    </details>
  `;
}

function regionNames() {
  return (DATA.metadata.distributions?.regions || []).map((x) => x.name).filter((n) => FACETS.region[n]);
}
function gunNames() {
  const order = (n) => (GUN_NAMES.includes(n) ? GUN_NAMES.indexOf(n) : 99);
  return Object.keys(FACETS.gun).sort((a, b) => order(a) - order(b) || a.localeCompare(b, "ko"));
}
function regionGroups() {
  const names = regionNames();
  return REGION_GROUPS
    .map((g) => ({ name: g.name, list: g.regions.filter((n) => names.includes(n)) }))
    .filter((g) => g.list.length);
}
function regionField() {
  const chips = regionGroups().map((g) => {
    const on = g.list.every((n) => state.regions.has(n));
    return `<button type="button" class="gchip${on ? " active" : ""}" data-region-group="${escapeAttr(g.name)}" aria-pressed="${on}">${escapeHtml(g.name)}</button>`;
  }).join("");
  return `
    <div class="field">
      <span class="label">지역</span>
      <div class="chip-pick">${chips}</div>
      <div class="check-list">
        ${checks("region", regionNames().map((n) => ({ name: n, count: FACETS.region[n] })))}
      </div>
    </div>`;
}
function trackField() {
  return `
    <div class="field">
      <span class="label">계열</span>
      <div class="check-list compact">
        ${checks("track", TRACKS.filter((t) => FACETS.tr[t.key]).map((t) => ({ name: t.key, label: t.label, count: FACETS.tr[t.key] })))}
      </div>
    </div>`;
}
function fieldGroups() {
  const fields = DATA.metadata.fields || {};
  return (DATA.metadata.groupOrder || [])
    .map((name) => ({ name, fields: Object.keys(fields).filter((f) => fields[f] === name && FACETS.fd[f]) }))
    .filter((g) => g.fields.length);
}
function fieldField() {
  const groups = fieldGroups();
  const chips = groups.map((g) => {
    const nSel = g.fields.filter((f) => state.fields.has(f)).length;
    const open = ui.fieldGroup === g.name;
    return `<button type="button" class="gchip${open ? " open" : ""}" data-field-group="${escapeAttr(g.name)}" aria-expanded="${open}">${escapeHtml(g.name)}${nSel ? `<b title="고른 분야 ${nSel}개">${nSel}</b>` : ""}</button>`;
  }).join("");
  const g = groups.find((x) => x.name === ui.fieldGroup);
  let list = `<span class="field-hint">묶음을 누르면 세부 분야를 고를 수 있습니다.</span>`;
  if (g) {
    const all = g.fields.every((f) => state.fields.has(f));
    const total = g.fields.reduce((s, f) => s + (FACETS.fd[f] || 0), 0);
    list = `
      <div class="check-list sub">
        <label class="check-item all"><input type="checkbox" data-field-all="${escapeAttr(g.name)}" ${all ? "checked" : ""} /><span>${escapeHtml(g.name)} 전체</span><span class="count">${total}</span></label>
        ${checks("field", g.fields.map((f) => ({ name: f, count: FACETS.fd[f] })))}
      </div>`;
  }
  return `
    <div class="field">
      <span class="label">분야</span>
      <div class="chip-pick">${chips}</div>
      ${list}
    </div>`;
}
function noCutField() {
  if (!FACETS.nc) return "";
  return `
    <div class="field">
      <span class="label">그 밖</span>
      <label class="check-item"><input type="checkbox" id="showNoCut" ${state.showNoCut ? "checked" : ""} /><span>컷 미공개 모집단위도 보기</span><span class="count">${FACETS.nc}</span></label>
      <span class="field-hint">세 해 모두 백분위·환산점수 컷을 내지 않은 모집단위입니다. 모집인원·경쟁률·충원만 볼 수 있습니다.</span>
    </div>`;
}

const FILTER_SETS = {
  region: () => state.regions,
  gun: () => state.guns,
  track: () => state.tracks,
  field: () => state.fields,
  kind: () => state.kinds,
  ug: () => state.ugs,
};
function checks(type, items) {
  const set = FILTER_SETS[type]();
  return items.map((item) => {
    const checked = set.has(item.name) ? "checked" : "";
    const label = item.label || (type === "gun" ? gunLabel(item.name) : item.name);
    const title = item.title ? ` title="${escapeAttr(item.title)}"` : "";
    return `<label class="check-item"${title}><input type="checkbox" data-filter="${type}" value="${escapeAttr(item.name)}" ${checked} /><span>${escapeHtml(label)}</span><span class="count">${item.count.toLocaleString("ko-KR")}</span></label>`;
  }).join("");
}
function option(value, label, selected) {
  return `<option value="${escapeAttr(value)}" ${value === selected ? "selected" : ""}>${escapeHtml(label)}</option>`;
}

// 사이드바만 다시 그림(스크롤·포커스·모바일 접힘 상태 유지)
function refreshSidebar() {
  const side = document.querySelector(".sidebar");
  if (!side) return;
  const fold = side.querySelector(".filter-fold");
  const open = fold ? fold.open : !mqMobile.matches;
  const top = side.scrollTop;
  const listTops = [...side.querySelectorAll(".check-list")].map((el) => el.scrollTop);
  const key = focusKey(document.activeElement);
  side.innerHTML = renderFilterPanel(open);
  side.scrollTop = top;
  side.querySelectorAll(".check-list").forEach((el, i) => { el.scrollTop = listTops[i] || 0; });
  if (key) side.querySelector(key)?.focus({ preventScroll: true });
}
function focusKey(el) {
  if (!el || !el.closest?.(".sidebar")) return null;
  for (const a of ["data-filter", "data-field-all", "data-region-group", "data-field-group"]) {
    if (el.hasAttribute(a)) {
      const base = `[${a}="${CSS.escape(el.getAttribute(a))}"]`;
      return a === "data-filter" ? `${base}[value="${CSS.escape(el.value)}"]` : base;
    }
  }
  return el.id ? `#${CSS.escape(el.id)}` : null;
}

/* ---------- 이벤트 ---------- */
const debouncedRender = debounce(renderDynamic, 160);
function bindStaticEvents() {
  for (const id of ["query", "university", "major"]) {
    document.querySelector(`#${id}`).addEventListener("input", (e) => {
      state[id] = e.target.value; state.page = 1; debouncedRender();
    });
  }
  document.querySelector("#sort").addEventListener("change", (e) => {
    if (!e.target.value) return;
    state.sort = e.target.value; state.page = 1; renderDynamic();
  });
  const side = document.querySelector(".sidebar");
  side.addEventListener("input", (e) => {
    if (e.target.id === "percentile") {
      state.percentile = e.target.value; state.page = 1; debouncedRender();
    }
  });
  side.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "band") { state.band = t.value; state.page = 1; renderDynamic(); return; }
    const type = t.dataset?.filter;
    if (type && FILTER_SETS[type]) { toggleSet(FILTER_SETS[type](), t.value, t.checked); afterFilterChange(); return; }
    if (t.dataset?.fieldAll) {
      const g = fieldGroups().find((x) => x.name === t.dataset.fieldAll);
      g?.fields.forEach((f) => toggleSet(state.fields, f, t.checked));
      afterFilterChange(); return;
    }
    if (t.id === "showNoCut") { state.showNoCut = t.checked; afterFilterChange(); }
  });
  side.addEventListener("click", (e) => {
    const rg = e.target.closest("[data-region-group]");
    if (rg) {
      const g = regionGroups().find((x) => x.name === rg.dataset.regionGroup);
      if (g) {
        const on = g.list.every((n) => state.regions.has(n));
        g.list.forEach((n) => toggleSet(state.regions, n, !on));
        afterFilterChange();
      }
      return;
    }
    const fg = e.target.closest("[data-field-group]");
    if (fg) {
      ui.fieldGroup = ui.fieldGroup === fg.dataset.fieldGroup ? "" : fg.dataset.fieldGroup;
      refreshSidebar();
    }
  });
  document.querySelector(".top-actions").addEventListener("click", (e) => {
    if (e.target.closest("[data-action='reset']")) resetState();
  });
  document.querySelector(".view-bar").addEventListener("click", (e) => {
    const v = e.target.closest("[data-view]");
    if (v && v.dataset.view !== state.view) {
      state.view = v.dataset.view; state.drawerOpen = false; renderDynamic(); return;
    }
    if (e.target.closest("[data-action='download']")) downloadXlsx();
  });
  const tab = document.querySelector("#tabContent");
  tab.addEventListener("click", handleTabClick);
  tab.addEventListener("keydown", handleTabKeydown);
  document.querySelector("#drawerHost").addEventListener("click", (e) => {
    if (e.target.closest("[data-action='close-drawer']")) closeDrawer();
  });

  document.querySelector("#resultSummary").addEventListener("click", (e) => {
    if (e.target.closest("[data-action='show-nc']")) { state.showNoCut = true; afterFilterChange(); return; }
    const chipButton = e.target.closest("[data-chip]");
    if (!chipButton) return;
    if (chipButton.dataset.chip === "all") { resetState(); return; }
    const chip = lastChips[Number(chipButton.dataset.chip)];
    if (chip) removeFilter(chip);
  });
}
function toggleSet(set, value, checked) { checked ? set.add(value) : set.delete(value); }
function afterFilterChange() { state.page = 1; refreshSidebar(); renderDynamic(); }

function handleTabClick(e) {
  const action = e.target.closest("[data-action]")?.dataset.action;
  if (action === "prev-page") { state.page = Math.max(1, state.page - 1); renderDynamic(); return; }
  if (action === "next-page") {
    const maxPage = Math.max(1, Math.ceil(lastView.length / state.pageSize));
    state.page = Math.min(maxPage, state.page + 1); renderDynamic(); return;
  }
  const header = e.target.closest("[data-sort-key]");
  if (header) { applySort(nextSort(header.dataset.sortKey), header.dataset.sortKey); return; }
  const row = e.target.closest("tr[data-id]");
  if (row) selectRow(row.dataset.id);
}
function applySort(value, focusKeyName) {
  state.sort = value; state.page = 1;
  renderDynamic();
  if (focusKeyName) document.querySelector(`#tabContent [data-sort-key="${CSS.escape(focusKeyName)}"]`)?.focus();
}
function selectRow(id) {
  state.selectedId = id;
  if (isDrawerMode()) {
    state.drawerOpen = true;
    renderDynamic();
    document.querySelector("#drawerHost .drawer-close")?.focus();
  } else {
    renderDynamic();
    focusRow(id);
  }
}
function closeDrawer() {
  if (!state.drawerOpen) return;
  state.drawerOpen = false;
  renderDrawer();
  focusRow(state.selectedId);
}
function focusRow(id) {
  if (!id) return;
  const el = document.querySelector(`#tabContent tr[data-id="${CSS.escape(id)}"]`);
  if (el) el.focus();
}
function handleTabKeydown(e) {
  const row = e.target.closest("tr[data-id]");
  if (!row || e.target !== row) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault(); selectRow(row.dataset.id);
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const sib = e.key === "ArrowDown" ? row.nextElementSibling : row.previousElementSibling;
    if (sib && sib.matches("tr[data-id]")) sib.focus();
  }
}
// 상세 서랍: Esc로 닫기, Tab은 서랍 안에서만 돌기
document.addEventListener("keydown", (e) => {
  const drawer = document.querySelector("#drawerHost .detail-panel.drawer");
  if (!drawer) return;
  if (e.key === "Escape") { e.preventDefault(); closeDrawer(); return; }
  if (e.key !== "Tab") return;
  const items = [...drawer.querySelectorAll("button, [href], summary, input, select, [tabindex]:not([tabindex='-1'])")]
    .filter((el) => !el.disabled && el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1];
  if (!drawer.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
function resetState() {
  Object.assign(state, {
    query: "", university: "", major: "", sort: "avg70_desc", page: 1, selectedId: null,
    percentile: "", band: "3", showNoCut: false, drawerOpen: false,
  });
  for (const k of ["regions", "guns", "tracks", "fields", "kinds", "ugs"]) state[k].clear();
  ui.fieldGroup = "";
  mount();
}

/* ---------- 렌더 ---------- */
function renderDynamic() {
  const records = visibleRecords();
  renderSummary(records);
  syncControls();
  document.querySelector("#tabContent").innerHTML = state.view === "wide" ? renderWide(records) : renderResults(records);
  renderDrawer();
}
function syncControls() {
  const sel = document.querySelector("#sort");
  if (sel) {
    const known = SORT_OPTIONS.some(([v]) => v === state.sort);
    let temp = sel.querySelector("option[data-temp]");
    if (known) {
      temp?.remove();
      sel.value = state.sort;
    } else {
      if (!temp) {
        temp = document.createElement("option");
        temp.dataset.temp = "1";
        temp.value = "";
        temp.textContent = "표 머리글로 정렬 중";
        sel.appendChild(temp);
      }
      sel.value = "";
    }
  }
  document.querySelectorAll(".view-bar [data-view]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
  });
  const dl = document.querySelector(".view-bar [data-action='download']");
  if (dl && !dl.dataset.busy) dl.disabled = !lastView.length;
}
function renderDrawer() {
  const host = document.querySelector("#drawerHost");
  if (!host) return;
  const rec = isDrawerMode() && state.drawerOpen ? byId(state.selectedId) : null;
  document.body.classList.toggle("drawer-open", !!rec);
  host.innerHTML = rec ? `<div class="drawer-backdrop" data-action="close-drawer"></div>${renderDetail(rec, true)}` : "";
}
// 적용 중인 필터를 칩 목록으로 수집(요약 스트립에서 개별 해제 가능).
let lastChips = [];

function activeFilterChips() {
  const chips = [];
  const push = (type, value, label) => chips.push({ type, value, label });
  if (state.query.trim()) push("query", "", `검색 “${state.query.trim()}”`);
  if (state.university.trim()) push("university", "", `대학 ${state.university.trim()}`);
  if (state.major.trim()) push("major", "", `모집단위·전형 ${state.major.trim()}`);
  if (state.percentile !== "" && toNumber(state.percentile) !== null) push("percentile", "", `내 백분위 ${state.percentile} ±${state.band}`);
  state.regions.forEach((v) => push("region", v, v));
  state.tracks.forEach((v) => push("track", v, `계열 ${TRACKS.find((t) => t.key === v)?.label || v}`));
  state.fields.forEach((v) => push("field", v, v));
  state.guns.forEach((v) => push("gun", v, gunLabel(v)));
  state.kinds.forEach((v) => push("kind", v, v));
  state.ugs.forEach((v) => push("ug", v, UGROUPS.find((g) => g.key === v)?.label || v));
  if (state.showNoCut) push("nocut", "", "컷 미공개 포함");
  return chips;
}

function removeFilter(chip) {
  switch (chip.type) {
    case "query": state.query = ""; break;
    case "university": state.university = ""; break;
    case "major": state.major = ""; break;
    case "percentile": state.percentile = ""; break;
    case "nocut": state.showNoCut = false; break;
    default: FILTER_SETS[chip.type]?.().delete(chip.value);
  }
  state.page = 1;
  mount(); // 입력·체크박스 DOM을 상태와 다시 맞추기 위해 전체 재마운트
}

function renderSummary(records) {
  const vals = records.map((r) => latest(r, avg70)).filter((v) => v !== null);
  const med = vals.length ? medianOf(vals) : null;
  const unis = new Set(records.map((r) => r.unvCd)).size;
  const scaleShown = records.filter(hasHwansanFallback).length;
  // 2026 전체 경쟁률(지원자 합÷모집 합)·충원율(충원 합÷모집 합)
  let seats = 0, apps = 0, seatsW = 0, filled = 0;
  for (const r of records) {
    const m = recruit(r, RESULT_YEAR), c = competition(r, RESULT_YEAR), w = chungwon(r, RESULT_YEAR);
    if (m && c !== null) { seats += m; apps += m * c; }
    if (m && w !== null) { seatsW += m; filled += w; }
  }
  const compAll = seats ? apps / seats : null;
  const fillRate = seatsW ? (filled / seatsW) * 100 : null;
  // 3년 흐름: 세 해 비교값이 모두 있는 모집단위만 평균
  const full = records.filter((r) => YEARS.every((y) => avg70(r, y) !== null));
  const mean = (list, y) => fmtNum(list.reduce((s, r) => s + avg70(r, y), 0) / list.length);
  const clean = full.filter((r) => !YEARS.some((y) => basisFlags(r, y).length));
  const total = DATA.records.filter((r) => r._ok && !isDefaultHiddenRecord(r) && (state.showNoCut || !r.nc)).length;

  lastChips = activeFilterChips();
  const chipsHtml = lastChips.length
    ? `<div class="active-filters">
        <span class="af-label">적용 필터</span>
        ${lastChips
          .map(
            (chip, index) =>
              `<button type="button" class="filter-chip" data-chip="${index}" aria-label="${escapeAttr(chip.label)} 필터 해제">${escapeHtml(chip.label)}<i aria-hidden="true">×</i></button>`
          )
          .join("")}
        <button type="button" class="filter-chip clear-all" data-chip="all">전체 해제</button>
      </div>`
    : "";
  const scaleNote = scaleShown ? `<span class="stat-note">환산70 표시 ${scaleShown.toLocaleString("ko-KR")}건</span>` : "";
  const trend = full.length
    ? `<div class="trend-line" title="2025는 2026과 같은 방식(국·수·탐 영역 평균)으로 맞춘 값입니다.">
        <span class="t-label">평균백분위 70%컷 3년 흐름</span>
        ${YEARS.map((y) => `<span>${y} <b>${mean(full, y)}</b></span>`).join('<span class="arrow" aria-hidden="true">→</span>')}
        <span class="t-note">세 해 모두 값이 있는 ${full.length.toLocaleString("ko-KR")}개 모집단위 평균</span>
        ${clean.length < full.length ? `<span class="t-basis"><b class="bf-mark">※</b> ${clean.length
          ? `기준이 다른 해로 보이는 값이 든 ${(full.length - clean.length).toLocaleString("ko-KR")}곳을 빼면 ${YEARS.map((y) => mean(clean, y)).join(" → ")} (${clean.length.toLocaleString("ko-KR")}곳)`
          : "모두 기준이 다른 해로 보이는 값이 들어 있어 흐름으로 읽기 어렵습니다"}</span>` : ""}
      </div>`
    : "";
  const ncLine = !state.showNoCut && lastHiddenNoCut
    ? `<div class="nc-line">세 해 모두 컷을 내지 않은 모집단위 ${lastHiddenNoCut.toLocaleString("ko-KR")}개는 숨겼습니다. <button type="button" class="link-btn" data-action="show-nc">함께 보기</button></div>`
    : "";
  document.querySelector("#resultSummary").innerHTML = `
    <div class="stat-strip">
      <span class="stat"><b>${records.length.toLocaleString("ko-KR")}</b>모집단위</span>
      <span class="stat"><b>${unis}</b>대학</span>
      <span class="stat"><b>${med == null ? "–" : med}</b>평균백분위 70% 중앙값</span>
      <span class="stat" title="2026 지원자 수(경쟁률×모집인원) 합 ÷ 모집인원 합"><b>${compAll == null ? "–" : `${fmtNum(compAll, 2)} : 1`}</b>2026 전체 경쟁률</span>
      <span class="stat" title="2026 충원(추가 합격) 인원 합 ÷ 모집인원 합 — 충원 인원을 낸 모집단위만"><b>${fillRate == null ? "–" : `${fmtNum(fillRate, 0)}%`}</b>2026 충원율</span>
      ${scaleNote}
      <span class="stat-total">전체 ${total.toLocaleString("ko-KR")}개</span>
    </div>
    ${trend}
    ${ncLine}
    ${chipsHtml}`;
}
function medianOf(values) {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
}

function gunTag(record) {
  const cls = { "가": "comp", "나": "subj", "다": "" }[record.gun] || "";
  return `<span class="track-tag ${cls}">${escapeHtml(gunLabel(record.gun))}</span>`;
}

// 정렬 머리글: 누를 때마다 높은순↔낮은순
function sortTh(key, label, cls = "", sub = "", attrs = "") {
  const cur = parseSort(state.sort);
  const active = cur.key === key;
  const asc = active && cur.dir === "asc";
  const aria = active ? (asc ? "ascending" : "descending") : "none";
  return `<th class="${cls} sortable${active ? " active" : ""}" aria-sort="${aria}"${attrs ? ` ${attrs}` : ""}><button type="button" class="th-sort" data-sort-key="${key}" title="${escapeAttr(label)} 정렬">${escapeHtml(label)}<i class="sort-mark" aria-hidden="true">${asc ? "▲" : "▼"}</i>${sub ? `<span>${escapeHtml(sub)}</span>` : ""}</button></th>`;
}

function emptyResults() {
  return `
    <div class="empty">
      <div class="empty-inner">
        <span class="empty-icon" aria-hidden="true">🔍</span>
        <strong>조건에 맞는 모집단위가 없습니다</strong>
        <span>필터를 일부 해제하거나 허용 범위(±)를 넓혀 보세요.</span>
      </div>
    </div>
  `;
}
function pagerHtml(total, start) {
  const maxPage = Math.max(1, Math.ceil(total / state.pageSize));
  return `
    <div class="pager">
      <span>${(start + 1).toLocaleString("ko-KR")}-${Math.min(start + state.pageSize, total).toLocaleString("ko-KR")} / ${total.toLocaleString("ko-KR")}</span>
      <div class="pager-actions">
        <button class="button secondary" data-action="prev-page" ${state.page <= 1 ? "disabled" : ""}>이전</button>
        <button class="button secondary" data-action="next-page" ${state.page >= maxPage ? "disabled" : ""}>다음</button>
      </div>
    </div>`;
}

function renderResults(records) {
  if (!records.length) return emptyResults();
  const start = (state.page - 1) * state.pageSize;
  const pageRecords = records.slice(start, start + state.pageSize);
  const drawer = isDrawerMode();
  const selected = byId(state.selectedId) || pageRecords[0];
  return `
    <div class="result-layout${drawer ? " single" : ""}">
      <div class="table-shell">
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th class="col-uni">대학</th>
                <th class="col-major">모집단위 · 전형</th>
                <th class="col-yr">모집</th>
                <th class="col-yr">경쟁률</th>
                ${sortTh("avg70", "평균백분위 70%", "col-yr col-primary", "24 · 25 · 26 (25는 2026과 같은 방식)")}
              </tr>
            </thead>
            <tbody>${pageRecords.map(renderRow).join("")}</tbody>
          </table>
        </div>
        ${pagerHtml(records.length, start)}
      </div>
      ${drawer ? "" : renderDetail(selected)}
    </div>`;
}

function rowAttrs(record) {
  const sel = record.id === state.selectedId;
  return `class="${sel ? "selected" : ""}" data-id="${record.id}" tabindex="0" aria-selected="${sel ? "true" : "false"}"`;
}

function renderRow(record) {
  return `
    <tr ${rowAttrs(record)}>
      <td class="col-uni"><div class="cell-main"><strong title="${escapeAttr(record.university)}">${escapeHtml(record.university)}</strong><span>${escapeHtml(record.region)}</span></div></td>
      <td class="col-major"><div class="cell-main"><strong title="${escapeAttr(record.dept)}">${escapeHtml(record.dept)}${record.variant ? ` <span class="variant-tag">${escapeHtml(record.variant)}</span>` : ""}</strong><span title="${escapeAttr(record.jname)}">${gunTag(record)} <b class="jeonhyeong">${escapeHtml(shortAdmission(record.jname))}</b>${rowStatusTags(record)}</span></div></td>
      <td class="col-yr">${latestCell(record, recruit)}</td>
      <td class="col-yr">${latestCell(record, competition)}</td>
      <td class="col-yr col-primary">${score3(record)}${diffBadge(record)}</td>
    </tr>`;
}

/* ---------- 3년 한눈에(넓은 표) ---------- */
function renderWide(records) {
  if (!records.length) return emptyResults();
  const start = (state.page - 1) * state.pageSize;
  const pageRecords = records.slice(start, start + state.pageSize);
  const yearHead = YEARS.map((y) => `<th colspan="4" class="yg${y === RESULT_YEAR ? " now" : ""}">${y}${y === 2025 ? "<span>평균은 2026과 같은 방식</span>" : ""}</th>`).join("");
  const subHead = YEARS.map((y) => [
    sortTh(`m${y}`, "모집", "num ys"),
    sortTh(`c${y}`, "경쟁률", "num"),
    sortTh(`w${y}`, "충원", "num"),
    sortTh(`a${y}`, "평균70", `num avg${y === RESULT_YEAR ? " now" : ""}`),
  ].join("")).join("");
  const cols = `<colgroup><col class="c-name" />${YEARS.map(() => '<col class="c-m" /><col class="c-c" /><col class="c-w" /><col class="c-a" />').join("")}<col class="c-d" /></colgroup>`;
  return `
    <div class="wide-wrap">
      <div class="table-shell">
        <div class="table-scroll wide-scroll">
          <table class="wide-table">
            ${cols}
            <thead>
              <tr>${sortTh("uni", "대학 · 모집단위", "stick-col", "", 'rowspan="2"')}${yearHead}${sortTh("delta", "25→26", "num ys delta-col", "평균70 변화", 'rowspan="2"')}</tr>
              <tr>${subHead}</tr>
            </thead>
            <tbody>${pageRecords.map(renderWideRow).join("")}</tbody>
          </table>
        </div>
        ${pagerHtml(records.length, start)}
      </div>
      <p class="wide-note">평균70 = 평균백분위 70%컷. 파란 <span class="inline-scale">환</span>은 백분위 대신 낸 대학별 환산점수, 회색 기울임은 합계·등급처럼 백분위가 아닌 발표값이라 비교에서 뺀 값입니다. <b class="bf-mark">※</b>는 다른 해와 다른 기준으로 적힌 것으로 보이는 값이라, 이 값이 낀 25→26 변화는 흐리게 보입니다.</p>
    </div>`;
}
function renderWideRow(record) {
  const cells = YEARS.map((y) => {
    const d = yearData(record, y);
    if (!d) return `<td class="ys muted-cell" colspan="4">자료 없음</td>`;
    const gunNote = d.g ? `<i class="gun-note" title="${y}에는 ${gunLabel(d.g)}">${escapeHtml(d.g)}</i>` : "";
    return `<td class="num ys">${gunNote}${fmt(d.m?.[2])}</td><td class="num">${fmt(d.c)}</td><td class="num">${fmt(d.w)}</td><td class="num avg${y === RESULT_YEAR ? " now" : ""}${basisFlags(record, y).length ? " bf" : ""}">${wideScore(record, y)}</td>`;
  }).join("");
  return `
    <tr ${rowAttrs(record)}>
      <td class="stick-col"><div class="cell-main"><strong title="${escapeAttr(record.university)}">${escapeHtml(record.university)}</strong><span class="w-dept" title="${escapeAttr(record.dept)}">${escapeHtml(record.dept)}${record.variant ? ` <span class="variant-tag">${escapeHtml(record.variant)}</span>` : ""}</span><span title="${escapeAttr(record.jname)}">${gunTag(record)} <b class="jeonhyeong">${escapeHtml(shortAdmission(record.jname))}</b>${rowStatusTags(record)}</span></div></td>
      ${cells}
      <td class="num ys">${deltaHtml(record) || "–"}</td>
    </tr>`;
}
function wideScore(record, y) {
  const m = resultScore(record, y);
  if (m.type === "empty") return "–";
  if (m.type === "scale") return `<span class="inline-scale" title="${escapeAttr(m.title)}">환 ${escapeHtml(m.value)}</span>`;
  if (m.type === "off") return `<span class="off-val" title="${escapeAttr(m.title)}">${escapeHtml(m.value)}</span>`;
  return `<span title="${escapeAttr(m.title)}">${escapeHtml(m.value)}${m.mark}</span>`;
}
// 25→26 변화. 어느 한 해라도 기준이 다른 해로 보이면 흐리게 하고 ※
function deltaHtml(record, label = "", title = "") {
  const d = avgDelta(record);
  if (d === null) return "";
  const off = [2025, 2026].filter((y) => basisFlags(record, y).length);
  const cls = off.length ? "off" : d >= 0.5 ? "up" : d <= -0.5 ? "down" : "flat";
  const tip = off.length ? `${josa(off.join("·"), "이", "가")} 기준이 다른 해로 보여 실제 변화로 읽기 어렵습니다` : title;
  return `<span class="delta ${cls}"${tip ? ` title="${escapeAttr(tip)}"` : ""}>${label}${d > 0 ? "+" : ""}${fmtNum(d)}${off.length ? '<sup class="bf-mark">※</sup>' : ""}</span>`;
}

function cellVal(v) { return v == null ? "–" : v; }
function latestCell(record, accessor) {
  const found = latestEntry(record, accessor);
  if (!found) return "–";
  const year = found.year === RESULT_YEAR ? "" : ` <span class="cell-year">${String(found.year).slice(2)}</span>`;
  return `${escapeHtml(found.value)}${year}`;
}

// 한 지표의 3개년 값을 한 셀에 미니표기. 2026 강조.
function yr3(record, accessor) {
  const cells = YEARS.map((y) => {
    const v = accessor(record, y);
    const now = y === RESULT_YEAR;
    return `<span class="y${now ? " now" : ""}"><i>${String(y).slice(2)}</i>${v == null ? "–" : v}</span>`;
  }).join("");
  return `<div class="yr3">${cells}</div>`;
}

function score3(record) {
  const cells = YEARS.map((y) => {
    const metric = resultScore(record, y);
    const now = y === RESULT_YEAR;
    const cls = ["y", now ? "now" : "", metric.type === "scale" ? "scale" : "", metric.type === "empty" ? "empty" : "", metric.type === "off" ? "off" : "", metric.mark ? "bf" : ""].filter(Boolean).join(" ");
    const label = metric.type === "scale" ? "<em>환</em>" : "";
    const value = metric.value == null ? "–" : metric.value;
    return `<span class="${cls}" title="${escapeAttr(metric.title)}"><i>${String(y).slice(2)}</i>${label}<b>${escapeHtml(value)}${metric.mark || ""}</b></span>`;
  }).join("");
  return `<div class="yr3 score3">${cells}</div>`;
}

// 수능 반영 과목 수 배지 — 반영비율 표에 명시된 소수영역(1~3과목) 모집단위만(확인된 것만)
function areaTag(record) {
  if (!record.areas) return "";
  const n = record.areas.length;
  return ` <span class="area-tag" title="이 모집단위는 수능 ${n}과목(${record.areas.join("·")})만 반영합니다. 평균백분위가 4과목 반영 대학과 다른 척도이니 비교에 주의하세요.">수능 ${n}과목</span>`;
}

function scaleTag(record) {
  return "";
}

function ncTag(record) {
  return record.nc ? ` <span class="year-tag" title="대학이 세 해 모두 백분위·환산점수 컷을 내지 않았습니다. 모집인원·경쟁률·충원만 있습니다.">컷 미공개</span>` : "";
}

function missingYearTag(record) {
  if (yearData(record, RESULT_YEAR) || !hasAnyYearData(record)) return "";
  if (relatedHistory(record).some((r) => yearData(r, RESULT_YEAR))) {
    return ` <span class="year-tag related-year" title="같은 대학·모집단위의 ${RESULT_YEAR}학년도 결과가 전형명 또는 모집군이 바뀐 별도 원자료 행에 있습니다. 상세의 관련 전형 결과를 확인하세요.">관련연도</span>`;
  }
  return ` <span class="year-tag related-year" title="전형명 또는 모집군 변경으로 ${RESULT_YEAR}학년도 결과가 다른 원자료 행에 있을 수 있습니다. 대학명과 모집단위 중심으로 함께 확인하세요.">관련연도</span>`;
}

function rowStatusTags(record) {
  return `${areaTag(record)}${scaleTag(record)}${ncTag(record)}${missingYearTag(record)}`;
}

function scaleOnlyNotice(record) {
  if (!hasHwansanFallback(record)) return "";
  return `<p class="cmp-note warn">백분위가 없는 연도는 <b>대학별 환산점수 70%컷</b>을 파란색 환산70으로 표시합니다. 환산점수는 대학별 만점·산출식이 달라 대학 간 백분위 비교와 내 백분위 매칭에서는 제외하고, 같은 대학·같은 전형 안의 참고값으로 보세요.</p>`;
}

// 내 백분위 입력 시: 최신 70%컷과의 차를 표기(+여유 / -부족)
function diffBadge(record) {
  const d = pctDiff(record);
  if (d === null) return "";
  const sign = d > 0 ? "+" : "";
  const cls = d >= 0 ? "up" : "down";
  return `<div class="diff-badge ${cls}" title="내 백분위 − 70%컷">${sign}${d.toFixed(1)}</div>`;
}

/* ---------- 상세 패널 ---------- */
// 상세 히어로: 대표 수치(평균백분위 70%컷, 없으면 환산70)와 경쟁률을 크게 표시.
function detailHero(record) {
  const cut = latestEntry(record, avg70);
  const scale = cut ? null : latestEntry(record, hwansan70);
  const comp = latestEntry(record, competition);
  const yearBadge = (entry) =>
    entry && entry.year !== RESULT_YEAR ? ` <span class="year-tag">${String(entry.year).slice(2)}</span>` : "";

  let extras = deltaHtml(record, "25→26 ", "평균백분위 70%컷 전년 대비(2025는 2026과 같은 방식으로 맞춘 값)");
  const target = toNumber(state.percentile);
  if (target !== null && cut) {
    const d = Math.round((target - cut.value) * 10) / 10;
    extras += `<span class="diff-badge ${d >= 0 ? "up" : "down"}" title="내 백분위 − 70%컷">내 백분위와 차 ${d > 0 ? "+" : ""}${d.toFixed(1)}</span>`;
  }

  const primary = cut
    ? `<div class="cut-box primary">
        <span class="cut-label">평균백분위 70%컷${yearBadge(cut)}</span>
        <strong>${escapeHtml(cut.value)}${basisMark(record, cut.year)}</strong>
        ${extras || `<span class="cut-note">국·수·탐 평균 · 높을수록 우수</span>`}
      </div>`
    : scale
      ? `<div class="cut-box primary scale-box">
          <span class="cut-label">환산점수 70%컷 (대학별)${yearBadge(scale)}</span>
          <strong>${escapeHtml(scale.value)}</strong>
          <span class="cut-note">대학별 산출식 · 타 대학과 비교 불가</span>
        </div>`
      : `<div class="cut-box primary">
          <span class="cut-label">평균백분위 70%컷</span>
          <strong>–</strong>
          <span class="cut-note">${record.nc ? "대학이 컷을 내지 않음" : "점수 미공시"}</span>
        </div>`;

  return `
    <div class="cut-hero">
      ${primary}
      <div class="cut-box">
        <span class="cut-label">경쟁률${yearBadge(comp)}</span>
        <strong>${comp ? escapeHtml(comp.value) : "–"}</strong>
        <span class="cut-note">최종 경쟁률</span>
      </div>
    </div>`;
}

// 기준이 다른 해로 보이는 값 설명(툴팁이 없는 휴대전화에서도 보이게 글로)
function basisNotes(record) {
  const items = YEARS.filter((y) => basisFlags(record, y).length)
    .map((y) => `<li><b>${y}</b> <strong>${escapeHtml(avg70(record, y))}</strong> ${escapeHtml(basisText(record, y))}</li>`);
  if (!items.length) return "";
  return `<div class="basis-note"><p><b class="bf-mark">※</b> <b>기준이 다른 해로 보이는 값이 있습니다.</b> 표시만 달고 값은 그대로 두었습니다. 작년·2년 전 컷으로 쓸 때는 이 해를 빼거나, 같은 기준의 값끼리만 견주세요.</p><ul>${items.join("")}</ul></div>`;
}

// 비교값을 다시 계산했거나 비교에서 뺀 연도 설명
function avgNotes(record) {
  const items = [];
  for (const y of YEARS) {
    const d = yearData(record, y);
    if (!d?.af) continue;
    if (d.af === "c") {
      const why = d.ac
        ? ["kor", "math", "ta"].every((k) => d.p70[k])
          ? `이 모집단위의 2026 발표 평균이 ${d.ac} 두 영역 평균이라 같은 영역으로 맞췄습니다.`
          : `${y}는 ${d.ac} 두 영역 값만 있어 그 두 영역을 한 번씩만 넣어 평균 냈습니다.`
        : "2025 발표 평균은 대학마다 계산 방식이 달라(탐구를 두 과목으로 따로 센 곳이 많음) 2026과 같은 방식으로 맞췄습니다.";
      items.push(`<li><b>${y}</b> 비교에 쓴 평균백분위 70%컷 <strong>${escapeHtml(d.a)}</strong> = ${d.ac ? `${escapeHtml(d.ac)} 두 영역` : "국·수·탐 세 영역"} 평균으로 다시 계산한 값(대학 발표 ${escapeHtml(d.p70?.avg ?? "–")}). ${why}</li>`);
    } else if (AF_TEXT[d.af]) {
      items.push(`<li><b>${y}</b> 대학 발표 평균 ${escapeHtml(d.p70?.avg ?? "–")} — ${AF_TEXT[d.af]}이라 비교·정렬·평균에서 뺐습니다.</li>`);
    }
  }
  return items.length ? `<ul class="note-list avg-notes">${items.join("")}</ul>` : "";
}

function renderDetail(record, drawer = false) {
  if (!record) return `<aside class="detail-panel"><div class="panel panel-pad empty">선택된 모집단위가 없습니다.</div></aside>`;
  const trLabel = TRACKS.find((t) => t.key === record.tr)?.label || record.tr;
  const bar = drawer
    ? `<div class="drawer-bar"><span>모집단위 상세</span><button type="button" class="button secondary drawer-close" data-action="close-drawer" aria-label="상세 닫기">닫기 ✕</button></div>`
    : "";
  const dialog = drawer ? ` role="dialog" aria-modal="true" aria-label="${escapeAttr(`${record.university} ${record.dept} 상세`)}"` : "";
  return `
    <aside class="detail-panel${drawer ? " drawer" : ""}"${dialog}>
      ${bar}
      <section class="panel panel-pad">
        <div class="detail-head">
          <div class="chip-row">
            ${gunTag(record)}
            <span class="chip">${escapeHtml(record.region)}</span>
            ${record.kd ? `<span class="chip">${escapeHtml(record.kd)}</span>` : ""}
            ${trLabel ? `<span class="chip">${escapeHtml(trLabel)}</span>` : ""}
            ${record.fd ? `<span class="chip">${escapeHtml(record.fd)}</span>` : ""}
            ${record.variant ? `<span class="chip">${escapeHtml(record.variant)}</span>` : ""}
            ${record.nc ? `<span class="chip">컷 미공개</span>` : ""}
          </div>
          <h2>${escapeHtml(record.university)} ${escapeHtml(record.dept)}</h2>
          <p class="detail-jeonhyeong">${escapeHtml(record.jname)}</p>
        </div>
        ${detailHero(record)}
        ${basisNotes(record)}
        ${record.areas ? `<p class="area-note">⚠ 이 모집단위는 수능 <b>${record.areas.length}과목</b>(${record.areas.join("·")})만 반영합니다(반영비율 표 기준). 평균백분위는 이 과목들의 평균이라 4과목 반영 대학과 직접 비교는 부적절합니다.</p>` : ""}
        ${scaleOnlyNotice(record)}
        ${avgNotes(record)}
        <div class="section-title" style="margin-top:14px"><h3>모집 · 경쟁 · 충원</h3><span>2024·2025·2026</span></div>
        ${recruitTable(record)}
        ${relatedHistoryTable(record)}
      </section>
      <section class="panel panel-pad">
        <div class="section-title"><h3>수능 백분위 (3개년)</h3><span>국·수·탐·영</span></div>
        <p class="cmp-note">백분위는 대학 간 단순 비교를 위해 사용한 공통 척도입니다. <b>표준점수·환산점수</b>를 반영하는 대학은 실제 반영식에 따라 백분위 순서와 유불리가 달라질 수 있습니다.</p>
        <div class="sub-h">70%컷 (국·수·탐·영)</div>
        ${pctTable(record, "p70")}
        <div class="sub-h">50%컷 (국·수·탐·영)</div>
        ${pctTable(record, "p50")}
        <p class="tam-hint">탐구: 2026은 두 과목을 따로(사=사회탐구, 과=과학탐구, 직=직업탐구), 2025는 두 과목 평균. 평균 칸은 대학 발표값이고, 파란 '비교'는 연도 비교에 쓴 값입니다.</p>
        <details class="method-details" style="margin-top:12px">
          <summary>수능 환산점수 (대학별 산출식 참고)</summary>
          <p class="cmp-note warn">환산점수는 대학별 만점·산출식이 달라 대학 간 직접 비교보다 같은 대학·같은 전형 안의 참고값으로 보세요.</p>
          ${hwansanTable(record)}
        </details>
        ${notes(record)}
      </section>
    </aside>`;
}

// 모집·경쟁·충원 (3개년). 그해 모집군이 달랐으면 그해 군, 학과 이름이 달랐으면 그해 이름을 보여 줌.
function recruitTable(record) {
  const showName = YEARS.some((y) => yearData(record, y)?.dn);
  const rows = YEARS.map((y) => {
    const d = yearData(record, y);
    const now = y === RESULT_YEAR ? "now-row" : "";
    if (!d) return `<tr class="${now}"><th>${y}</th><td colspan="${showName ? 5 : 4}" class="muted-cell">자료 없음</td></tr>`;
    const nameCell = showName
      ? `<td class="year-jname" title="${escapeAttr(d.dn || record.dept)}">${d.dn ? escapeHtml(d.dn) : '<span class="muted">지금과 같음</span>'}</td>`
      : "";
    return `<tr class="${now}"><th>${y}</th><td>${gunTag({ gun: d.g || record.gun })}</td><td>${fmt(d.m?.[2])}</td><td>${fmt(d.c)}</td><td>${fmt(d.w)}</td>${nameCell}</tr>`;
  }).join("");
  return `<div class="table-shell detail-3yr"><table>
    <thead><tr><th>연도</th><th>군</th><th>모집</th><th>경쟁률</th><th>충원</th>${showName ? "<th>그해 학과 이름</th>" : ""}</tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

function relatedHistoryTable(record) {
  const rows = relatedHistory(record).flatMap((r) => (
    YEARS.map((y) => ({ record: r, year: y, data: yearData(r, y) }))
      .filter((row) => row.data)
  ));
  if (!rows.length) return "";
  rows.sort((a, b) => (
    a.year - b.year ||
    String(a.record.gun || "").localeCompare(String(b.record.gun || ""), "ko") ||
    String(a.record.jname || "").localeCompare(String(b.record.jname || ""), "ko")
  ));
  const body = rows.map(({ record: r, year, data }) => (
    `<tr>
      <th>${year}</th>
      <td>${gunTag({ gun: data.g || r.gun })}</td>
      <td class="related-name" title="${escapeAttr(r.jname)}">${escapeHtml(shortAdmission(r.jname))}</td>
      <td>${fmt(data.m?.[2])}</td>
      <td>${fmt(data.c)}</td>
      <td>${fmt(data.w)}</td>
      <td>${scoreInline(r, year)}</td>
    </tr>`
  )).join("");
  return `<div class="related-history">
    <div class="section-title"><h3>모집군 변경/관련 전형 결과</h3><span>원자료 별도 행</span></div>
    <p class="related-note">같은 대학·모집단위·전형 계열이지만 모집군 또는 전형명이 달라 별도 원자료 행으로 보관된 결과입니다.</p>
    <div class="table-shell detail-3yr related-table"><table>
      <thead><tr><th>연도</th><th>군</th><th>전형</th><th>모집</th><th>경쟁률</th><th>충원</th><th>평균70/환산70</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>
  </div>`;
}

function scoreInline(record, year) {
  const metric = resultScore(record, year);
  if (metric.value == null) return "–";
  if (metric.type === "scale") {
    return `<span class="inline-scale" title="${escapeAttr(metric.title)}">환산 ${escapeHtml(metric.value)}</span>`;
  }
  if (metric.type === "off") {
    return `<span class="off-val" title="${escapeAttr(metric.title)}">${escapeHtml(metric.value)}</span>`;
  }
  return `<strong title="${escapeAttr(metric.title)}">${escapeHtml(metric.value)}${metric.mark}</strong>`;
}

// 탐구 칸: 2026은 탐1·탐2를 영역 표시와 함께, 2025는 두 과목 평균(ta)
function tamCell(p) {
  if (p.ta) return `${escapeHtml(p.ta)}<div class="sub-val plain">2과목 평균</div>`;
  const tag = (k) => (k ? `<i class="tk" title="${escapeAttr(TK_NAME[k] || k)}">${escapeHtml(k)}</i>` : "");
  const extra = (x) => (x ? String(x).split(" · ").map((s) => {
    const [k, ...v] = s.split(" ");
    return ` · ${tag(k)}${escapeHtml(v.join(" "))}`;
  }).join("") : "");
  const part = (v, k, x) => (v ? `<span class="tam-part">${tag(k)}${escapeHtml(v)}${extra(x)}</span>` : "");
  const parts = [part(p.t1, p.t1k, p.t1x), part(p.t2, p.t2k, p.t2x)].filter(Boolean);
  return parts.length ? parts.join('<span class="tam-sep"> / </span>') : "–";
}
// 평균 칸: 대학 발표값 + (70%컷이면) 연도 비교에 쓴 값
function avgCell(record, year, key, p) {
  const pub = `<strong>${fmt(p.avg)}</strong>`;
  if (key !== "p70") return pub;
  const d = yearData(record, year);
  const mark = basisMark(record, year);
  if (d?.af === "c") return `${pub}<div class="sub-val" title="${escapeAttr(resultScore(record, year).title)}">비교 ${escapeHtml(d.a)}${mark}</div>`;
  if (d?.af === "s" || d?.af === "g") return `${pub}<div class="sub-val off" title="${escapeAttr(AF_TEXT[d.af])}">비교 제외</div>`;
  if (mark) return `<span title="${escapeAttr(resultScore(record, year).title)}">${pub}${mark}</span>`;
  return pub;
}

// 수능 백분위(70%컷 또는 50%컷)를 3개년 과목별로. 2026 강조.
// 연도별 발표 표 구조에 따라 제공되는 백분위 항목만 표시(미제공 칸은 자료 없음).
function pctTable(record, key) {
  const rows = YEARS.map((y) => {
    const d = yearData(record, y);
    const now = y === RESULT_YEAR ? "now-row" : "";
    const p = d?.[key];
    if (!p) return `<tr class="${now}"><th>${y}</th><td colspan="6" class="muted-cell">자료 없음</td></tr>`;
    return `<tr class="${now}"><th>${y}</th><td>${fmt(p.kor)}</td><td>${fmt(p.math)}</td><td class="tam-cell">${tamCell(p)}</td><td>${avgCell(record, y, key, p)}</td><td>${fmt(p.eng)}</td><td>${fmt(p.hist)}</td></tr>`;
  }).join("");
  return `<div class="table-shell detail-3yr"><table>
    <thead><tr><th>연도</th><th>국어</th><th>수학</th><th>탐구</th><th>평균</th><th>영어</th><th>한국사</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

// 수능 환산점수 (3개년) — 연도별 만점·척도 달라 직접 비교 부적절
function hwansanTable(record) {
  const rows = YEARS.map((y) => {
    const d = yearData(record, y);
    const now = y === RESULT_YEAR ? "now-row" : "";
    if (!d) return `<tr class="${now}"><th>${y}</th><td colspan="3" class="muted-cell">자료 없음</td></tr>`;
    return `<tr class="${now}"><th>${y}</th><td>${fmt(d.hs?.[0])}</td><td>${fmt(d.hs?.[1])}</td><td>${fmt(d.hs?.[2])}</td></tr>`;
  }).join("");
  return `<div class="table-shell detail-3yr"><table>
    <thead><tr><th>연도</th><th>환산50%</th><th>환산70%</th><th>총점</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

function notes(record) {
  const items = YEARS.map((y) => {
    const d = yearData(record, y);
    return d?.note ? `<li><b>${y}</b> ${escapeHtml(d.note)}</li>` : "";
  }).filter(Boolean).join("");
  return items ? `<ul class="note-list">${items}</ul>` : "";
}

/* ---------- 엑셀(xlsx) 내려받기 — 외부 라이브러리 없이 최소 구성 ---------- */
function cellNum(v) {
  if (v === null || v === undefined || v === "") return "";
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && String(v).trim() !== "" ? n : String(v);
}
function p70v(record, year, k) { return cellNum(yearData(record, year)?.p70?.[k]); }
function remarkText(record) {
  const out = [];
  for (const y of YEARS) {
    const d = yearData(record, y);
    if (!d) continue;
    if (d.af === "c") out.push(`${y} 평균은 ${calcNote(record, y)}`);
    else if (AF_TEXT[d.af]) out.push(`${y} 발표 평균 ${d.p70?.avg ?? ""}은 ${AF_TEXT[d.af]}이라 비교 제외`);
    if (d.bf) out.push(`${y} ※ ${basisText(record, y)}`);
    if (d.g) out.push(`${y} 모집군 ${gunLabel(d.g)}`);
    if (d.dn) out.push(`${y} 학과 이름 ${d.dn}`);
    if (d.note) out.push(`${y} ${d.note}`);
  }
  if (record.nc) out.push("컷 미공개");
  if (record.areas) out.push(`수능 ${record.areas.length}과목(${record.areas.join("·")})만 반영`);
  return out.join(" / ");
}
const XLSX_COLS = [
  ["대학", 24, (r) => r.university],
  ["지역", 9, (r) => r.region],
  ["모집군", 7, (r) => gunLabel(r.gun)],
  ["전형명", 30, (r) => r.jname],
  ["전형 구분", 12, (r) => r.kd],
  ["모집단위", 30, (r) => r.dept + (r.variant ? ` (${r.variant})` : "")],
  ["계열", 8, (r) => r.tr],
  ["분야", 18, (r) => r.fd],
  ...YEARS.flatMap((y) => [
    [`${y} 모집`, 8, (r) => recruit(r, y)],
    [`${y} 경쟁률`, 9, (r) => competition(r, y)],
    [`${y} 충원`, 8, (r) => chungwon(r, y)],
    [`${y} 평균백분위70`, 12, (r) => avg70(r, y)],
  ]),
  ["25→26 변화", 10, (r) => avgDelta(r)],
  ["기준이 다른 해(※)", 12, (r) => {
    const years = YEARS.filter((y) => basisFlags(r, y).length);
    return years.length ? `※ ${years.join("·")}` : "";
  }],
  ["2025 평균(대학 발표)", 12, (r) => pubAvg70(r, 2025)],
  ["2025 국어70", 9, (r) => p70v(r, 2025, "kor")],
  ["2025 수학70", 9, (r) => p70v(r, 2025, "math")],
  ["2025 탐구70(2과목 평균)", 12, (r) => p70v(r, 2025, "ta")],
  ["2026 국어70", 9, (r) => p70v(r, 2026, "kor")],
  ["2026 수학70", 9, (r) => p70v(r, 2026, "math")],
  ["2026 탐구1 70", 10, (r) => p70v(r, 2026, "t1")],
  ["2026 탐구2 70", 10, (r) => p70v(r, 2026, "t2")],
  ["2026 탐구 영역", 9, (r) => [yearData(r, 2026)?.p70?.t1k, yearData(r, 2026)?.p70?.t2k].filter(Boolean).join("/")],
  ["2026 영어70(등급)", 10, (r) => p70v(r, 2026, "eng")],
  ["2026 평균백분위50", 12, (r) => cellNum(yearData(r, 2026)?.p50?.avg)],
  ["2026 환산70", 10, (r) => hwansan70(r, 2026)],
  ["2026 환산 만점", 10, (r) => cellNum(yearData(r, 2026)?.hs?.[2])],
  ["비고", 60, remarkText],
];
function xlsxGuideRows(count) {
  const chips = activeFilterChips().map((c) => c.label).join(", ") || "없음(전체)";
  const sortLabel = SORT_OPTIONS.find(([v]) => v === state.sort)?.[1] || "표 머리글 정렬";
  const today = new Date();
  return [
    ["정시(수능위주) 입시결과 2024·2025·2026 — 읽는 법"],
    [""],
    [`내려받은 날: ${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}  ·  모집단위 ${count.toLocaleString("ko-KR")}개`],
    [`적용 조건: ${chips}`],
    [`정렬: ${sortLabel}`],
    [""],
    ["1. 평균백분위70은 수능 평균백분위 70%컷(국어·수학·탐구 영역 평균)입니다. 높을수록 합격자 성적이 높았다는 뜻입니다."],
    ["2. 2025는 대학마다 평균 계산 방식이 달라(탐구를 두 과목으로 따로 센 곳이 많음) 2026과 같은 방식으로 다시 계산한 값입니다. 대학 발표값은 '2025 평균(대학 발표)' 열에 있습니다."],
    ["3. 합계 점수나 등급처럼 백분위가 아닌 값으로 발표된 칸은 평균백분위70을 비웠습니다(비고 열 참고)."],
    ["4. '기준이 다른 해(※)' 열에 적힌 해의 평균백분위70은 다른 해와 다른 기준으로 적힌 것으로 보이는 값입니다. 값은 그대로 두었으니 작년·2년 전 컷으로 쓸 때는 빼고 보세요. 이유는 비고 열에 있습니다."],
    ["5. 환산점수는 대학마다 만점과 계산식이 달라 대학끼리 비교하면 안 됩니다. 같은 대학 안에서만 참고하세요."],
    ["6. 충원은 추가 합격 인원입니다. 빈칸은 대학이 값을 내지 않은 곳입니다."],
    ["7. 백분위·경쟁률 등은 대학 발표 값을 그대로 옮겼습니다. 지원 전에는 반드시 대학 모집요강과 대학 발표 원문을 확인하세요."],
    [""],
    ["출처: 대입정보포털(어디가) 대학 발표 정시(수능위주전형) 입시결과"],
    ["제작: 충청남도교육청진로융합교육원 교육연구사 정재연"],
  ];
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
async function deflateRaw(bytes) {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (e) {
    return null;   // 압축을 못 하면 그대로 저장(파일만 커짐)
  }
}
// ZIP(파일 이름 UTF-8). 압축되면 deflate, 아니면 저장만.
async function zipBlob(files, type) {
  const enc = new TextEncoder();
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.data);
    const crc = crc32(data);
    const packed = await deflateRaw(data);
    const deflated = !!packed && packed.length < data.length;
    const body = deflated ? packed : data;
    const method = deflated ? 8 : 0;
    const head = new Uint8Array(30 + name.length);
    const h = new DataView(head.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true);
    h.setUint16(8, method, true);
    h.setUint16(10, dosTime, true);
    h.setUint16(12, dosDate, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, body.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true);
    h.setUint16(28, 0, true);
    head.set(name, 30);
    parts.push(head, body);
    const cen = new Uint8Array(46 + name.length);
    const c = new DataView(cen.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, method, true);
    c.setUint16(12, dosTime, true);
    c.setUint16(14, dosDate, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, body.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    cen.set(name, 46);
    central.push(cen);
    offset += head.length + body.length;
  }
  const cenSize = central.reduce((s, x) => s + x.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cenSize, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type });
}
function xmlEsc(s) {
  return String(s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function colName(i) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
function cellXml(ref, v, style) {
  if (v === null || v === undefined || v === "") return "";
  const s = style ? ` s="${style}"` : "";
  if (typeof v === "number") return Number.isFinite(v) ? `<c r="${ref}"${s}><v>${v}</v></c>` : "";
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
}
function sheetXml(rows, widths, { freeze = false, filter = false } = {}) {
  const last = colName(widths.length - 1);
  const view = freeze
    ? `<sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C2" sqref="C2"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  const cols = `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`;
  const body = rows.map((row, ri) => {
    const cells = row.map((v, ci) => cellXml(`${colName(ci)}${ri + 1}`, v, ri === 0 ? 1 : 0)).join("");
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join("");
  const af = filter && rows.length > 1 ? `<autoFilter ref="A1:${last}${rows.length}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${view}<sheetFormatPr defaultRowHeight="16.5"/>${cols}<sheetData>${body}</sheetData>${af}</worksheet>`;
}
async function buildXlsx(records) {
  const header = XLSX_COLS.map(([name]) => name);
  const rows = [header, ...records.map((r) => XLSX_COLS.map(([, , f]) => {
    const v = f(r);
    return v === null || v === undefined ? "" : v;
  }))];
  const widths = XLSX_COLS.map(([, w]) => w);
  const last = colName(widths.length - 1);
  const guide = xlsxGuideRows(records.length).map((r) => r);
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const ct = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const files = [
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${ct}.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${ct}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${ct}.styles+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ${ns}><bookViews><workbookView/></bookViews><sheets><sheet name="정시 입결" sheetId="1" r:id="rId1"/><sheet name="읽는 법" sheetId="2" r:id="rId2"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'정시 입결'!$A$1:$${last}$${rows.length}</definedName></definedNames></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    },
    {
      name: "xl/styles.xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/><family val="3"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/><family val="3"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE4F2F1"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="표준" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml(rows, widths, { freeze: true, filter: true }) },
    { name: "xl/worksheets/sheet2.xml", data: sheetXml(guide, [120]) },
  ];
  return zipBlob(files, `${ct}.sheet`);
}
function ymd() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}
async function downloadXlsx() {
  const btn = document.querySelector(".view-bar [data-action='download']");
  if (!lastView.length) return;
  if (btn) { btn.disabled = true; btn.dataset.busy = "1"; btn.textContent = "만드는 중…"; }
  try {
    const blob = await buildXlsx(lastView);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `정시입결_2024-2026_${ymd()}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch (e) {
    alert(`엑셀 파일을 만들지 못했습니다. (${e.message})`);
  } finally {
    if (btn) { delete btn.dataset.busy; btn.disabled = !lastView.length; btn.innerHTML = DL_LABEL; }
  }
}

/* ---------- 초기화 ---------- */
function showBootError(title, detail) {
  const app = document.querySelector("#app");
  if (app) app.innerHTML = `<div class="boot-panel error"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(detail)}</span></div>`;
}
// 줄여 쓴 대학 이름으로도 찾아지게: 숙명여자대학교 → 숙명여대, 한국외국어대학교 → 한국외대, 서울과학기술대학교 → 서울과기대
const UNI_SHORT = [["대학교", "대"], ["여자대", "여대"], ["외국어대", "외대"], ["과학기술대", "과기대"], ["공과대", "공대"], ["체육대", "체대"], ["예술대", "예대"], ["교육대", "교대"]];
const UNI_NICK = { "한국기술교육대학교": "한기대", "한국체육대학교": "한체대", "한국외국어대학교": "한외대" };
function shortUni(name) {
  if (UNI_NICK[name]) return `${UNI_NICK[name]}|${name.replace("대학교", "대").replace("외국어대", "외대").replace("체육대", "체대")}`;
  return UNI_SHORT.reduce((s, [a, b]) => s.replace(a, b), name);
}
// 검색용 문자열·결과 유무를 한 번만 계산
function prepareRecords() {
  for (const r of DATA.records) {
    const oldNames = YEARS.map((y) => yearData(r, y)?.dn || "").filter(Boolean);
    const gun = GUN_NAMES.includes(r.gun) ? `${r.gun}군` : "";
    r._u = normalize(`${r.university}|${r.uniBase}|${shortUni(r.university)}`);
    r._m = normalize([r.dept, r.jname, r.variant || "", ...oldNames].join("|"));
    r._s = normalize([r.university, r.uniBase, shortUni(r.university), r.region, gun, r.jname, r.dept, r.tr, r.fd, r.kd, r.variant || "", ...oldNames].join("|"));
    r._ok = hasMeaningfulResult(r);
  }
}
function computeFacets() {
  const base = DATA.records.filter((r) => r._ok && !isDefaultHiddenRecord(r));
  const shown = base.filter((r) => !r.nc);
  const tally = (key) => shown.reduce((m, r) => {
    const v = r[key];
    if (v) m[v] = (m[v] || 0) + 1;
    return m;
  }, {});
  FACETS = {
    region: tally("region"),
    gun: tally("gun"),
    tr: tally("tr"),
    fd: tally("fd"),
    kd: tally("kd"),
    ug: Object.fromEntries(UGROUPS.map((g) => [g.key, shown.filter((r) => (r.ug || "").includes(g.key)).length])),
    nc: base.length - shown.length,
  };
}
async function init() {
  try {
    const res = await fetch(DATA_URL, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    DATA = await res.json();
  } catch (e) {
    showBootError("입결 데이터를 불러오지 못했습니다.", `${DATA_URL} 확인 후 scripts/prepare_data.py로 생성하세요. (${e.message})`);
    return;
  }
  if (!DATA.records?.length) {
    showBootError("데이터가 비어 있습니다.", "scripts/prepare_data.py를 실행해 data/jeongsi-data.json을 생성하세요.");
    return;
  }
  prepareRecords();
  computeFacets();
  mount();
  // 화면 폭이 상세 서랍 기준(1540px)·모바일 기준(1040px)을 넘나들면 다시 그림
  mqDrawer.addEventListener?.("change", () => { if (!isDrawerMode()) state.drawerOpen = false; renderDynamic(); });
  mqMobile.addEventListener?.("change", (e) => {
    const fold = document.querySelector(".filter-fold");
    if (fold) fold.open = !e.matches;
  });
}
init();
