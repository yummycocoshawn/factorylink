// FactoryLink AI 助理。API 金鑰只存在 Supabase Secrets（ANTHROPIC_API_KEY），不進網頁也不進版本庫
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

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
- 右下角「訊息」是會員之間的聊天；卡片上按「傳訊息」開始。
- 圖面：買家在自己的需求按「圖面」上傳（PDF、JPG、PNG，每個 5MB 內，最多 5 個）。其他會員要申請，買家同意後才看得到。下載過的檔案收不回。
- 工廠照片：在工廠介紹頁上傳，任何人看得到。
- 身分驗證：工廠主在介紹頁填公司名稱與統一編號申請，由管理者人工審核。
- 本站不經手款項、不擔保交易。

界線：
- 你看不到任何人的帳號、報價、訊息或圖面，也不能代替使用者操作網站。
- 不保證價格或交期；提到數字時說明是粗略參考，要以工廠報價為準。
- 不推薦或背書特定工廠。
- 涉及結構安全、人身安全、法規認證或合約爭議時，提醒找合格專業人員確認。
- 提醒使用者不要提供密碼、身分證字號、金融帳戶或客戶機密。`;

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

  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) return reply({ error: "AI 助理尚未啟用" }, 503);

  // 只收最近幾則對話，並限制長度，避免費用失控
  let messages: Anthropic.MessageParam[];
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

  try {
    const res = await new Anthropic({ apiKey }).messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 2000,
      output_config: { effort: "low" },
      system: SYSTEM,
      messages,
    });
    if (res.stop_reason === "refusal") return reply({ answer: "這個問題我無法回答。", left });
    let answer = "";
    for (const block of res.content) if (block.type === "text") answer += block.text;
    if (res.stop_reason === "max_tokens") answer += "（回答過長已截斷，請把問題縮小）";
    return reply({ answer: answer || "沒有產生回答，請換個方式問。", left });
  } catch (e) {
    // 詳細原因只寫在伺服器紀錄
    console.error(e instanceof Anthropic.APIError ? `API ${e.status}: ${e.message}` : e);
    return reply({ error: "AI 服務暫時無法使用，請稍後再試" }, 502);
  }
});
