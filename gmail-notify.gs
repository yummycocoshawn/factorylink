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
