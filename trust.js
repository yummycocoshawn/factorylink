// 買家認證與管理者審核。使用 index.html 的 sb、user、esc、$、say、load
(()=>{
  $('#who').insertAdjacentHTML('afterbegin','<button type="button" id="verifybtn">認證</button> <button type="button" id="adminbtn" hidden>審核</button> ');
  document.body.insertAdjacentHTML('beforeend','<dialog id="trust" aria-label="認證"><div id="tbody"></div><p><button type="button" id="tclose">關閉</button></p></dialog>');
  const dlg=$('#trust'),box=$('#tbody');
  const STATE={pending:'審核中',approved:'已通過',rejected:'未通過'};
  let view='';
  const open=html=>{box.innerHTML=html;if(!dlg.open)dlg.showModal()};
  const fail=t=>{const m=$('#tmsg');if(m){m.textContent=t;m.hidden=false}};
  const msg='<p class="note" id="tmsg" role="status" hidden></p>';

  async function mine(){
    view='mine';
    const r=await sb.from('buyer_verifications').select('company,status,note').eq('owner',user.id);
    if(r.error){open('<p>讀取失敗，請稍後再試。</p>');return}
    const v=r.data[0];
    const form='<form id="bverify"><input name="company" required maxlength="100" placeholder="登記公司或商號名稱"><input name="tax_id" required pattern="[0-9]{8}" inputmode="numeric" placeholder="統一編號（8 碼，只有你和管理者看得到）"><button type="submit">送出申請</button></form>';
    open(`<h3>買家認證</h3>${msg}`+(!v?`<p>通過後，你發布的需求會顯示「買家已認證」，工廠比較敢報價。</p>${form}`
      :`<p>${esc(v.company)}：<b>${STATE[v.status]}</b>${v.note?'<br>管理者說明：'+esc(v.note):''}</p><button type="button" data-withdraw>${v.status==='pending'?'取消申請':v.status==='approved'?'移除認證':'重新申請'}</button>`)+
      '<p><small>工廠認證請到「找工廠」你的工廠介紹頁申請。認證只代表管理者核對過公司登記資料，不代表擔保交易。</small></p>');
  }

  async function review(){
    view='review';
    const r=await sb.rpc('admin_verifications');
    if(r.error){open('<p>讀取失敗：'+esc(r.error.message)+'</p>');return}
    const rank={pending:0,approved:1,rejected:2};
    const list=r.data.sort((p,q)=>rank[p.status]-rank[q.status]);
    const items=list.map(x=>`<li class="vrow"><b>${x.kind==='factory'?'工廠':'買家'}：${esc(x.label)}</b><br>公司：${esc(x.company)}<br>統編：${esc(x.tax_id)}<br>狀態：${STATE[x.status]}${x.note?'（'+esc(x.note)+'）':''}<br>
      ${x.status!=='approved'?`<button type="button" data-decide="yes" data-kind="${x.kind}" data-ref="${esc(x.ref)}">通過</button> `:''}${x.status!=='rejected'?`<button type="button" data-decide="no" data-kind="${x.kind}" data-ref="${esc(x.ref)}">${x.status==='approved'?'撤銷':'退回'}</button>`:''}</li>`).join('');
    open(`<h3>認證審核（待審 ${list.filter(x=>x.status==='pending').length} 件）</h3>${msg}<p><small>通過前請到<a href="https://findbiz.nat.gov.tw/" target="_blank" rel="noopener">經濟部商工登記公示資料</a>核對公司名稱與統編是否相符，並確認申請人確實代表這家公司。</small></p><input id="vnote" maxlength="200" placeholder="退回原因（可不填，申請人看得到）"><ul>${items||'<li>目前沒有申請</li>'}</ul>`);
  }

  async function update(){
    const uid=user?.id;
    $('#adminbtn').hidden=true;delete $('#adminbtn').dataset.count;
    if(!uid){dlg.close();return}
    const a=await sb.rpc('is_admin');
    if(user?.id!==uid||a.data!==true)return;
    $('#adminbtn').hidden=false;
    const r=await sb.rpc('admin_verifications');
    const n=(r.data||[]).filter(x=>x.status==='pending').length;
    if(n)$('#adminbtn').dataset.count=n;else delete $('#adminbtn').dataset.count;
  }

  $('#verifybtn').onclick=mine;
  $('#adminbtn').onclick=review;
  dlg.onclick=async e=>{
    const t=e.target;
    if(t.id==='tclose'){dlg.close();return}
    if(t.hasAttribute('data-withdraw')){
      const {error}=await sb.from('buyer_verifications').delete().eq('owner',user.id);
      if(error)fail('失敗：'+error.message);else{await mine();load()}
      return;
    }
    if(t.dataset.decide){
      const yes=t.dataset.decide==='yes';
      t.disabled=true;
      const {error}=await sb.rpc('admin_decide',{p_kind:t.dataset.kind,p_ref:t.dataset.ref,p_approve:yes,p_note:yes?'':$('#vnote').value.trim()});
      if(error){fail('失敗：'+error.message);t.disabled=false;return}
      await review();update();load();
    }
  };
  // 在表單上攔下送出事件，避免被頁面其他表單處理程式接走
  box.addEventListener('submit',async e=>{
    e.preventDefault();e.stopPropagation();
    const v=Object.fromEntries(new FormData(e.target));
    e.submitter.disabled=true;
    const {error}=await sb.from('buyer_verifications').insert(v);
    if(error){fail('送出失敗：'+error.message);e.submitter.disabled=false;return}
    await mine();update();
  });
  // 工廠認證被退回或改名後，刪掉舊申請才能重送
  document.addEventListener('click',async e=>{
    const id=+e.target.dataset?.reapply;if(!id||!user)return;
    const {error}=await sb.from('factory_verifications').delete().eq('factory_id',id);
    if(error)say('失敗：'+error.message);else load();
  });
  let last;
  sb?.auth.onAuthStateChange((event,s)=>setTimeout(()=>{const id=s?.user?.id||null;if(id!==last){last=id;dlg.close();update()}},100));
  setInterval(()=>{if(user&&!document.hidden&&!$('#adminbtn').hidden)update()},60000);
})();
