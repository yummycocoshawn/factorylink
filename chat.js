// 站內聊天視窗。使用 index.html 的 sb、user、esc、link、$
(()=>{
  document.body.insertAdjacentHTML('beforeend',`<button type="button" id="chatbtn" aria-controls="chat" hidden>訊息</button>
<aside id="chat" aria-label="訊息" hidden><header><button type="button" id="chatback" hidden aria-label="回對話清單">←</button><strong id="chattitle"></strong><button type="button" id="chatclose" aria-label="關閉">✕</button></header>
<div id="chatbody"></div><p id="chaterr" role="status" hidden></p>
<form id="chatform" hidden><input name="name" maxlength="100" placeholder="你的公司或姓名（對方會看到）"><textarea name="body" maxlength="1000" rows="2" required placeholder="輸入訊息"></textarea><div class="chatactions"><label class="attach">傳圖片<input type="file" id="chatfile" accept="image/*"></label><button type="submit">傳送</button></div></form></aside>`);
  const box=$('#chat'),body=$('#chatbody'),form=$('#chatform'),btn=$('#chatbtn');
  // current：開啟中的對話 id；target：尚未建立的新對話
  let chats=[],last={},current=0,target=null,owner=null,shown='';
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
    if(!m.image)return `<p>${link(m.body)}</p>`;
    const u=urls.get(m.image)?.url;
    const pic=u?`<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="對話中的圖片"></a>`:'<p><small>圖片已刪除或無法讀取</small></p>';
    return pic+(m.body==='[圖片]'?'':`<p>${link(m.body)}</p>`)+(u&&mine?`<button type="button" class="link" data-unsend="${esc(m.image)}">刪除圖片</button>`:'');
  }
  const err=t=>{$('#chaterr').textContent=t;$('#chaterr').hidden=!t};
  const key=()=>'factorylink-chat-'+user.id;
  const seen=()=>JSON.parse(localStorage.getItem(key())||'{}');
  const other=c=>c.a===user.id?c.b_name:c.a_name;
  const unread=c=>last[c.id]&&last[c.id].sender!==user.id&&last[c.id].id>(seen()[c.id]||0);
  const time=t=>new Date(t).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});

  function reset(){
    chats=[];last={};current=0;target=null;shown='';owner=user?.id||null;urls.clear();
    box.hidden=true;body.innerHTML='';form.reset();err('');
    btn.hidden=!user;btn.textContent='訊息';
  }
  async function refresh(){
    if(!sb||(user?.id||null)!==owner)reset();
    if(!user)return;
    const uid=user.id;
    const [c,m]=await Promise.all([sb.from('chats').select('*'),sb.from('messages').select('id,chat_id,sender,body,created_at').order('id',{ascending:false}).limit(500)]);
    if(user?.id!==uid||c.error||m.error)return;
    last={};for(const x of m.data)last[x.chat_id]??=x;
    chats=c.data.filter(x=>last[x.id]).sort((p,q)=>last[q.id].id-last[p.id].id);
    if(!box.hidden)await render();
    const n=chats.filter(unread).length;
    btn.textContent=n?`訊息（${n}）`:'訊息';
    btn.classList.toggle('new',!!n);
  }
  async function render(){
    $('#chatback').hidden=!current&&!target;
    form.hidden=!current&&!target;
    form.elements.name.hidden=!target;form.elements.name.required=!!target;
    if(target){
      $('#chattitle').textContent=target.title;
      body.innerHTML='<p><small>送出第一則訊息後開始對話。請勿傳送密碼、身分證字號或金融帳戶。</small></p>';shown='';return;
    }
    if(!current){
      $('#chattitle').textContent='訊息';shown='';
      body.innerHTML=chats.map(c=>`<button type="button" class="row" data-open="${Number(c.id)}"><b>${esc(other(c))}${unread(c)?' ●':''}</b><small>${esc(c.subject)}</small><span>${esc(last[c.id].body.slice(0,40))}</span></button>`).join('')||'<p>還沒有對話。在需求、工廠或產能卡片上按「傳訊息」開始。</p>';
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
    if(top){const s=seen();s[id]=top;localStorage.setItem(key(),JSON.stringify(s))}
  }
  const show=async()=>{box.hidden=false;err('');await render();await refresh()};

  btn.onclick=()=>{if(box.hidden){current=0;target=null;show()}else box.hidden=true};
  $('#chatclose').onclick=()=>{box.hidden=true};
  $('#chatback').onclick=()=>{current=0;target=null;form.reset();show()};
  body.onclick=async e=>{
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
  // 選好圖片就直接傳送；輸入框裡的文字會一起送出
  const file=$('#chatfile');
  file.onchange=async()=>{
    const f=file.files[0];if(!f||!user)return;
    const text=form.elements.body.value.trim(),name=form.elements.name.value.trim();
    if(target&&!name){err('請先填你的公司或姓名，再選圖片。');file.value='';form.elements.name.focus();return}
    file.disabled=true;err('圖片上傳中…');
    try{
      const blob=await shrink(f);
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
      form.elements.body.value='';err('');await refresh();
    }catch(x){err('圖片傳送失敗：'+(x.message||'無法讀取這個圖片檔'))}
    file.disabled=false;file.value='';
  };
  form.elements.body.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer: coarse)').matches){e.preventDefault();form.requestSubmit()}};
  // 開著視窗每 4 秒更新，關著每 20 秒檢查新訊息
  let ticks=0;
  setInterval(()=>{ticks++;if((user?.id||null)!==owner||(!document.hidden&&(!box.hidden||ticks%5===0)))refresh()},4000);
  setTimeout(refresh,1500);
  window.chatReset=()=>{reset();refresh()};
})();
