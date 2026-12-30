// TaskPilot v5.1 — iOS Scriptable 桌面 Widget（讀取 widget-summary.json）
// 搭配 Sync Center 雙檔架構：主檔 taskpilot-data.json 保持 AES-256-GCM 加密，
// 小工具讀取極簡摘要檔 widget-summary.json（含待催任務與議程池標題，不含敏感內文）。

const KEY_TOKEN = "taskpilot_gh_token";
const KEY_REPO  = "taskpilot_gh_repo";
const KEY_SUMMARY_PATH = "taskpilot_widget_summary_path";

const STAGE_LABELS = {
  to_raise: "待提出",
  phased: "階段追蹤",
  discussing: "討論中",
  pending_close: "待結案"
};

async function promptSecret(key, title, message, fallback = "") {
  const a = new Alert();
  a.title = title;
  a.message = message;
  a.addTextField("請輸入內容", fallback);
  a.addAction("儲存至 Keychain");
  a.addCancelAction("取消");
  const idx = await a.presentAlert();
  if (idx === -1) return Keychain.contains(key) ? Keychain.get(key) : "";
  const val = (a.textFieldValue(0) || "").trim();
  if (val) Keychain.set(key, val);
  return val;
}

async function ensureSecret(key, title, message, fallback = "") {
  if (Keychain.contains(key) && Keychain.get(key)) return Keychain.get(key);
  return await promptSecret(key, title, message, fallback);
}

// 僅於手動開啟 Scriptable App 執行時顯示管理選單（桌面自動刷新不跳視窗）
if (!config.runsInWidget && Keychain.contains(KEY_TOKEN) && Keychain.get(KEY_TOKEN)) {
  const menu = new Alert();
  menu.title = "TaskPilot v5.1 小工具";
  menu.message = "選擇要執行的操作（桌面背景刷新會自動略過此選單）";
  menu.addAction("預覽 Widget（中／大尺寸）");
  menu.addAction("重設 GitHub Token");
  menu.addAction("重設倉庫與摘要路徑");
  menu.addDestructiveAction("全部清除並重新設定");
  menu.addCancelAction("取消");
  const choice = await menu.presentSheet();
  if (choice === -1) {
    Script.complete();
    return;
  } else if (choice === 1) {
    Keychain.remove(KEY_TOKEN);
  } else if (choice === 2) {
    Keychain.remove(KEY_REPO);
    Keychain.remove(KEY_SUMMARY_PATH);
  } else if (choice === 3) {
    Keychain.remove(KEY_TOKEN);
    Keychain.remove(KEY_REPO);
    Keychain.remove(KEY_SUMMARY_PATH);
  }
}

const token = await ensureSecret(KEY_TOKEN, "GitHub Token", "輸入僅具 repo 讀取權限的 Fine-grained Token");
const repo  = await ensureSecret(KEY_REPO, "私有倉庫", "格式：owner/repo", "");
const summaryPath = await ensureSecret(KEY_SUMMARY_PATH, "摘要檔路徑", "預設為 widget-summary.json（無需 AES 解密）", "widget-summary.json");

const req = new Request(`https://api.github.com/repos/${repo}/contents/${summaryPath}?_ts=${Date.now()}`);
req.headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github.raw+json"
};

let data;
let httpCode = "";
try {
  data = await req.loadJSON();
  httpCode = (req.response && req.response.statusCode) ? String(req.response.statusCode) : "";
} catch (e) {
  httpCode = (req.response && req.response.statusCode) ? String(req.response.statusCode) : "";
  const errW = new ListWidget();
  errW.backgroundColor = new Color("#0f172a");
  errW.setPadding(12, 14, 12, 14);
  const t = errW.addText(`TaskPilot 連線失敗${httpCode ? ` (HTTP ${httpCode})` : ""}`);
  t.textColor = new Color("#fb7185");
  t.font = Font.boldSystemFont(13);
  errW.addSpacer(4);
  const m = errW.addText("請確認網路、Keychain Token，或先於網頁「同步中心」執行一次上傳以產生 widget-summary.json。");
  m.textColor = new Color("#cbd5e1");
  m.font = Font.systemFont(10);
  Script.setWidget(errW);
  if (!config.runsInWidget) await errW.presentMedium();
  Script.complete();
  return;
}

