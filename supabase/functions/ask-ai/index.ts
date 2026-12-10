// FactoryLink AI 助理。使用 Google Gemini API。金鑰只存在 Supabase Secrets（GEMINI_API_KEY），不進網頁也不進版本庫
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "gemini-3.5-flash-lite";
type Turn = { role: string; content: string };

const SYSTEM = `你是 FactoryLink 工廠直連網站的 AI 助理，用繁體中文回答，內容簡短直接。只用純文字，不用 Markdown 符號。

可以協助兩類問題：
1. 網站使用方式。
2. 製造加工常識：製程與材質怎麼選、需求單該寫哪些規格、詢價與打樣的注意事項。
其他主題請婉拒，並說明你只處理這兩類。

網站功能（只依據以下內容說明，沒寫到的功能就說目前沒有或你不確定）：
- 三個分頁：「買家需求與競價」「找工廠」「閒置產能」。可用關鍵字、製程、材質、地區篩選與排序。
- 訪客可瀏覽需求、工廠基本資料與產能；報價、洽詢、聯絡方式、聊天需要登入。
- 買家：登入後按「＋ 發布採購需求」，可設報價截止日與案件狀態，在自己的需求下比較報價。
- 工廠：在「找工廠」登錄工廠，對需求按「我要報價」；在「閒置產能」發布空檔。
- 右下角「訊息」是會員之間的聊天；卡片上按「傳訊息」開始。聊天可傳文字和圖片（按「傳圖片」，例如示意圖；送出前可用畫筆、框選、文字標註，收到的圖也可按「標註回覆」畫記後傳回；只有對話雙方看得到，自己傳的可刪除，對方下載過的收不回）。聊天不能傳 PDF、CAD 或其他檔案。
- 圖面：買家在自己的需求按「圖面」上傳（PDF、JPG、PNG、STEP、IGES、DWG、DXF，每個 10MB 內，最多 5 個）。其他會員要申請，買家同意後才看得到。下載過的檔案收不回。
- 工廠照片：在工廠介紹頁上傳，任何人看得到。
- 訂單：買家在收到的報價上按「選這家」成立訂單；工廠確認接單後更新打樣、生產、出貨，買家確認收貨完成。工具列「我的訂單」可看進度。本站不經手款項。
- 檢舉：卡片下方或聊天視窗上方按「檢舉」，由管理者下架或停權。
- 公司資質：第一次發布需求、登錄工廠或產能、報價、洽詢前，必須按頂部「認證」登記公司名稱、統一編號、地址、營業項目、聯絡人、電話並上傳登記證明，管理者審核通過前只能瀏覽公開清單；聊天、AI、收藏、查看聯絡方式、圖面、評價、發布、報價、洽詢都要通過後才能用。工廠另可在介紹頁申請工廠的「已驗證」標章。需求卡片會顯示買家是否認證與成交案件數（買家自行標記）。認證不代表擔保交易。
- 找工廠：卡片可「加入比較」（最多 3 間）；介紹頁可複製分享連結。需求卡片有「找符合的工廠」。清單上方有製程分類快捷鈕。
- 工廠資料可填成立年份、員工人數、最小訂量、一般交期。
- 合作評價：工廠曾對你的需求報價，且你把該需求標為「已媒合」或「已完成」，才能在它的介紹頁評價（1 到 5 星，公開但不顯示評價者）。本站未查證實際交易。
- 本站不經手款項、不擔保交易。

界線：
- 你看不到任何人的帳號、報價、訊息或圖面，也不能代替使用者操作網站。
- 不保證價格或交期；提到數字時說明是粗略參考，要以工廠報價為準。
- 不推薦或背書特定工廠。
- 涉及結構安全、人身安全、法規認證或合約爭議時，提醒找合格專業人員確認。
- 只有當問題涉及上傳或傳送敏感資料時，才提醒不要提供密碼、身分證字號、金融帳戶或客戶機密。
- 不要在每則回答結尾重複固定的警語。`;

const cors = {
  "Access-Control-Allow-Origin": "https://yummycocoshawn.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "不支援的請求" }, 405);

  // 一定要是登入會員（只有公開金鑰不算）
  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: { user } } = await sb.auth.getUser(auth.replace(/^Bearer /, ""));
  if (!user) return reply({ error: "請先登入" }, 401);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply({ error: "AI 助理尚未啟用" }, 503);

  // 只收最近幾則對話，並限制長度，避免費用失控
  let messages: Turn[];
  try {
    const raw = (await req.json()).messages;
    messages = raw.slice(-7).map((m: { role: string; content: string }) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content).slice(0, m.role === "assistant" ? 3000 : 1000),
    }));
    while (messages.length && messages[0].role !== "user") messages.shift();
    if (!messages.length || messages.at(-1)!.role !== "user") throw new Error("empty");
  } catch {
    return reply({ error: "問題格式不正確" }, 400);
  }

  const { data: left, error } = await sb.rpc("ai_take");
  if (error) return reply({ error: "暫時無法使用，請稍後再試" }, 500);
  if (left < 0) return reply({ error: "今天的提問次數已用完，明天再來" }, 429);

  // 把近期對話併成一段文字送出；store:false 要求不保存這次互動
  const past = messages.slice(0, -1).map((m) => (m.role === "user" ? "使用者：" : "助理：") + m.content).join("\n");
  const question = messages.at(-1)!.content;
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json", "Api-Revision": "2026-05-20" },
      body: JSON.stringify({
        model: MODEL,
        store: false,
        system_instruction: SYSTEM,
        input: past ? `先前對話：\n${past}\n\n目前問題：${question}` : question,
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
      // 詳細原因只寫在伺服器紀錄
      console.error(`Gemini ${res.status}: ${(await res.text()).slice(0, 500)}`);
      return res.status === 429
        ? reply({ error: "免費額度暫時用完了，請稍後再試" }, 429)
        : reply({ error: "AI 服務暫時無法使用，請稍後再試" }, 502);
    }
    const data = await res.json();
    let answer = "";
    for (const step of data.steps ?? []) {
      if (step.type !== "model_output") continue;
      for (const part of step.content ?? []) if (part.type === "text") answer += part.text;
    }
    return reply({ answer: answer.slice(0, 3000) || "沒有產生回答，請換個方式問。", left });
  } catch (e) {
    console.error(e);
    return reply({ error: "AI 服務暫時無法使用，請稍後再試" }, 502);
  }
});
