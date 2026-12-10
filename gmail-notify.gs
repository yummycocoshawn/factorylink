// FactoryLink 新訂單 Gmail 通知（貼到 https://script.google.com 使用）
// 只讀取公開的需求資料；信寄給執行這支程式的 Google 帳號自己。
const SUPABASE_URL = 'https://spqtxnkaykjnbsfnonac.supabase.co';
const SUPABASE_KEY = 'sb_publishable_bfek_CRxb1EWMHDxufxwLA_tw0msvxF'; // 公開金鑰
const SITE = 'https://yummycocoshawn.github.io/factorylink/';

function fetchDemands(query) {
  const res = UrlFetchApp.fetch(
    SUPABASE_URL + '/rest/v1/demands?select=id,title,place,detail,quantity,budget,deadline&' + query,
    { headers: { apikey: SUPABASE_KEY } });
  return JSON.parse(res.getContentText());
}

function sendMail(list, subject) {
  const body = list.map(function (d) {
    return [
      '■ ' + d.title,
      '地區：' + d.place,
      d.quantity ? '數量：' + d.quantity + ' 件' : '',
      d.budget ? '預算：NT$ ' + d.budget : '',
      d.deadline ? '報價截止：' + d.deadline : '',
      d.detail
    ].filter(String).join('\n');
  }).join('\n\n') + '\n\n到網站查看與報價：' + SITE;
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), subject, body);
}

// 第一次手動執行：記下目前最新的需求，寄一封測試信，並設定每 5 分鐘檢查一次
function setup() {
  const latest = fetchDemands('order=id.desc&limit=1');
  PropertiesService.getScriptProperties().setProperty('lastId', String(latest.length ? latest[0].id : 0));
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkNewDemands') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('checkNewDemands').timeBased().everyMinutes(5).create();
  sendMail(latest, '【FactoryLink】通知設定完成（測試信）');
}

function checkNewDemands() {
  const props = PropertiesService.getScriptProperties();
  const last = Number(props.getProperty('lastId') || 0);
  const list = fetchDemands('id=gt.' + last + '&status=in.(open,talking)&order=id.asc&limit=20');
  if (!list.length) return;
  sendMail(list, '【FactoryLink】有 ' + list.length + ' 筆新訂單');
  // 寄成功才往前記，寄信失敗的話下次會再試
  props.setProperty('lastId', String(list[list.length - 1].id));
}

// 不想再收信時執行
function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
}

// ===== 寄通知信給網站使用者 =====
// 第一次手動執行 setupMail：產生金鑰（只存在這支程式裡），並在執行紀錄印出一行 SQL。
// 把那行 SQL 貼到 Supabase 的 SQL Editor 執行一次，之後每 5 分鐘自動寄出待寄的通知。
function setupMail() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('mailKey');
  if (!key) {
    key = Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('mailKey', key);
  }
  const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sendQueue') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sendQueue').timeBased().everyMinutes(5).create();
  Logger.log("insert into public.mail_key (hash) values ('" + hash + "') on conflict do nothing;");
}

function sendQueue() {
  // 免費 Gmail 每天約可寄 100 封，額度用完就留到之後
  if (MailApp.getRemainingDailyQuota() < 20) return;
  const res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/rpc/mail_take', {
    method: 'post', contentType: 'application/json', headers: { apikey: SUPABASE_KEY },
    payload: JSON.stringify({ p_key: PropertiesService.getScriptProperties().getProperty('mailKey') })
  });
  JSON.parse(res.getContentText()).forEach(function (m) {
    MailApp.sendEmail(m.email, '【FactoryLink】' + m.subject,
      m.body + '\n\n到網站查看：' + SITE + '\n\n這是系統通知信，請不要直接回覆。', { name: 'FactoryLink' });
  });
}
