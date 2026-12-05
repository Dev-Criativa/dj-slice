let renderedMoment = null;

// Contagens decrescentes: elementos com data-until (hora em ms) e data-tpl ("... {t} ...").
// Acima de 1 minuto mostra minutos; abaixo, os segundos que faltam.
function waitText(seconds) { return seconds >= 60 ? Math.round(seconds / 60) + '\u00a0MIN' : seconds + '\u00a0S'; }
function paintCountdown(el) {
  const left = Math.max(0, Math.ceil((Number(el.dataset.until) - Date.now()) / 1000));
  el.textContent = el.dataset.tpl.replace('{t}', waitText(left));
  return left;
}
function setCountdown(el, seconds, tpl) {
  el.dataset.until = String(Date.now() + seconds * 1000);
  el.dataset.tpl = tpl;
  el.setAttribute('aria-live', 'off');
  paintCountdown(el);
}
function countdownHtml(seconds, tpl) {
  return '<p class="vote-cooldown" role="status" aria-live="off" data-until="' + (Date.now() + seconds * 1000) + '" data-tpl="' + esc(tpl) + '">' + esc(tpl.replace('{t}', waitText(seconds))) + '</p>';
}
setInterval(() => {
  let ended = false;
  document.querySelectorAll('[data-until]').forEach(el => { if (paintCountdown(el) === 0) { delete el.dataset.until; ended = true; } });
  if (ended) draw();
}, 1000);

function renderMusicStatus(voting) {
  const status = document.querySelector('#music-vote-status');
  if (!status) return;
  const wait = Number(voting?.musicRetryAfterSeconds) || 0;
  if (wait > 0) setCountdown(status, wait, 'ESCOLHA REGISTADA!\nPODES VOTAR OU SUGERIR\nDE NOVO DAQUI A {t}.');
  else { delete status.dataset.until; status.textContent = ''; }
  status.hidden = !(wait > 0);
  const input = document.querySelector('#q');
  if (input) {
    const locked = wait > 0;
    if (input.disabled !== locked) {
      input.disabled = locked;
      input.placeholder = locked ? 'Aguarda o fim da contagem' : 'Pesquisa aqui por música ou artista';
      document.querySelectorAll('#results button, #suggestions button').forEach(b => { if (!b.classList.contains('selected')) b.disabled = locked; });
    }
  }
}
function renderPoll(poll, voting) {
  const question = document.querySelector('#poll-question');
  const options = document.querySelector('#poll-options');
  if (!question || !options) return;
  question.textContent = poll?.options?.length ? 'Vota no estilo de música que queres ouvir.' : 'A votação ainda não está disponível.';
  const items = [...(poll?.options || [])].sort((a, b) => (Number(b.votes) || 0) - (Number(a.votes) || 0));
  const remaining = Number(voting?.styleWarsRetryAfterSeconds) || 0;
  const myOption = voting?.myStyleWarsOptionId == null ? null : String(voting.myStyleWarsOptionId);
  options.innerHTML = (remaining > 0 ? countdownHtml(remaining, 'ESCOLHA REGISTADA!\nPODES VOTAR DE NOVO DAQUI A {t}.') : '') + (items.length
    ? items.map(option => {
        const selected = myOption === String(option.id);
        return '<button class="option' + (selected ? ' selected' : '') + '" data-id="' + esc(option.id) + '"' + (remaining > 0 ? ' disabled' : '') + '>' + esc(option.label) + (selected ? ' ✓' : '') + '</button>';
      }).join('')
    : '<p class="poll-empty">A votação ainda não tem opções. Aguarda que o DJ a configure.</p>');
  options.querySelectorAll('[data-id]').forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      try {
        await api('poll/vote', {method:'POST',body:JSON.stringify({optionId:button.dataset.id})});
        await draw();
      } catch (error) {
        alert(error.message);
        await draw();
      }
    };
  });
}

