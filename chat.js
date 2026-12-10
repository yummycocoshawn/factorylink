// 站內聊天視窗。使用 index.html 的 sb、user、esc、link、$
(()=>{
  document.body.insertAdjacentHTML('beforeend',`<button type="button" id="chatbtn" aria-controls="chat" hidden>訊息</button>
<aside id="chat" aria-label="訊息" hidden><header><button type="button" id="chatback" hidden aria-label="回對話清單">←</button><strong id="chattitle"></strong><button type="button" id="chatreport" hidden>檢舉</button><button type="button" id="chatdrop" hidden>移除對話</button><button type="button" id="chatclose" aria-label="關閉">✕</button></header>
<div id="chatbody"></div><p id="chaterr" role="status" hidden></p>
<form id="chatform" hidden><input name="name" maxlength="100" placeholder="你的公司或姓名（對方會看到）"><textarea name="body" maxlength="1000" rows="2" required placeholder="輸入訊息"></textarea><div class="chatactions"><label class="attach">傳圖片<input type="file" id="chatfile" accept="image/*"></label><button type="submit">傳送</button></div></form></aside>`);
  const box=$('#chat'),body=$('#chatbody'),form=$('#chatform'),btn=$('#chatbtn');
  // current：開啟中的對話 id；target：尚未建立的新對話
  let chats=[],last={},counts={},current=0,target=null,owner=null,shown='';
  window.chatCurrent=()=>current;
  const pics=()=>sb.storage.from('chat-images');
  // 簽名網址保留 50 分鐘，避免每次重畫都重新產生
  const urls=new Map();
  async function sign(list){
    const need=list.map(m=>m.image).filter(p=>p&&!(urls.get(p)?.until>Date.now()));
    if(!need.length)return;
    const r=await pics().createSignedUrls(need,3600);
    for(const x of r.data||[])if(x.signedUrl)urls.set(x.path,{url:x.signedUrl,until:Date.now()+3000000});
  }
  function bubble(m){
    const mine=m.sender===user.id;
    const retract=mine?`<button type="button" class="link" data-retract="${Number(m.id)}" data-img="${esc(m.image||'')}">收回</button>`:'';
    if(!m.image)return `<p>${link(m.body)}</p>`+(mine?`<span class="picact">${retract}</span>`:'');
    const u=urls.get(m.image)?.url;
    const pic=u?`<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="對話中的圖片"></a>`:'<p><small>圖片已刪除或無法讀取</small></p>';
    return pic+(m.body==='[圖片]'?'':`<p>${link(m.body)}</p>`)+`<span class="picact">${u?`<button type="button" class="link" data-mark="${esc(m.image)}">標註回覆</button>`:''}${u&&mine?`<button type="button" class="link" data-unsend="${esc(m.image)}">刪除圖片</button>`:''}${retract}</span>`;
  }
  const err=t=>{$('#chaterr').textContent=t;$('#chaterr').hidden=!t};
  const key=()=>'factorylink-chat-'+user.id;
  const seen=()=>JSON.parse(localStorage.getItem(key())||'{}');
  const other=c=>c.a===user.id?c.b_name:c.a_name;
  const unread=c=>counts[c.id]||0;
  function badge(){
    const n=chats.reduce((t,c)=>t+unread(c),0);
    if(n)btn.dataset.count=n>99?'99+':n;else delete btn.dataset.count;
    btn.classList.toggle('new',!!n);
    if(window.chatUnread!==n){window.chatUnread=n;window.showNotes?.()}
  }
  const time=t=>new Date(t).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});

  function reset(){
    chats=[];last={};current=0;target=null;shown='';owner=user?.id||null;urls.clear();
    box.hidden=true;body.innerHTML='';form.reset();err('');
    counts={};window.chatUnread=0;delete btn.dataset.count;btn.classList.remove('new');
    document.querySelector('#ink')?.close();
    btn.hidden=!user;
  }
  async function refresh(){
    if(!sb||(user?.id||null)!==owner)reset();
    if(!user)return;
    const uid=user.id;
    const [c,m,h]=await Promise.all([sb.from('chats').select('*'),sb.from('messages').select('id,chat_id,sender,body,created_at').order('id',{ascending:false}).limit(500),sb.from('chat_hidden').select('chat_id,hidden_at')]);
    if(user?.id!==uid||c.error||m.error)return;
    last={};for(const x of m.data)last[x.chat_id]??=x;
    const hid=Object.fromEntries((h.data||[]).map(x=>[x.chat_id,Date.parse(x.hidden_at)]));
    const visible=x=>last[x.id]&&!(hid[x.id]&&Date.parse(last[x.id].created_at)<=hid[x.id]);
    chats=c.data.filter(visible).sort((p,q)=>last[q.id].id-last[p.id].id);
    const read=seen();counts={};
    const shownIds=new Set(chats.map(x=>x.id));
    for(const x of m.data)if(shownIds.has(x.chat_id)&&x.sender!==uid&&x.id>(read[x.chat_id]||0))counts[x.chat_id]=(counts[x.chat_id]||0)+1;
    // 分頁在背景時不重畫，避免沒看到就被標成已讀
    if(!box.hidden&&!document.hidden)await render();
    badge();
  }
  async function render(){
    $('#chatback').hidden=!current&&!target;
    $('#chatdrop').hidden=$('#chatreport').hidden=!current;
    form.hidden=!current&&!target;
    form.elements.name.hidden=!target;form.elements.name.required=!!target;
    if(target){
      $('#chattitle').textContent=target.title;
      body.innerHTML='<p><small>送出第一則訊息後開始對話。請勿傳送密碼、身分證字號或金融帳戶。</small></p>';shown='';return;
    }
    if(!current){
      $('#chattitle').textContent='訊息';shown='';
      body.innerHTML=chats.map(c=>`<button type="button" class="row" data-open="${Number(c.id)}"><b>${esc(other(c))}</b>${unread(c)?`<span class="unread">${unread(c)} 則未讀</span>`:''}<small>${esc(c.subject)}</small><span>${esc(last[c.id].body.slice(0,40))}</span></button>`).join('')||'<p>還沒有對話。在需求、工廠或產能卡片上按「傳訊息」開始。</p>';
      return;
    }
    const id=current,r=await sb.from('messages').select('*').eq('chat_id',id).order('id',{ascending:false}).limit(200);
    if(id!==current)return;
    if(r.error){err('讀取失敗：'+r.error.message);return}
    const c=chats.find(x=>x.id===id),list=r.data.reverse();
    $('#chattitle').textContent=c?other(c):'對話';
    const top=list.at(-1)?.id||0,sig=id+':'+top;
    if(sig!==shown){
      await sign(list);
      if(id!==current)return;
      shown=sig;
      body.innerHTML=`<p><small>${c?'主題：'+esc(c.subject)+'。':''}名稱由使用者自行填寫，本站未查證。</small></p>`+list.map(m=>`<div class="msg${m.sender===user.id?' mine':''}">${bubble(m)}<small>${time(m.created_at)}</small></div>`).join('');
      body.scrollTop=body.scrollHeight;
      // 圖片載入後高度會變，再捲到底一次
      body.querySelectorAll('img').forEach(i=>i.onload=()=>{body.scrollTop=body.scrollHeight});
    }
    if(top){const s=seen();s[id]=top;localStorage.setItem(key(),JSON.stringify(s));delete counts[id];badge()}
  }
  const show=async()=>{box.hidden=false;err('');await render();await refresh()};

  btn.onclick=()=>{if(box.hidden){current=0;target=null;show()}else box.hidden=true};
  $('#chatclose').onclick=()=>{box.hidden=true};
  $('#chatdrop').onclick=async()=>{
    if(!current||!confirm('從你的清單移除這個對話？對方那邊仍會保留；對方之後傳新訊息時，對話會重新出現。'))return;
    const {error}=await sb.rpc('hide_chat',{p_chat:current});
    if(error){err('移除失敗：'+error.message);return}
    current=0;target=null;form.reset();shown='';await show();
  };
  $('#chatback').onclick=()=>{current=0;target=null;form.reset();show()};
  body.onclick=async e=>{
    const retract=e.target.dataset.retract;
    if(retract){
      if(!confirm('確定要收回這則訊息？對方已經看過的無法收回。'))return;
      const img=e.target.dataset.img;
      if(img){const r=await pics().remove([img]);if(r.error){err('收回失敗：'+r.error.message);return}urls.delete(img)}
      const {data,error}=await sb.from('messages').delete().eq('id',+retract).select('id');
      if(error||!data.length){err('收回失敗：'+(error?.message||'沒有權限'));return}
      err('');shown='';await refresh();await render();return;
    }
    const mark=e.target.dataset.mark;
    if(mark){
      const r=await pics().download(mark);
      if(r.error){err('讀取圖片失敗：'+r.error.message);return}
      err('');await openInk(r.data);return;
    }
    const gone=e.target.dataset.unsend;
    if(gone){
      if(!confirm('確定要刪除這張圖片？對方已下載的無法收回。'))return;
      const {error}=await pics().remove([gone]);
      if(error){err('刪除失敗：'+error.message);return}
      urls.delete(gone);shown='';await render();return;
    }
    const b=e.target.closest('[data-open]');if(b){current=+b.dataset.open;shown='';form.reset();show()}};
  document.addEventListener('click',async e=>{
    const v=e.target.dataset?.chat;if(!v||!user)return;
    const [kind,id,uid]=v.split(':');
    await refresh();
    const old=chats.find(c=>c.a===uid||c.b===uid);
    current=old?old.id:0;target=old?null:{kind,id:+id,title:e.target.dataset.title||'新對話'};
    shown='';form.reset();await show();
    form.elements[target?'name':'body'].focus();
  });
  // 在這裡攔下送出事件，避免被頁面其他表單處理程式接走
  form.addEventListener('submit',async e=>{
    e.preventDefault();e.stopPropagation();
    const text=form.elements.body.value.trim(),name=form.elements.name.value.trim(),send=form.querySelector('button');
    if(!text||(target&&!name))return;
    send.disabled=true;err('');
    let error=null;
    if(target){
      const r=await sb.rpc('start_chat',{p_kind:target.kind,p_id:target.id,p_name:name});
      error=r.error;if(!error){current=r.data;target=null}
    }
    if(!error)({error}=await sb.from('messages').insert({chat_id:current,body:text}));
    send.disabled=false;
    if(error){err('傳送失敗：'+error.message);return}
    form.elements.body.value='';await refresh();
  });
  // 圖片先進標註畫面，按「送出」才上傳
  document.body.insertAdjacentHTML('beforeend',`<dialog id="ink" aria-label="標註圖片"><div class="inkbar" role="group" aria-label="工具">
<button type="button" data-tool="pen">畫筆</button><button type="button" data-tool="box">框選</button><button type="button" data-tool="text">文字</button>
<button type="button" data-ink="#d62828" aria-label="紅色"></button><button type="button" data-ink="#1769e0" aria-label="藍色"></button><button type="button" data-ink="#111111" aria-label="黑色"></button>
<button type="button" id="inkundo">復原</button></div>
<input id="inktext" maxlength="40" placeholder="先打字，再點圖上要放的位置" aria-label="標註文字" hidden>
<canvas id="inkpad"></canvas><p id="inkmsg" role="status"></p>
<div class="chatactions"><button type="button" id="inkcancel">取消</button><button type="button" id="inksend" class="on">送出</button></div></dialog>`);
  const ink=$('#ink'),pad=$('#inkpad'),pen=pad.getContext('2d'),note=$('#inktext'),file=$('#chatfile');
  let base=null,marks=[],drawing=null,tool='pen',color='#d62828';
  const pick=()=>{
    ink.querySelectorAll('[data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===tool));
    ink.querySelectorAll('[data-ink]').forEach(b=>{b.style.background=b.dataset.ink;b.setAttribute('aria-pressed',b.dataset.ink===color)});
    note.hidden=tool!=='text';
  };
  function paint(){
    pen.drawImage(base,0,0,pad.width,pad.height);
    const size=Math.max(pad.width,pad.height);
    for(const m of marks){
      pen.strokeStyle=pen.fillStyle=m.color;pen.lineWidth=Math.max(2,size/200);pen.lineCap=pen.lineJoin='round';
      const [a,z]=[m.points[0],m.points.at(-1)];
      if(m.tool==='text'){
        pen.font=`bold ${Math.max(14,size/28)}px sans-serif`;pen.textBaseline='middle';
        pen.save();pen.strokeStyle='#fff';pen.lineWidth=Math.max(3,size/150);pen.strokeText(m.text,a[0],a[1]);pen.restore();
        pen.fillText(m.text,a[0],a[1]);
      }else if(m.tool==='box')pen.strokeRect(a[0],a[1],z[0]-a[0],z[1]-a[1]);
      else{pen.beginPath();pen.moveTo(a[0],a[1]);for(const p of m.points)pen.lineTo(p[0],p[1]);pen.stroke()}
    }
  }
  async function openInk(source){
    try{base=await createImageBitmap(source)}catch{err('無法讀取這個圖片檔。');return}
    const r=Math.min(1,1600/Math.max(base.width,base.height));
    pad.width=Math.round(base.width*r);pad.height=Math.round(base.height*r);
    marks=[];drawing=null;tool='pen';note.value='';$('#inkmsg').textContent='';$('#inksend').disabled=false;
    pick();pen.fillStyle='#fff';pen.fillRect(0,0,pad.width,pad.height);paint();
    ink.showModal();
  }
  const at=e=>{const r=pad.getBoundingClientRect();return [(e.clientX-r.left)*pad.width/r.width,(e.clientY-r.top)*pad.height/r.height]};
  pad.onpointerdown=e=>{
    e.preventDefault();
    if(tool==='text'){
      const text=note.value.trim();
      if(!text){$('#inkmsg').textContent='請先在上方輸入文字。';note.focus();return}
      marks.push({tool,color,text,points:[at(e)]});$('#inkmsg').textContent='';paint();return;
    }
    pad.setPointerCapture(e.pointerId);
    drawing={tool,color,points:[at(e)]};marks.push(drawing);
  };
  pad.onpointermove=e=>{if(!drawing)return;drawing.points.push(at(e));paint()};
  pad.onpointerup=pad.onpointercancel=()=>{drawing=null};
  ink.onclick=e=>{
    if(e.target.dataset.tool){tool=e.target.dataset.tool;pick()}
    else if(e.target.dataset.ink){color=e.target.dataset.ink;pick()}
    else if(e.target.id==='inkundo'){marks.pop();pen.fillStyle='#fff';pen.fillRect(0,0,pad.width,pad.height);paint()}
    else if(e.target.id==='inkcancel')ink.close();
    else if(e.target.id==='inksend')send();
  };
  file.onchange=async()=>{
    const f=file.files[0];file.value='';
    if(!f||!user)return;
    if(target&&!form.elements.name.value.trim()){err('請先填你的公司或姓名，再選圖片。');form.elements.name.focus();return}
    err('');await openInk(f);
  };
  async function send(){
    const text=form.elements.body.value.trim(),name=form.elements.name.value.trim(),btn=$('#inksend');
    btn.disabled=true;$('#inkmsg').textContent='上傳中…';
    try{
      const blob=await new Promise(ok=>pad.toBlob(ok,'image/jpeg',0.85));
      if(target){
        const r=await sb.rpc('start_chat',{p_kind:target.kind,p_id:target.id,p_name:name});
        if(r.error)throw r.error;
        current=r.data;target=null;
      }
      const chat=current,path=`${chat}/${user.id}/${Date.now()}.jpg`;
      const up=await pics().upload(path,blob,{contentType:'image/jpeg'});
      if(up.error)throw up.error;
      const {error}=await sb.from('messages').insert({chat_id:chat,body:text||'[圖片]',image:path});
      if(error){await pics().remove([path]);throw error}
      form.elements.body.value='';ink.close();await refresh();
    }catch(x){$('#inkmsg').textContent='傳送失敗：'+(x.message||'請稍後再試');btn.disabled=false}
  }
  form.elements.body.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer: coarse)').matches){e.preventDefault();form.requestSubmit()}};
  // 開著視窗每 4 秒更新，關著每 20 秒檢查新訊息
  let ticks=0;
  setInterval(()=>{ticks++;if((user?.id||null)!==owner||(!document.hidden&&!box.hidden)||ticks%5===0)refresh()},4000);
  setTimeout(refresh,1500);
  window.chatReset=()=>{reset();refresh()};
})();
