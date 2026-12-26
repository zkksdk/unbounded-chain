/* Offline solo settings, durable checkpoints and independent AI difficulty. */
const SOLO_SAVE_KEY = 'unbounded_chain_solo_v1';
const SOLO_PREF_KEY = 'unbounded_chain_solo_prefs_v1';
const SOLO_DEFAULT = { level: 'normal', timer: 0, speed: 'fast' };
const SOLO_LEVELS = { easy: '入门', normal: '标准', hard: '大师' };
let soloPrefs = { ...SOLO_DEFAULT };
let soloStorageOK = true;
function soloNormalize(value) {
  return {
    level: Object.hasOwn(SOLO_LEVELS, value?.level) ? value.level : 'normal',
    timer: value?.timer === 30 || value?.timer === 60 ? value.timer : 0,
    speed: value?.speed === 'classic' ? 'classic' : 'fast'
  };
}
try { soloPrefs = soloNormalize(JSON.parse(localStorage.getItem(SOLO_PREF_KEY))); }
catch (_) { /* defaults remain safe */ }
function isSolo() { return typeof NET !== 'undefined' && NET.mode === 'off' && !!G?.solo; }
function soloDelay(ms) { return isSolo() && G.solo.speed === 'fast' ? Math.max(40, Math.round(ms * .23)) : ms; }
function soloTurnTime() { return isSolo() ? G.solo.timer : TURN_TIME; }
function soloClear() {
  try { localStorage.removeItem(SOLO_SAVE_KEY); }
  catch (_) { soloStorageOK = false; }
}
function validSoloCard(c) {
  return c && (c.joker === 'big' || c.joker === 'small' || (!c.joker && Number.isInteger(c.s) && c.s >= 0 && c.s < 4 && Number.isInteger(c.v) && c.v >= 1 && c.v <= 13));
}
function soloRead() {
  try {
    const raw = localStorage.getItem(SOLO_SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw), g = s?.game;
    if (s.version !== 1 || !g || !g.started || g.over || !g.solo ||
        !Array.isArray(g.board) || g.board.length !== CELLS ||
        !g.board.every(c => c === null || (Number.isInteger(c?.owner) && c.owner >= -1 && c.owner < NUM_PLAYERS && validSoloCard(c.card))) ||
        !Array.isArray(g.players) || g.players.length !== NUM_PLAYERS ||
        !g.players.every((p,i) => p?.ai === (i !== 0) && p.name === (i === 0 ? '你' : PLAYER_NAMES[i]) && Array.isArray(p.hand) && p.hand.every(validSoloCard) && Number.isFinite(p.score)) ||
        !Array.isArray(g.deck) || !g.deck.every(validSoloCard) ||
        !Number.isInteger(g.turn) || g.turn < 0 || g.turn >= NUM_PLAYERS ||
        !Number.isInteger(g.ap) || g.ap < 0 || g.ap > 30 ||
        !Number.isFinite(s.timeLeft) || !Number.isFinite(s.stats?.maxCombo) || !Number.isFinite(s.stats?.plays)) return null;
    g.solo = soloNormalize(g.solo);
    return s;
  } catch (_) { return null; }
}
function soloSave() {
  if (!isSolo() || !G.started || G.over) return false;
  try {
    // Selection/index highlights and DOM are not durable state.
    const game = { ...G, selectedHand:-1, selectedPiece:-1, suggestCell:-1, suggestHand:-1 };
    localStorage.setItem(SOLO_SAVE_KEY, JSON.stringify({
      version: 1, game, timeLeft: Math.max(0, timeLeft),
      stats: sessionStats, chain: comboChainCount, savedAt: Date.now()
    }));
    soloStorageOK = true;
    return true;
  } catch (_) { soloStorageOK = false; return false; }
}
function soloRefreshLobby() {
  const card = document.getElementById('soloSettings');
  if (!card) return;
  const off = NET.mode === 'off';
  card.classList.toggle('hidden', !off);
  document.getElementById('soloLevel').value = soloPrefs.level;
  document.getElementById('soloTimer').value = String(soloPrefs.timer);
  document.getElementById('soloSpeed').value = soloPrefs.speed;
  const save = soloRead();
  const resume = document.getElementById('soloResume');
  resume.disabled = !off || !save;
  resume.classList.toggle('hidden', !save);
  document.getElementById('soloSaveTip').textContent = !soloStorageOK ? '设备存储不可用，刷新可能丢失对局。' : save ?
    `已保存 · ${SOLO_LEVELS[save.game.solo.level]} · 已落 ${save.game.board.filter(c => c && c.owner >= 0).length} 张 · ${save.game.players[save.game.turn].name}的回合` : '自动保存 · 随时返回大厅继续';
  document.getElementById('startSub').textContent = off ? '与 3 名电脑对手较量 · 无需网络' : '联机对局';
}
function soloBind() {
  for (const id of ['soloLevel','soloTimer','soloSpeed']) {
    document.getElementById(id).addEventListener('change', () => {
      soloPrefs = soloNormalize({
        level: document.getElementById('soloLevel').value,
        timer: Number(document.getElementById('soloTimer').value),
        speed: document.getElementById('soloSpeed').value
      });
      try { localStorage.setItem(SOLO_PREF_KEY, JSON.stringify(soloPrefs)); } catch (_) { soloStorageOK = false; }
      soloRefreshLobby();
    });
  }
  document.getElementById('soloResume').addEventListener('click', soloResume);
  window.addEventListener('pagehide', soloSave);
}
function soloResume() {
  if (NET.mode !== 'off') return;
  const s = soloRead();
  if (!s) { soloRefreshLobby(); return showToast('没有可继续的单人存档'); }
  stopTimer(); clearTimeout(autoEndTimer); matchEpoch++;
  G = s.game; HUMAN = 0; locked = false; aiThinking = false; aiActing = false;
  comboChainCount = Number(s.chain) || 0; sessionStats = s.stats;
  document.getElementById('lobby').classList.add('hidden');
  document.getElementById('game').classList.remove('hidden');
  document.getElementById('overlay').classList.add('hidden');
  document.getElementById('diceOverlay').classList.add('hidden');
  if (window.innerWidth <= 560) document.getElementById('logPanel').classList.add('collapsed');
  document.getElementById('log').innerHTML = ''; logCount = 0;
  addLog('↻ 本地对局已恢复。此前棋局、手牌、分数与行动点均保留。', 'sys');
  applyTheme(P.currentTheme);
  render();
  if (G.players[G.turn].ai) {
    locked = false;
    matchLater(() => aiTurn(), 120);
  } else if (G.ap <= 0) {
    afterAction();
  } else {
    startTimer(Math.max(0, Math.min(s.timeLeft, soloTurnTime())));
  }
  soloSave();
}