// Top 5 (o mesmo que o projector mostra), com botão para votar.
let topTracksKey = '';
function renderTopTracks(tracks, voting) {
  const box = document.querySelector('#top-tracks');
  if (!box) return;
  const now = document.querySelector('#guest-now'), np = window.__nowPlaying;
  if (now) { now.hidden = !np; now.textContent = np ? 'A TOCAR · ' + np.title + ' — ' + np.artist : ''; }
  const list = (tracks || []).slice(0, 5);
  const locked = (Number(voting?.musicRetryAfterSeconds) || 0) > 0;
  const key = JSON.stringify([locked, np && np.id, list.map(t => [t.id, t.votes])]);
  if (key === topTracksKey) return;
  topTracksKey = key;
  box.innerHTML = list.length
    ? list.map((t, i) => {
        const votes = Number(t.votes) || 0;
        return '<button type="button" class="track-result" title="' + esc(t.title + ' — ' + t.artist) + '" data-vote="' + esc(t.id) + '"' + (locked ? ' disabled' : '') + '><strong>' + (i + 1) + '. ' + esc(t.title) + '</strong><span>' + esc(t.artist) + ' · ' + votes + (votes === 1 ? ' voto' : ' votos') + '</span></button>';
      }).join('')
    : '<p class="search-status">Ainda não há músicas na lista. Sugere a primeira!</p>';
  box.querySelectorAll('[data-vote]').forEach(button => {
    const t = list.find(x => String(x.id) === button.dataset.vote);
    button.onclick = () => showTrackConfirm(t, async () => {
      await api('track/' + encodeURIComponent(t.id) + '/vote', {method:'POST', body:'{}'});
      topTracksKey = '';
      await draw();
    }, 'CONFIRMAR VOTO');
  });
}

function bindM3Modal(content) {
  const modal = content.querySelector('.m3-modal'), open = content.querySelector('.m3-button');
  if (!modal || !open) return;
  const close = modal.querySelector('.pizza-modal-close'), ok = modal.querySelector('.pizza-modal-ok');
  const show = () => { modal.classList.add('visible'); modal.setAttribute('aria-hidden', 'false'); ok.focus(); };
  const hide = () => { modal.classList.remove('visible'); modal.setAttribute('aria-hidden', 'true'); open.focus(); };
  open.onclick = show; close.onclick = hide; ok.onclick = hide;
  modal.onclick = e => { if (e.target === modal) hide(); };
}