if (data && data.encrypted) {
  const encW = new ListWidget();
  encW.backgroundColor = new Color("#0f172a");
  encW.setPadding(12, 14, 12, 14);
  const t = encW.addText("偵測到加密主檔");
  t.textColor = new Color("#fbbf24");
  t.font = Font.boldSystemFont(13);
  encW.addSpacer(4);
  const m = encW.addText("請將路徑改讀 widget-summary.json（於網頁同步中心上傳一次即自動產生）。");
  m.textColor = new Color("#cbd5e1");
  m.font = Font.systemFont(10);
  Script.setWidget(encW);
  if (!config.runsInWidget) await encW.presentMedium();
  Script.complete();
  return;
}

const now = new Date();
const daysTo = (s) => {
  if (!s) return 0;
  const p = String(s).slice(0, 10).split("-").map(Number);
  if (p.length !== 3 || p.some(isNaN)) return 0;
  const target = new Date(p[0], p[1] - 1, p[2]);
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - base) / 86400000);
};

const stats = data.stats || { overdue: 0, waiting: 0, stale: 0 };
const cds = Array.isArray(data.countdowns) ? data.countdowns : [];
const firstCD = cds[0];
const items = Array.isArray(data.topItems) ? data.topItems : [];
const agendas = Array.isArray(data.agendaItems) ? data.agendaItems : [];
const agendaCount = typeof stats.agenda === "number" ? stats.agenda : agendas.length;

const family = config.widgetFamily || "large";
const isSmall = family === "small";
const isMedium = family === "medium";

const w = new ListWidget();
w.backgroundColor = new Color("#0f172a");
w.setPadding(12, 14, 12, 14);
const APP_URL = "https://kennethdias.github.io/taskjob/"; // 若自行 Fork 部署，請改為自己的網址
w.url = APP_URL;

// Header
const header = w.addStack();
header.centerAlignContent();
const title = header.addText("TaskPilot v5.1");
title.textColor = Color.white();
title.font = Font.boldSystemFont(isSmall ? 12 : 13);
header.addSpacer();
if (!isSmall && firstCD && firstCD.targetDate) {
  const d = daysTo(firstCD.targetDate);
  const cdText = d < 0 ? `逾期 ${Math.abs(d)} 天` : d === 0 ? "今日到期" : `倒數 ${d} 天`;
  const cdBadge = header.addText(cdText);
  cdBadge.textColor = d <= 7 ? new Color("#fb7185") : new Color("#fbbf24");
  cdBadge.font = Font.semiboldSystemFont(11);
}

w.addSpacer(isSmall ? 3 : 4);
const kpiText = isSmall
  ? `逾期 ${stats.overdue}・待催 ${stats.waiting}`
  : `逾期 ${stats.overdue} 項・待催 ${stats.waiting} 項・停滯 ${stats.stale} 項・議程 ${agendaCount} 項`;
const kpiLine = w.addText(kpiText);
kpiLine.textColor = stats.overdue > 0 ? new Color("#fb7185") : new Color("#34d399");
kpiLine.font = Font.boldSystemFont(isSmall ? 10 : 11);
w.addSpacer(isSmall ? 5 : 6);

// Tasks Section
const maxTasks = isSmall ? 2 : isMedium ? 2 : 4;
if (!isSmall && !isMedium) {
  const sec = w.addStack();
  sec.centerAlignContent();
  const sLbl = sec.addText("優先追蹤與待催任務");
  sLbl.textColor = new Color("#94a3b8");
  sLbl.font = Font.boldSystemFont(9);
  sec.addSpacer();
  const sCnt = sec.addText(`Top ${Math.min(maxTasks, items.length)}`);
  sCnt.textColor = new Color("#64748b");
  sCnt.font = Font.systemFont(9);
  w.addSpacer(3);
}

