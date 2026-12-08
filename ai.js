// AI 助理視窗。使用 index.html 的 sb、user、esc、$。對話只留在這個分頁的記憶體
(()=>{
  document.body.insertAdjacentHTML('beforeend',`<button type="button" id="aibtn" aria-controls="ai" hidden>問 AI</button>
<aside id="ai" aria-label="AI 助理" hidden><header><strong>AI 助理</strong><button type="button" id="aiclose" aria-label="關閉">✕</button></header>
<div id="aibody"></div>
<form id="aiform"><textarea name="q" maxlength="1000" rows="2" required placeholder="例如：鋁件少量打樣適合哪種製程？"></textarea><button type="submit">送出</button></form></aside>`);
  const box=$('#ai'),body=$('#aibody'),form=$('#aiform'),btn=$('#aibtn'),send=form.querySelector('button');
  let history=[],owner=null,note='',busy=false;
  const bubble=(m)=>`<div class="msg${m.role==='user'?' mine':''}"><p>${esc(m.content)}</p></div>`;
  function render(){
    body.innerHTML='<p><small>可以問網站怎麼用，或製程、材質與詢價的常識。AI 可能答錯，重要決定請向專業人員確認。問題會傳給 Google 的 Gemini 免費服務處理，Google 可能用來改進產品，也可能由人工審閱。請勿輸入公司資料、個資或客戶機密。每人每天 20 題。</small></p>'
      +history.map(bubble).join('')+(busy?'<p><small>思考中…</small></p>':'')+(note?`<p class="note">${esc(note)}</p>`:'');
    // 回答出來後停在提問處，讓人從開頭讀起
    const asked=body.querySelectorAll('.msg.mine');
    if(!busy&&history.at(-1)?.role==='assistant'&&asked.length)body.scrollTop+=asked[asked.length-1].getBoundingClientRect().top-body.getBoundingClientRect().top-8;
    else body.scrollTop=body.scrollHeight;
  }
  function sync(){
    if((user?.id||null)===owner)return;
    owner=user?.id||null;history=[];note='';busy=false;send.disabled=false;form.reset();box.hidden=true;btn.hidden=!owner;
  }
  setInterval(sync,1000);
  btn.onclick=()=>{box.hidden=!box.hidden;if(!box.hidden){render();form.elements.q.focus()}};
  $('#aiclose').onclick=()=>{box.hidden=true};
  // 在這裡攔下送出事件，避免被頁面其他表單處理程式接走
  form.addEventListener('submit',async e=>{
    e.preventDefault();e.stopPropagation();
    const q=form.elements.q.value.trim(),who=owner;
    if(!q||busy||!who)return;
    history.push({role:'user',content:q});
    busy=true;send.disabled=true;note='';form.reset();render();
    const {data,error}=await sb.functions.invoke('ask-ai',{body:{messages:history.slice(-7)}});
    if(owner!==who)return;
    busy=false;send.disabled=false;
    if(error||!data?.answer){
      let why='';try{why=(await error.context.json()).error}catch{}
      history.pop();form.elements.q.value=q;
      note=why||'AI 助理暫時無法使用，請稍後再試。';
    }else{
      history.push({role:'assistant',content:data.answer});
      note=data.left<=3?`今天還可以問 ${data.left} 題。`:'';
    }
    render();
  });
  form.elements.q.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer: coarse)').matches){e.preventDefault();form.requestSubmit()}};
})();