async function draw() {
  try {
    const epoch = auraEpoch;
    const myMsg = auraMessageId();
    const d = await api('state' + (myMsg ? '?msg=' + myMsg : ''));
    window.__nowPlaying = d.nowPlaying || null;
    const moment = d.event.activeMoment;
    const content = document.querySelector('#content');
    // Marca grande no cabeçalho; o título da página diz o momento.
    document.querySelector('#title').textContent = ({m1: 'O que toca a seguir?', m2: 'Style Wars'})[d.event.activeMoment] || d.event.title;
    document.querySelector('#event-brand').textContent = d.event.title;
    document.title = d.event.title;
    // Uma linha que diz o que se pode fazer agora (muda com o momento).
    document.querySelector('#intro').textContent = ({m1: 'Sugere, vota e farma a tua aura.', m2: 'Escolhe o estilo e farma a tua aura.'})[d.event.activeMoment] || '';

    // Mantém a interface e os campos intactos; actualiza os dados dinâmicos da poll.
    if (moment === renderedMoment) {
      if (moment === 'm2') renderPoll(d.poll, d.voting);
      if (moment === 'm1') { renderMusicStatus(d.voting); renderTopTracks(d.tracks, d.voting); }
      if (moment === 'm1' || moment === 'm2') (!auraSending && epoch === auraEpoch && renderAura(d.myMessage, d.banned, d.unbanned, d.voting?.messageRetryAfterSeconds));
      return;
    }
    renderedMoment = moment;
    topTracksKey = '';
    window.stopM4?.();
    delete content.dataset.m4Ready;
    delete content.dataset.pizzaReady;
    content.classList.remove('m3-content','m4-content','m5-content','pizza-content');
    document.querySelector('.mobile')?.classList.remove('m3-mode','m4-mode','pizza-mode');

    if (moment === 'm1') {
      content.innerHTML = '<section class="guest-block block-suggest"><h2>Sugere<br>uma<br>música</h2><p id="music-vote-status" class="vote-cooldown" role="status" hidden></p><div class="track-search"><input id="q" autocomplete="off" placeholder="Pesquisa aqui por música ou artista"><div id="suggestions" class="track-suggestions"></div><div id="results" class="track-results"></div></div></section>'
        + '<section class="guest-block block-vote"><h2>Vota nas que já estão na lista</h2><p id="guest-now" class="guest-now" hidden></p><div id="top-tracks" class="track-results"></div></section>'
        + '<section class="guest-block block-aura"><h2>Farma a tua aura</h2><p id="aura-status" class="vote-cooldown" role="status" hidden></p><p id="aura-wait" class="vote-cooldown" role="status" hidden></p><input id="name" placeholder="O teu nome"><textarea id="msg" placeholder="Escreve uma mensagem"></textarea><button id="send">ENVIAR PARA APROVAÇÃO</button></section>';
      renderMusicStatus(d.voting);
      renderTopTracks(d.tracks, d.voting);
      bindTrackSearch();
      bindMessage();
      (!auraSending && epoch === auraEpoch && renderAura(d.myMessage, d.banned, d.unbanned, d.voting?.messageRetryAfterSeconds));
    } else if (moment === 'm2') {
      content.innerHTML = '<section class="guest-block block-poll"><h2 id="poll-question">Vota no estilo de música que queres ouvir.</h2><div id="poll-options"></div></section>'
        + '<section class="guest-block block-aura"><h2>Farma a tua aura</h2><p id="aura-status" class="vote-cooldown" role="status" hidden></p><p id="aura-wait" class="vote-cooldown" role="status" hidden></p><input id="name" placeholder="O teu nome"><textarea id="msg" placeholder="Escreve uma mensagem"></textarea><button id="send">ENVIAR PARA APROVAÇÃO</button></section>';
      renderPoll(d.poll, d.voting);
      bindMessage();
      (!auraSending && epoch === auraEpoch && renderAura(d.myMessage, d.banned, d.unbanned, d.voting?.messageRetryAfterSeconds));
    } else if (moment === 'm3') {
      content.classList.add('m3-content');
      document.querySelector('.mobile')?.classList.add('m3-mode');
      content.innerHTML = '<h2 class="m3-headline"><span>MIDNIGHT</span><span>SLICE.</span></h2>'
        + '<div class="m3-visual"><img src="/m3-pizza.webp?v=figma-2" alt="Ilustração de uma mão a segurar uma fatia de pizza" onerror="this.parentNode.classList.add(\'is-missing\')"></div>'
        + '<p class="m3-instruction">A PIZZA ESTÁ SERVIDA.<br>VAI BUSCAR A TUA FATIA.</p>'
        + '<button type="button" class="m3-button"><span class="m3-button-icon" aria-hidden="true">◢</span><span>COMO PEDIR A FATIA</span></button>'
        + '<div class="pizza-modal m3-modal" aria-hidden="true"><section class="pizza-modal-card" role="dialog" aria-modal="true" aria-labelledby="m3-modal-title">'
        + '<button class="pizza-modal-close" type="button" aria-label="Fechar">×</button>'
        + '<p class="pizza-modal-kicker">PEDE &amp; FATIA · MIDNIGHT SLICE</p>'
        + '<h3 id="m3-modal-title">A TUA FATIA<br>ESTÁ À ESPERA.</h3>'
        + '<p>Vai ao balcão das pizzas e troca uma das tuas fichas por uma fatia.</p>'
        + '<strong>SEM LIMITES.<br>COME ATÉ NÃO CONSEGUIRES PASSAR NAS PORTAS!</strong>'
        + '<button type="button" class="pizza-modal-ok">ENTENDIDO</button></section></div>';
      bindM3Modal(content);
    } else if (moment === 'm4') {
      content.innerHTML = '<div class="device-call" data-m4-trigger><h2>TURN ON<br><em>THE LIGHTS.</em></h2><p>LIGA A LANTERNA DO TEU TELEMÓVEL.</p></div>';
      window.renderM4?.();
    } else if (moment === 'm5') {
      // M5 = QR de entrada: o convidado mostra o QR a quem ainda não entrou.
      content.classList.add('m3-content', 'm5-content');
      document.querySelector('.mobile')?.classList.add('m3-mode');
      const invite = new URL('/guest', location.origin); invite.searchParams.set('event', CODE);
      content.innerHTML = '<h2 class="m3-headline"><span>ENTRA NA</span><span>FESTA.</span></h2>'
        + '<div class="m3-visual m5-qr-wrap"><div class="m5-qr" id="m5-qr" role="img" aria-label="Código QR para entrar na festa"></div></div>'
        + '<p class="m3-instruction">MOSTRA ESTE <em>QR</em> A QUEM<br>QUISER ENTRAR E VOTAR.</p>';
      if (window.QRCode) new QRCode(document.querySelector('#m5-qr'), {text: invite.href, width: 512, height: 512, colorDark: '#111111', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M});
    } else {
      content.innerHTML = '<div class="device-call"><p>A AGUARDAR O PRÓXIMO MOMENTO.</p></div>';
    }
  } catch (error) {
    // Falha pontual com um ecrã já desenhado: mantém o ecrã (não interrompe a lanterna do M4
    // nem o que o convidado está a escrever) e tenta de novo na próxima actualização.
    if (renderedMoment) return;
    document.querySelector('#content').textContent = error.message;
  }
}

