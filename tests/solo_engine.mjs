import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const logs=[], tasks=new Map(), storage=new Map();
let tid=0, seed=12345;
const math=Object.create(Math);
math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const cls={ add(){},remove(){},toggle(){},contains(){return false} };
const el={classList:cls,style:{},appendChild(){},querySelector(){return null},textContent:'',innerHTML:'',scrollHeight:0,scrollTop:0};
const c=vm.createContext({console,Math:math,Date,JSON,Map,Set,Array,Object,Number,Infinity,
  document:{getElementById(){return el},createElement(){return {...el}},querySelectorAll(){return []}},
  window:{innerWidth:720,innerHeight:1280},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  setTimeout:(fn,t)=>{let id=++tid;tasks.set(id,fn);return id},clearTimeout:id=>tasks.delete(id),
  setInterval:()=>++tid,clearInterval:()=>{},NET:{mode:'off'},netIsHumanSeat:i=>i===0,
  render(){},playSound(){},centerOf(){return{x:0,y:0}},spawnParticles(){},floatScore(){},bumpEl(){},shakeScreen(){},shockwave(){},screenFlash(){},boardCenter(){return{x:0,y:0}},comboPop(){},boomText(){},showComboCounter(){},drawChainLines(){},getComboInvolvedIndexes(){return []}
});
const run=s=>vm.runInContext(s,c);
for(const f of ['01-config.js','06-game.js','09-solo.js'])run(fs.readFileSync(new URL('../js/'+f,import.meta.url),'utf8'));
run("let P={coins:200,streak:0,bestStreak:0,level:1,totalGames:0,wins:0,losses:0,maxCombo:0,tasks:[],lastDailyWin:''}; function todayStr(){return '2026-12-26'} function saveProfile(){} function checkAchievements(){} function econEarn(){} function econSpend(){} function addExp(){} let pendingLevelRewards=[]; showResult=()=>{};");
let played=0;
for(const level of ['easy','normal','hard']) {
  for(let i=0;i<5;i++){
    tasks.clear(); run(`soloPrefs={level:'${level}',timer:0,speed:'fast'};newGame();`);
    // Take synchronous turns using real actions; callbacks deliberately controlled.
    let actions=0;
    while(!run('G.over')) {
      assert.ok(actions++<1300,'match exceeded bound');
      tasks.clear();
      const result=run(`(()=>{
        const old=G.turn;
        locked=false;
        if(G.ap<=0){endTurn();return true;}
        const act=aiChooseAction();
        if(!act){endTurn();return true;}
        const before=G.ap;
        aiActing=true;
        if(act.type==='play'){
          if(!canPlaceAt(act.bi,old))return false;
          doPlay(act.hi,act.bi);
        }else if(act.type==='capture'){
          if(!canEat(act.bi,G.players[old].hand[act.hi],old))return false;
          doCapture(act.hi,act.bi);
        }else if(act.type==='move'){
          if(!adjacent(act.from,act.to)||G.board[act.to])return false;
          doMove(act.from,act.to);
        }
        aiActing=false;
        const count=G.deck.length+G.players.reduce((n,p)=>n+p.hand.length,0)+G.board.filter(Boolean).length;
        return count===54 && G.ap>=0 && (G.over || !!soloRead());
      })()`);
      assert.equal(result,true,'illegal or lost card at level '+level);
    }
    assert.equal(run('soloRead()'),null);
    assert.ok(run('G.turnsCompleted<=100'));
    played++;
  }
}
run("soloPrefs={level:'normal',timer:0,speed:'fast'};newGame(); locked=false; G.turn=0; G.ap=2; G.board=Array(CELLS).fill(null); G.board[0]={owner:0,card:{v:3,s:0}};");
const before=run('JSON.stringify(G)');
run('doPlay(0,48)');
assert.equal(run('JSON.stringify(G)'),before,'illegal remote placement mutated state');
run('soloSave()'); const saved=run('JSON.stringify(soloRead().game)');
run('G.ap=1');
assert.equal(JSON.parse(saved).ap,2);
run('let staleCount=0;matchLater(()=>staleCount++,1);matchEpoch++');
for(const fn of tasks.values())fn();
assert.equal(run('staleCount'),0);
console.log(JSON.stringify({simulatedCompleteMatches:played,difficulties:3,legalMovesAndCardConservation:true,turnLimit:100,checkpoint:true,staleCallbackGuard:true,illegalPlacementRejected:true,notes:'Engine-only simulation, not browser playtest'}));