/* Legal candidates, ranked only using current public board and AI's own hand.
   Easy deliberately picks imperfect moves; hard evaluates an AP-feasible follow-up. */
function soloAIChoose(level) {
  const me = G.turn, hand = G.players[me].hand, board = G.board;
  const candidates = [], free = [];
  const hasOwn = playerHasPiece(me);
  for (let bi = 0; bi < CELLS; bi++) if (canPlaceAt(bi, me, hasOwn)) free.push(bi);
  const stats = combos => combos.reduce((a,c) => ({ sc:a.sc+c.score, ap:a.ap+c.ap }), {sc:0,ap:0});
  const adjacency = Array.from({length:CELLS},(_,i)=>Array.from({length:CELLS},(_,j)=>j).filter(j=>adjacent(i,j)));
  const neighbors = i => adjacency[i];
  if (G.ap >= 1) for (let hi=0;hi<hand.length;hi++) {
    for (const bi of free) {
      const card = hand[hi], face = isJoker(card) ? bestJokerFace(card,bi,me) : card;
      const {sc,ap} = stats(simulatePlacement(board,bi,face,me));
      const near = neighbors(bi);
      const room = near.filter(j=>!board[j]).length;
      const jokers = near.filter(j=>board[j]?.owner===NEUTRAL).length;
      const risk = near.filter(j=>board[j]?.owner>=0 && board[j].owner!==me).length;
      candidates.push({type:'play',hi,bi,sc,ap,cost:1,face,
        value:sc*12+ap*8+centerValue(bi)*.8+room*.7+jokers*7-risk*1.2});
    }
    for(let bi=0;bi<CELLS;bi++) {
      const eat=canEat(bi,hand[hi],me); if (!eat || eat.ap>G.ap) continue;
      const {sc,ap}=stats(eat.combos);
      candidates.push({type:'capture',hi,bi,sc,ap,cost:eat.ap,face:hand[hi],
        value:sc*12+ap*8+12+eat.target.card.v*.5 + centerValue(bi)*.5});
    }
  }
  if (!candidates.length) {
    const mv=G.ap>=1 && aiChooseMove(me);
    return mv ? {type:'move',from:mv.from,to:mv.to} : null;
  }
  candidates.sort((a,b)=>b.value-a.value);
  if (level==='easy') {
    // 70% uses a plausible but non-optimal placement, never an illegal move.
    const ordinary=candidates.filter(c=>c.type==='play');
    if (ordinary.length && Math.random()<.7) return ordinary[Math.floor(Math.random()*ordinary.length)];
    return candidates[Math.floor(Math.random()*Math.min(8,candidates.length))];
  }
  for (const cand of candidates.slice(0,8)) {
    const left = G.ap-cand.cost+Math.min(cand.ap, Math.max(0, MAX_BONUS_AP-G.bonusAP));
    if (left<1) continue;
    const future=board.slice(); future[cand.bi]={owner:me,card:cand.face};
    let bonus=0;
    for (let i=0;i<hand.length;i++) {
      if (i===cand.hi || isJoker(hand[i])) continue;
      for(let bi=0;bi<CELLS;bi++) {
        if(future[bi] || !neighbors(bi).some(j=>future[j]?.owner===me)) continue;
        const next=stats(simulatePlacement(future,bi,hand[i],me));
        bonus=Math.max(bonus,next.sc*5+next.ap*3);
      }
    }
    cand.value += bonus;
  }
  return candidates.slice(0,8).sort((a,b)=>b.value-a.value)[0];
}