function showTrackConfirm(track,onConfirm,kicker){
 let modal=document.querySelector('#track-confirm');
 if(!modal){
  modal=document.createElement('div');modal.id='track-confirm';modal.className='track-confirm';modal.innerHTML='<div class="track-confirm-card" role="dialog" aria-modal="true" aria-labelledby="track-confirm-title"><p class="track-confirm-kicker">CONFIRMAR SUGESTÃO</p><h3 id="track-confirm-title"></h3><p class="track-confirm-artist"></p><div class="track-confirm-actions"><button type="button" class="secondary" id="track-back">VOLTAR</button><button type="button" id="track-confirm-yes">CONFIRMAR</button></div></div>';document.body.appendChild(modal);
 }
 modal.querySelector('.track-confirm-kicker').textContent=kicker||'CONFIRMAR SUGESTÃO';
 modal.querySelector('h3').textContent=track.title;
 modal.querySelector('.track-confirm-artist').textContent=track.artist;
 modal.classList.add('visible');
 const back=modal.querySelector('#track-back'),yes=modal.querySelector('#track-confirm-yes');
 back.onclick=()=>modal.classList.remove('visible');
 yes.onclick=async()=>{yes.disabled=true;try{await onConfirm();modal.classList.remove('visible')}catch(error){alert(error.message)}finally{yes.disabled=false}};
 modal.onclick=e=>{if(e.target===modal)modal.classList.remove('visible')};
}
function bindTrackSearch(){
 const input=document.querySelector('#q'),results=document.querySelector('#results'),suggestions=document.querySelector('#suggestions');
 let timer=null,lastQuery='',requestId=0;
 async function search(){
  const q=input.value.trim();if(q.length<2){results.innerHTML='';suggestions.innerHTML='';return}
  const id=++requestId;lastQuery=q;results.innerHTML='<p class="search-status">A procurar na TIDAL…</p>';
  try{
   const data=await api('tracks?q='+encodeURIComponent(q));
   if(id!==requestId||input.value.trim()!==lastQuery)return;
   suggestions.innerHTML=(data.suggestions||[]).map(s=>'<button type="button" class="suggestion" data-query="'+esc(s)+'">'+esc(s)+'</button>').join('');
   suggestions.querySelectorAll('[data-query]').forEach(b=>b.onclick=()=>{input.value=b.dataset.query;search()});
   results.innerHTML=(data.results||[]).length?(data.results||[]).map(t=>'<button type="button" class="track-result" title="'+esc(t.title+' — '+t.artist)+'" data-track="'+esc(JSON.stringify(t))+'"><strong>'+esc(t.title)+'</strong><span>'+esc(t.artist)+'</span></button>').join(''):'<p class="search-status">Não encontrámos resultados. Experimenta outro termo.</p>';
   results.querySelectorAll('[data-track]').forEach(b=>b.onclick=()=>{
    const t=JSON.parse(b.dataset.track);
    showTrackConfirm(t,async()=>{
     await api('tracks',{method:'POST',body:JSON.stringify({source:'tidal',tidalId:t.tidalId,title:t.title,artist:t.artist,album:t.album})});
     // Depois da escolha: limpa a pesquisa e fecha a lista (a mensagem de cooldown confirma o voto).
     clearTimeout(timer);requestId++;lastQuery='';input.value='';input.blur();results.innerHTML='';suggestions.innerHTML='';
     await draw();
    });
   });
  }catch(error){if(id===requestId)results.innerHTML='<p class="search-status">'+esc(error.message)+'</p>';if(error.code==='SEARCH_COOLDOWN')draw()}
 }
 input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(search,500)});
 input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(timer);search()}});
}