if (items.length === 0) {
  const ok = w.addText("目前沒有急迫或逾期項目");
  ok.textColor = new Color("#94a3b8");
  ok.font = Font.systemFont(isSmall ? 10 : 11);
} else {
  items.slice(0, maxTasks).forEach((item) => {
    const row = w.addStack();
    row.centerAlignContent();
    const dot = row.addText(item.tier === "urgent" ? "● " : "• ");
    dot.textColor = item.tier === "urgent" ? new Color("#fb7185") : new Color("#fbbf24");
    dot.font = Font.boldSystemFont(10);

    const lbl = row.addText(isSmall ? item.title : `[${item.team || "追蹤"}] ${item.title}`);
    lbl.textColor = new Color("#f1f5f9");
    lbl.font = Font.systemFont(isSmall ? 10 : 11);
    lbl.lineLimit = 1;

    if (!isSmall) {
      row.addSpacer(4);
      const dueD = item.dueDate ? daysTo(item.dueDate) : null;
      if (dueD !== null) {
        const dueTxt = row.addText(dueD < 0 ? `逾期${Math.abs(dueD)}天` : dueD === 0 ? "今日" : `剩${dueD}天`);
        dueTxt.textColor = dueD < 0 ? new Color("#fb7185") : new Color("#94a3b8");
        dueTxt.font = Font.semiboldSystemFont(10);
      }
    }
    w.addSpacer(isSmall ? 2 : 3);
  });
}

// Agenda Section (Medium & Large)
if (isSmall) {
  w.addSpacer();
  const agFoot = w.addText(`議程待討 ${agendaCount} 項`);
  agFoot.textColor = new Color("#a5b4fc");
  agFoot.font = Font.semiboldSystemFont(9);
} else {
  w.addSpacer(isMedium ? 4 : 8);
  const box = w.addStack();
  box.layoutVertically();
  box.backgroundColor = new Color("#1e293b", 0.85);
  box.cornerRadius = 10;
  box.borderColor = new Color("#4f46e5", 0.55);
  box.borderWidth = 1;
  box.setPadding(isMedium ? 6 : 9, 9, isMedium ? 6 : 9, 9);

  const agHead = box.addStack();
  agHead.centerAlignContent();
  const agTitle = agHead.addText(isMedium ? "會議待討論（議程池）" : "會議待討論事項（議程池）");
  agTitle.textColor = new Color("#a5b4fc");
  agTitle.font = Font.boldSystemFont(isMedium ? 10 : 11);
  agHead.addSpacer();
  const agCnt = agHead.addText(isMedium ? `${agendaCount} 項` : `${agendaCount} 項未結案`);
  agCnt.textColor = new Color("#94a3b8");
  agCnt.font = Font.systemFont(9);

  box.addSpacer(isMedium ? 3 : 5);
  const maxAgenda = isMedium ? 2 : 4;
  if (agendas.length === 0) {
    const empty = box.addText("目前無待討論議程");
    empty.textColor = new Color("#94a3b8");
    empty.font = Font.systemFont(isMedium ? 10 : 11);
  } else {
    agendas.slice(0, maxAgenda).forEach((ag, idx) => {
      const r = box.addStack();
      r.centerAlignContent();
      const d = r.addText("◆ ");
      d.textColor = new Color("#818cf8");
      d.font = Font.boldSystemFont(9);
      const t = r.addText(ag.title || "未命名議程");
      t.textColor = new Color("#f8fafc");
      t.font = Font.systemFont(isMedium ? 10 : 11);
      t.lineLimit = 1;
      r.addSpacer(4);

      const staleDays = typeof ag.staleDays === "number" ? ag.staleDays : 0;
      const badge = r.addStack();
      badge.cornerRadius = 5;
      badge.setPadding(1, 5, 1, 5);
      if (ag.isStale || staleDays >= 7) {
        badge.backgroundColor = new Color("#453315");
        const bt = badge.addText(`停滯${staleDays}天`);
        bt.textColor = new Color("#fbbf24");
        bt.font = Font.boldSystemFont(9);
      } else {
        badge.backgroundColor = new Color("#312e81");
        const bt = badge.addText(STAGE_LABELS[ag.stage] || "待提出");
        bt.textColor = new Color("#c7d2fe");
        bt.font = Font.semiboldSystemFont(9);
      }
      if (idx < Math.min(maxAgenda, agendas.length) - 1) box.addSpacer(isMedium ? 2 : 5);
    });
  }
}

w.addSpacer();
if (!isSmall) {
  const foot = w.addStack();
  foot.centerAlignContent();
  const up = foot.addText(`更新：${(data.updatedAt || "").slice(5, 16).replace("T", " ")}`);
  up.textColor = new Color("#64748b");
  up.font = Font.systemFont(9);
  foot.addSpacer();
  const go = foot.addText("點擊開啟 TaskPilot ↗");
  go.textColor = new Color("#64748b");
  go.font = Font.systemFont(9);
}

Script.setWidget(w);
if (!config.runsInWidget) await w.presentLarge();
Script.complete();
