// 訂單進度、檢舉、管理者處理檢舉／停權／備份。使用 index.html 的 sb、user、esc、$、say、load
(()=>{
  $('#myposts').insertAdjacentHTML('afterend','<button type="button" id="ordersbtn" hidden>我的訂單</button>');
  document.body.insertAdjacentHTML('beforeend','<dialog id="extra" aria-label="詳細內容"><div id="xbody"></div><p><button type="button" id="xclose">關閉</button></p></dialog>');
  const dlg=$('#extra'),box=$('#xbody');
  const open=html=>{box.innerHTML=html;if(!dlg.open)dlg.showModal()};
  const msg='<p class="note" id="xmsg" role="status" hidden></p>';
  const fail=t=>{const m=$('#xmsg');if(m){m.textContent=t;m.hidden=false}else say(t)};
  const time=t=>new Date(t).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  $('#xclose').onclick=()=>dlg.close();

  // ===== 訂單 =====
  const STAGE={pending:'等工廠確認',confirmed:'工廠已確認',sample:'打樣中',production:'生產中',shipped:'已出貨',completed:'已完成',cancelled:'已取消'};
  const FLOW=['pending','confirmed','sample','production','shipped','completed'];
  // 各階段下一步可按的按鈕：[目標階段, 文字, 誰可以按]
  const NEXT={
    pending:[['confirmed','確認接單','supplier']],
    confirmed:[['sample','開始打樣','supplier'],['production','直接開始生產','supplier']],
    sample:[['production','開始生產','supplier']],
    production:[['shipped','已出貨','supplier']],
    shipped:[['completed','確認收貨，完成訂單','buyer']]
  };
  async function orders(){
    const r=await sb.rpc('my_orders');
    if(r.error){open('<p>讀取失敗：'+esc(r.error.message)+'</p>');return}
    const items=r.data.map(o=>{
      const role=o.i_am_buyer?'buyer':'supplier';
      const at=FLOW.indexOf(o.stage);
      const bar=o.stage==='cancelled'?'':`<ol class="steps">${FLOW.map((s,i)=>`<li class="${i<=at?'done':''}">${STAGE[s]}</li>`).join('')}</ol>`;
      const acts=(NEXT[o.stage]||[]).filter(a=>a[2]===role).map(a=>`<button type="button" data-order="${Number(o.id)}" data-stage="${a[0]}">${a[1]}</button>`).join(' ');
      const cancel=['pending','confirmed','sample','production'].includes(o.stage)?` <button type="button" data-order="${Number(o.id)}" data-stage="cancelled">取消訂單</button>`:'';
      const log=(o.events||[]).map(e=>`<li>${time(e.at)}　${STAGE[e.stage]}（${e.mine?'我':'對方'}）${e.note?'：'+esc(e.note):''}</li>`).join('');
      return `<li class="vrow"><b>${esc(o.title)}</b><br>${o.i_am_buyer?'工廠：'+esc(o.supplier_name):'我是接單方'}・NT$ ${Number(o.price).toLocaleString()}・${Number(o.days)} 天<br>目前：<b>${STAGE[o.stage]}</b>${bar}${acts||cancel?`<input data-ordernote="${Number(o.id)}" maxlength="300" placeholder="這次更新的說明（可不填），例如物流單號"><div>${acts}${cancel}</div>`:''}<details><summary>進度紀錄</summary><ul>${log}</ul></details></li>`;
    }).join('');
    open(`<h3>我的訂單</h3>${msg}<ul>${items||'<li>目前沒有訂單。買家在收到的報價上按「選這家」就會成立訂單。</li>'}</ul><p><small>本站只記錄進度，不經手款項。付款方式與條件請雙方自行約定。</small></p>`);
  }
  $('#ordersbtn').onclick=orders;

  // ===== 檢舉 =====
  function report(kind,id){
    open(`<h3>檢舉${kind==='chat'?'這個對話':'這則內容'}</h3>${msg}<form id="report" data-kind="${kind}" data-id="${Number(id)}"><textarea name="reason" required maxlength="500" placeholder="哪裡有問題？例如：詐騙、假資料、騷擾、侵權"></textarea><button type="submit">送出檢舉</button></form><p><small>只有管理者看得到。檢舉對話時，管理者可以看到對方最近 10 則訊息。</small></p>`);
  }
  box.addEventListener('submit',async e=>{
    e.preventDefault();e.stopPropagation();
    const f=e.target;e.submitter.disabled=true;
    const {error}=await sb.from('reports').insert({kind:f.dataset.kind,item_id:+f.dataset.id,reason:f.reason.value.trim()});
    if(error&&error.code!=='23505'){fail('送出失敗：'+error.message);e.submitter.disabled=false;return}
    open(`<p>${error?'你已經檢舉過這則內容，管理者會處理。':'已送出，謝謝你的回報。'}</p>`);
  });

  // ===== 管理者 =====
  const KIND={demand:'採購需求',factory:'工廠',capacity:'閒置產能',chat:'對話'};
  async function reports(){
    const [r,b]=await Promise.all([sb.rpc('admin_reports'),sb.rpc('admin_banned')]);
    if(r.error||b.error){open('<p>讀取失敗：'+esc((r.error||b.error).message)+'</p>');return}
    const items=r.data.map(x=>`<li class="vrow"><b>${KIND[x.kind]}：${esc(x.title)}</b><br>原因：${esc(x.reason)}<br><small>檢舉人：${esc(x.reporter)}　被檢舉：${esc(x.target_email||'（無）')}</small>${x.detail?`<pre>${esc(x.detail)}</pre>`:''}<div>${x.kind!=='chat'&&x.target?`<button type="button" data-act="remove" data-report-id="${Number(x.id)}" data-kind="${x.kind}" data-item="${Number(x.item_id)}" data-user="${esc(x.target)}">下架內容</button> `:''}${x.target&&!x.target_banned?`<button type="button" data-ban="${esc(x.target)}">停權帳號</button> `:x.target_banned?'<small>已停權</small> ':''}<button type="button" data-act="dismiss" data-report-id="${Number(x.id)}">結案</button></div></li>`).join('');
    const banned=b.data.map(x=>`<li>${esc(x.email)}${x.reason?'（'+esc(x.reason)+'）':''} <button type="button" data-unban="${esc(x.user_id)}">解除停權</button></li>`).join('');
    open(`<h3>檢舉處理（${r.data.length} 件）</h3>${msg}<ul>${items||'<li>目前沒有待處理的檢舉</li>'}</ul><h4>停權名單</h4><ul>${banned||'<li>沒有</li>'}</ul>`);
  }
  async function backup(){
    const r=await sb.rpc('admin_export');
    if(r.error){say('備份失敗：'+r.error.message);return}
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(r.data,null,1)],{type:'application/json'}));
    a.download=`factorylink-backup-${new Date().toISOString().slice(0,10)}.json`;
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  // 刪除內容前先清掉它的檔案
  async function removeFiles(kind,item,owner){
    const name={factory:'factory-photos',demand:'drawings'}[kind];if(!name)return null;
    const dir=`${owner}/${item}`,s=sb.storage.from(name),old=await s.list(dir);
    if(old.error)return old.error;
    return old.data.length?(await s.remove(old.data.map(f=>dir+'/'+f.name))).error:null;
  }

  document.addEventListener('click',async e=>{
    const t=e.target.closest('button');if(!t||!user)return;
    const d=t.dataset;
    if(d.report){const [k,id]=d.report.split(':');report(k,id);return}
    if(t.id==='chatreport'){const id=window.chatCurrent?.();if(id)report('chat',id);return}
    if(d.pick){
      if(!confirm('選這家工廠並成立訂單？其他工廠將不能再報價。'))return;
      t.disabled=true;
      const {error}=await sb.rpc('create_order',{p_bid:+d.pick});
      if(error){say('失敗：'+error.message);t.disabled=false;return}
      await load();orders();return;
    }
    if(d.order){
      if(d.stage==='cancelled'&&!confirm('確定要取消這筆訂單？'))return;
      t.disabled=true;
      const note=box.querySelector(`[data-ordernote="${+d.order}"]`)?.value.trim()||'';
      const {error}=await sb.rpc('update_order',{p_id:+d.order,p_stage:d.stage,p_note:note});
      if(error){fail('失敗：'+error.message);t.disabled=false;return}
      await orders();load();return;
    }
    if(t.id==='areports'){$('#trust').close();reports();return}
    if(t.id==='abackup'){backup();return}
    if(d.act){
      if(d.act==='remove'){
        if(!confirm('確定要下架？內容會永久刪除。'))return;
        const bad=await removeFiles(d.kind,+d.item,d.user);
        if(bad){fail('刪除檔案失敗：'+bad.message);return}
      }
      const {error}=await sb.rpc('admin_report_action',{p_id:+d.reportId,p_action:d.act});
      if(error)fail('失敗：'+error.message);else{await reports();load()}
      return;
    }
    if(d.ban||d.unban){
      if(d.ban&&!confirm('確定要停權？這個帳號會無法使用任何功能。'))return;
      const {error}=await sb.rpc('admin_ban',{p_user:d.ban||d.unban,p_ban:!!d.ban});
      if(error)fail('失敗：'+error.message);else reports();
    }
  });
  sb?.auth.onAuthStateChange((event,s)=>setTimeout(()=>{$('#ordersbtn').hidden=!s?.user;if(!s?.user)dlg.close()},0));
})();