// Farmador de Aura: estado da última mensagem deste telemóvel.
// pending -> bloqueado; rejected/hidden -> negada; published -> farmada. Depois de decidida, pode enviar outra.
const AURA_KEY = 'ee-aura-' + CODE;
function auraMessageId() { try { return Number(localStorage.getItem(AURA_KEY)) || 0; } catch { return 0; } }
const AURA_TEXT = {
  pending: 'A TUA AURA ESTÁ À ESPERA DE APROVAÇÃO.',
  rejected: 'A TUA AURA FOI NEGADA. FARMA ALGO MELHOR.',
  hidden: 'A TUA AURA FOI NEGADA. FARMA ALGO MELHOR.',
  published: 'A TUA AURA FOI FARMADA. TODOS VÃO SABER!!'
};
let auraNotice = '', auraBanned = false, auraUnbanned = false;
// auraSending: pedido de envio em curso. auraEpoch: muda a cada envio, para ignorar estados pedidos antes dele.
let auraSending = false, auraEpoch = 0, auraWaitUntil = 0;
function renderAura(myMessage, banned, unbanned, wait) {
  const status = document.querySelector('#aura-status');
  if (!status) return;
  const st = myMessage?.status;
  if (st === 'deleted') { try { localStorage.removeItem(AURA_KEY); } catch {} }
  if (banned !== undefined) auraBanned = !!banned;
  if (unbanned !== undefined) auraUnbanned = !!unbanned && !auraBanned;
  if (wait !== undefined) auraWaitUntil = wait > 0 ? Date.now() + wait * 1000 : 0;
  const waitLeft = Math.max(0, Math.ceil((auraWaitUntil - Date.now()) / 1000));
  const waitEl = document.querySelector('#aura-wait');
  if (waitEl) {
    const show = waitLeft > 0 && !auraBanned;
    if (show) setCountdown(waitEl, waitLeft, 'PODES ENVIAR OUTRA MENSAGEM DAQUI A {t}.'); else delete waitEl.dataset.until;
    waitEl.hidden = !show;
  }
  const locked = st === 'pending' || auraBanned || waitLeft > 0;
  const unban = !auraBanned && auraUnbanned && st !== 'pending';
  const text = auraBanned ? 'FARMASTE TUDO MENOS AURA! FOSTE BANID@!' : unban ? 'A TUA AURA VOLTOU !\nFOSTE DESBANIDO.' : (AURA_TEXT[st] || auraNotice);
  status.classList.remove('aura-sending');
  status.textContent = text;
  status.hidden = !text;
  status.classList.toggle('aura-ok', st === 'published');
  status.classList.toggle('aura-no', auraBanned || st === 'rejected' || st === 'hidden');
  status.classList.toggle('aura-ban', auraBanned);
  status.classList.toggle('aura-back', unban);
  if (unban) status.classList.remove('aura-no', 'aura-ok');
  if (auraBanned) status.classList.remove('aura-ok');
  ['#name', '#msg', '#send'].forEach(sel => { const el = document.querySelector(sel); if (el) el.disabled = locked; });
}
function showAuraSending(on) {
  const status = document.querySelector('#aura-status'), send = document.querySelector('#send');
  if (!status) return;
  status.className = 'vote-cooldown' + (on ? ' aura-sending' : '');
  status.textContent = 'A ENVIAR A TUA AURA…';
  status.hidden = false;
  if (send) send.textContent = on ? 'A ENVIAR…' : 'ENVIAR PARA APROVAÇÃO';
  ['#name', '#msg', '#send'].forEach(sel => { const el = document.querySelector(sel); if (el) el.disabled = true; });
}
function bindMessage() {
  const send = document.querySelector('#send');
  try { const saved = localStorage.getItem('ee-name'); if (saved) document.querySelector('#name').value = saved; } catch {}
  send.onclick = async () => {
    const name = document.querySelector('#name').value.trim();
    const message = document.querySelector('#msg').value.trim();
    if (!message) { auraNotice = 'ESCREVE UMA MENSAGEM PRIMEIRO.'; renderAura(null); return; }
    send.disabled = true;
    auraSending = true; auraEpoch++;
    showAuraSending(true);
    try {
      const r = await api('message', {method:'POST', body:JSON.stringify({name, message})});
      auraSending = false; auraEpoch++;
      try { if (r.id) localStorage.setItem(AURA_KEY, String(r.id)); if (name) localStorage.setItem('ee-name', name); } catch {}
      document.querySelector('#msg').value = '';
      auraNotice = '';
      auraUnbanned = false;
      document.querySelector('#send').textContent = 'ENVIAR PARA APROVAÇÃO';
      renderAura({id: r.id, status: 'pending'}, undefined, undefined, Number(r.waitSeconds) || 0);
    } catch (error) {
      auraSending = false; auraEpoch++;
      document.querySelector('#send').textContent = 'ENVIAR PARA APROVAÇÃO';
      if (error.code === 'BANNED') { renderAura(null, true); return; }
      if (error.code === 'MESSAGE_COOLDOWN') { auraNotice = ''; renderAura(null, undefined, undefined, Number(error.retryAfterSeconds) || 60); return; }
      auraNotice = String(error.message || 'NÃO FOI POSSÍVEL ENVIAR.').toUpperCase();
      document.querySelector('#send').textContent = 'ENVIAR PARA APROVAÇÃO';
      renderAura(null);
      send.disabled = false;
    }
  };
}

draw();
setInterval(draw, 3000);
