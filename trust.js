// 買家認證與管理者審核。使用 index.html 的 sb、user、esc、$、say、load
(()=>{
  $('#who').insertAdjacentHTML('afterbegin','<button type="button" id="verifybtn">認證</button> <button type="button" id="adminbtn" hidden>審核</button> ');
  document.body.insertAdjacentHTML('beforeend','<dialog id="trust" aria-label="認證"><div id="tbody"></div><p><button type="button" id="tclose">關閉</button></p></dialog>');
  $('nav').insertAdjacentHTML('beforebegin','<p class="note" id="need" hidden><span></span> <button type="button" id="needbtn">前往認證</button></p>');
  const dlg=$('#trust'),box=$('#tbody');
  const STATE={pending:'審核中',approved:'已通過',rejected:'未通過'};
  let view='';
  const open=html=>{box.innerHTML=html;if(!dlg.open)dlg.showModal()};
  const fail=t=>{const m=$('#tmsg');if(m){m.textContent=t;m.hidden=false}};
  const msg='<p class="note" id="tmsg" role="status" hidden></p>';

  const docs=()=>sb.storage.from('qualifications');
  // status：null 尚未讀到、'none' 未申請、pending、approved、rejected；管理者視為 approved
  let status=null;
  function banner(){
    const ok=!!user&&status==='approved';
    $('#verifybtn').textContent=ok?'已認證':'認證';
    $('#verifybtn').classList.toggle('ok',ok);
    const show=!!user&&!!status&&status!=='approved';
    $('#needbtn').hidden=status==='banned';
    $('#need').hidden=!show;
    $('#need span').textContent=status==='banned'?'這個帳號已被停權，只能瀏覽。有疑問請聯絡 wudinghao013@gmail.com。':status==='pending'?'公司認證審核中，通過後才能使用聊天、AI、發布與報價等功能。':status==='rejected'?'公司認證未通過，請重新填寫。':'完成公司認證後，才能使用聊天、AI、發布與報價等功能。';
  }
  $('#needbtn').onclick=()=>mine();
  async function mine(){
    view='mine';
    const r=await sb.from('buyer_verifications').select('*').eq('owner',user.id);
    if(r.error){open('<p>讀取失敗，請稍後再試。</p>');return}
    const v=r.data[0];
    if($('#adminbtn').hidden&&status!=='banned'){status=v?v.status:'none';banner()}
    const field=(name,label,max,extra='')=>`<label>${label}<input name="${name}" required maxlength="${max}" ${extra}></label>`;
    const form=`<form id="bverify">
      ${field('company','公司或商號名稱（與登記相同）',100)}
      ${field('tax_id','統一編號（8 碼）',8,'pattern="[0-9]{8}" inputmode="numeric"')}
      ${field('address','公司地址',200)}
      ${field('business','主要營業項目（例如：CNC 加工、機械零件採購）',500)}
      ${field('contact_name','聯絡人姓名與職稱',50)}
      ${field('phone','聯絡電話',30,'type="tel"')}
      <label>公司登記證明（商工登記公示資料截圖或核准函；PDF、JPG、PNG，5MB 內）<input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png"></label>
      <label class="agree"><input type="checkbox" required> 我確認資料屬實，且有權代表這家公司</label>
      <button type="submit">送出審核</button></form>`;
    open(`<h3>公司資質登記</h3>${msg}`+(!v?`<p>第一次發布或交易前，要先登記公司資料並通過審核。審核期間仍可瀏覽。</p>${form}`
      :`<p>${esc(v.company)}：<b>${STATE[v.status]}</b>${v.note?'<br>管理者說明：'+esc(v.note):''}</p>`+
       (v.status==='pending'?'<p>管理者通過後就能發布需求、登錄工廠、報價和洽詢。</p>':v.status==='approved'?'<p>你可以發布和交易了。</p>':'')+
       `<button type="button" data-withdraw>${v.status==='pending'?'取消申請':v.status==='approved'?'移除公司資料':'重新填寫'}</button>`)+
      '<p><small>公司資料與證明文件只有你和管理者看得到；其他人只看得到「已認證」。認證不代表擔保交易。</small></p>');
  }

  async function review(){
    view='review';
    const r=await sb.rpc('admin_verifications');
    if(r.error){open('<p>讀取失敗：'+esc(r.error.message)+'</p>');return}
    const full=await sb.from('buyer_verifications').select('*');
    const more=Object.fromEntries((full.data||[]).map(v=>[v.owner,v]));
    const rank={pending:0,approved:1,rejected:2};
    const list=r.data.sort((p,q)=>rank[p.status]-rank[q.status]);
    const items=list.map(x=>`<li class="vrow"><b>${x.kind==='factory'?'工廠':'公司'}：${esc(x.label)}</b><br>公司：${esc(x.company)}<br>統編：${esc(x.tax_id)}<br>${x.kind==='buyer'&&more[x.ref]?.doc?`地址：${esc(more[x.ref].address)}<br>營業項目：${esc(more[x.ref].business)}<br>聯絡人：${esc(more[x.ref].contact_name)}（${esc(more[x.ref].phone)}）<br><button type="button" data-doc="${esc(more[x.ref].doc)}">下載證明文件</button><br>`:''}狀態：${STATE[x.status]}${x.note?'（'+esc(x.note)+'）':''}<br>
      ${x.status!=='approved'?`<button type="button" data-decide="yes" data-kind="${x.kind}" data-ref="${esc(x.ref)}">通過</button> `:''}${x.status!=='rejected'?`<button type="button" data-decide="no" data-kind="${x.kind}" data-ref="${esc(x.ref)}">${x.status==='approved'?'撤銷':'退回'}</button>`:''}</li>`).join('');
    open(`<h3>認證審核（待審 ${list.filter(x=>x.status==='pending').length} 件）</h3><p><button type="button" id="areports">檢舉與停權</button> <button type="button" id="abackup">下載資料備份</button></p>${msg}<p><small>通過前請到<a href="https://findbiz.nat.gov.tw/" target="_blank" rel="noopener">經濟部商工登記公示資料</a>核對公司名稱與統編是否相符，並確認申請人確實代表這家公司。</small></p><input id="vnote" maxlength="200" placeholder="退回原因（可不填，申請人看得到）"><ul>${items||'<li>目前沒有申請</li>'}</ul>`);
  }

  async function update(){
    const uid=user?.id;
    $('#adminbtn').hidden=true;delete $('#adminbtn').dataset.count;
    if(!uid){status=null;banner();dlg.close();return}
    const a=await sb.rpc('is_admin');
    if(user?.id!==uid)return;
    if(a.data!==true){
      const v=await sb.from('buyer_verifications').select('status').eq('owner',uid);
      const out=await sb.rpc('am_banned');
      if(user?.id===uid&&out.data===true){status='banned';banner();return}
      if(user?.id===uid&&!v.error){
        const was=status;status=v.data[0]?.status||'none';banner();
        // 剛通過審核：重新讀取，才看得到聯絡方式與報價
        if(was&&was!=='approved'&&status==='approved')load();
      }
      return;
    }
    status='approved';banner();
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
      if(!confirm('確定要刪除這份公司資料？刪除後要重新審核通過才能發布。'))return;
      const old=await docs().list(user.id);
      if(old.data?.length)await docs().remove(old.data.map(f=>user.id+'/'+f.name));
      const {error}=await sb.from('buyer_verifications').delete().eq('owner',user.id);
      if(error)fail('失敗：'+error.message);else{status='none';banner();await mine();load()}
      return;
    }
    if(t.dataset.doc){
      const r=await docs().createSignedUrl(t.dataset.doc,60,{download:true});
      if(r.error)fail('下載失敗：'+r.error.message);else location.assign(r.data.signedUrl);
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
    const {file,...v}=Object.fromEntries(new FormData(e.target));
    const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'}[file.type];
    if(!ext||file.size>5242880){fail('證明文件只接受 5MB 以內的 PDF、JPG、PNG。');return}
    const btn=e.submitter;btn.disabled=true;
    const path=`${user.id}/${Date.now()}.${ext}`;
    const up=await docs().upload(path,file,{contentType:file.type});
    if(up.error){fail('上傳失敗：'+up.error.message);btn.disabled=false;return}
    const {error}=await sb.from('buyer_verifications').insert({...v,doc:path});
    if(error){await docs().remove([path]);fail('送出失敗：'+error.message);btn.disabled=false;return}
    await mine();update();
  });
  // 工廠認證被退回或改名後，刪掉舊申請才能重送
  document.addEventListener('click',async e=>{
    const id=+e.target.dataset?.reapply;if(!id||!user)return;
    const {error}=await sb.from('factory_verifications').delete().eq('factory_id',id);
    if(error)say('失敗：'+error.message);else load();
  });
  // 尚未通過審核時，攔下所有互動功能，改開公司資質登記
  const LOCKED='#open,details.act>summary,#chatbtn,#aibtn,[data-chat],[data-fav],[data-edit],[data-drawings],[data-status],[data-pick],#ordersbtn,#favonly,details:has(>form[data-verify])>summary,details:has(>form[data-review])>summary';
  document.addEventListener('click',e=>{
    if(!user||status==='approved'||!e.target.closest(LOCKED))return;
    e.preventDefault();e.stopPropagation();
    if(status==='banned'){say($('#need span').textContent);update();return}
    mine();
  },true);
  let last;
  sb?.auth.onAuthStateChange((event,s)=>setTimeout(()=>{const id=s?.user?.id||null;if(id!==last){last=id;dlg.close();update()}},100));
  setInterval(()=>{if(user&&!document.hidden&&(status!=='approved'||!$('#adminbtn').hidden))update()},30000);
})();
