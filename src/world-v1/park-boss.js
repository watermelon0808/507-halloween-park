import {
  BOSS_POKER_HANDS, bestBossPokerRank, blackjackTotal, bossCardLabel, bossCardRank,
  comparePokerRanks, createBossDeck,
} from './park-boss-poker.js';
import {
  beatsBossLandlord, bossMahjongShape, bossTileLabel, chooseBossLandlord, classifyBossLandlord,
  isBossMahjongWin, landlordCardLabel, landlordCardRank, makeLandlordDeck, makeMahjongDeck, sortLandlordHand,
} from './park-boss-classics.js';

export const PARK_BOSS_ENTRY_FEE = 100;
export const PARK_BOSS_HOST_ID = 'park-boss:host';
export const PARK_BOSS_GAMES = Object.freeze([
  {id:'gomoku', name:'五子棋', players:1, available:true, description:'游客执黑，连成五子获胜。技能局中可抢占预告的落点，封住 Boss 的额外一子。'},
  {id:'blackjack', name:'21 点', players:2, available:true, description:'两名游客各与庄家比点。技能局中，庄家至多 11 点可从两张牌中选一张。'},
  {id:'stud', name:'梭哈', players:2, available:true, description:'五张牌比牌型，每轮可过牌、跟注、加注或弃牌。技能局中 Boss 可盲换一张暗牌。'},
  {id:'holdem', name:'德州扑克', players:2, available:true, description:'两张底牌加五张公共牌选最佳五张。每轮限一次加注。技能局中 Boss 可盲换一张底牌。'},
  {id:'landlord', name:'斗地主', players:2, available:true, description:'两位农民合作对抗地主。技能局的残手警报会指出 Boss 要窥牌的座位，只窥一张。'},
  {id:'mahjong', name:'麻将', players:3, available:true, description:'门清摸打，自摸或点炮获胜。技能局中 Boss 可探一次牌，额外探到的牌不能用来直接自摸。'},
].map(Object.freeze));

const BOARD_SIZE = 15;
const PLAYER_TURN_SECONDS = 25;
const BOSS_TURN_SECONDS = .7;
const RESULT_SECONDS = 18;
const WAIT_SECONDS = 90;
const GOMOKU_LINES = [[1,0],[0,1],[1,1],[1,-1]];
const PLAYING_POKER = new Set(['stud','holdem']);

export function createParkBoss({random=Math.random}={}) {
  return {random, tables:new Map()};
}

function activeTable(state, playerId) {
  return [...state.tables.values()].find(table=>table.seats.some(seat=>seat.id===playerId&&!seat.left));
}

function newSeat(id, boss=false) {
  return {id, boss, left:false, cards:[], folded:false, done:false};
}

function setTurn(table, seat, time) {
  table.turnId = seat.id;
  table.deadline = time + (seat.boss||seat.left ? BOSS_TURN_SECONDS : PLAYER_TURN_SECONDS);
}

function finish(table, time, winners, message, details={}) {
  if(table.status==='finished')return;
  const seats=table.seats.filter(seat=>!seat.boss&&!seat.left);
  const outcomes=seats.map(seat=>{
    let outcome='loss';
    if(!seat.folded){
      if(details.outcomes)outcome=details.outcomes.find(row=>row.id===seat.id)?.outcome??'loss';
      else if(!winners.length)outcome='draw';
      else if(winners.includes(seat))outcome=winners.some(winner=>winner.boss)?'draw':'win';
    }
    return {id:seat.id,outcome};
  });
  const payouts=table.settle?.(outcomes)??[];
  table.settle=null;
  table.status = 'finished';
  table.turnId = null;
  table.deadline = time + RESULT_SECONDS;
  table.result = {winners:winners.map(seat=>seat.id), message, ...details,payouts};
  table.notice = message;
}

function liveHumans(table) {
  return table.seats.filter(seat=>!seat.boss&&!seat.left);
}

function inGomokuBoard(row,col) {
  return row>=0&&row<BOARD_SIZE&&col>=0&&col<BOARD_SIZE;
}

function gomokuLine(board,row,col,color) {
  return Math.max(...GOMOKU_LINES.map(([dy, dx])=>{
    let count=1;
    for (const sign of [-1,1]) {
      let y=row+dy*sign, x=col+dx*sign;
      while(inGomokuBoard(y,x)&&board[y][x]===color) {
        count++;
        y+=dy*sign;
        x+=dx*sign;
      }
    }
    return count;
  }));
}

function placeGomoku(table, seat, {row,col}, time) {
  if(!Number.isInteger(row)||!Number.isInteger(col)||!inGomokuBoard(row,col)||table.board[row][col]) {
    return '请选择一个空棋位。';
  }
  const color=seat.boss?2:1;
  table.board[row][col]=color;
  table.placed++;
  table.lastMove={row,col,color};
  if(gomokuLine(table.board,row,col,color)>=5) finish(table,time,[seat],seat.boss?'Boss 五子连成。':'你完成了五连，挑战成功！');
  else if(table.placed===BOARD_SIZE**2) finish(table,time,[],'棋盘下满，双方和棋。');
  else setTurn(table,table.seats[seat.boss?0:1],time);
  return null;
}

function bestBossGomokuMove(board) {
  let best;
  let bestScore=-Infinity;
  for(let row=0;row<BOARD_SIZE;row++){
    for(let col=0;col<BOARD_SIZE;col++){
      if(board[row][col])continue;
      const attack=gomokuLine(board,row,col,2);
      const defense=gomokuLine(board,row,col,1);
      const center=BOARD_SIZE>>1;
      const score=(attack>=5?100000:0)+(defense>=5?50000:0)+attack**3*3+defense**3*2-(Math.abs(row-center)+Math.abs(col-center));
      if(score>bestScore){best={row,col};bestScore=score;}
    }
  }
  return best;
}

function runBossGomoku(table, seat, time) {
  const mark=table.mark;
  if(mark){
    table.powerUsed=true;
    table.mark=null;
    if(!table.board[mark.row][mark.col]&&gomokuLine(table.board,mark.row,mark.col,2)<=3){
      placeGomoku(table,seat,mark,time);
      table.notice='星位亮起，Boss 在标记处追加一子。';
    }else table.notice='星位已被封住，Boss 失去了额外一子。';
  }
  if(table.status!=='playing')return;
  placeGomoku(table,seat,bestBossGomokuMove(table.board),time);
  if(table.status!=='playing'||!table.powerEnabled||table.powerUsed||table.placed<6)return;
  // The target is fixed before black's entire turn; the bonus cannot complete a four or five.
  const {row,col}=table.lastMove;
  for(const [dy,dx] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1]]){
    const y=row+dy,x=col+dx;
    if(inGomokuBoard(y,x)&&!table.board[y][x]&&gomokuLine(table.board,y,x,2)<=3){
      table.mark={row:y,col:x};
      break;
    }
  }
}

function advanceBlackjackTurn(table,time) {
  const next=table.seats.find(seat=>!seat.boss&&!seat.left&&!seat.done);
  if(next)setTurn(table,next,time);
  else{
    table.revealDealer=true;
    setTurn(table,table.seats.at(-1),time);
  }
}

function playBlackjack(table,seat,action,time) {
  if(action==='hit')seat.cards.push(table.deck.pop());
  seat.done=action==='stand'||blackjackTotal(seat.cards)>=21;
  if(seat.done)advanceBlackjackTurn(table,time);
  else setTurn(table,seat,time);
}

function naturalBlackjack(seat) {
  return seat.cards.length===2&&blackjackTotal(seat.cards)===21;
}

function bossBlackjack(table,dealer,time) {
  const tourists=liveHumans(table);
  if(tourists.some(seat=>blackjackTotal(seat.cards)<=21)&&blackjackTotal(dealer.cards)<17){
    if(table.powerEnabled&&!table.powerUsed&&blackjackTotal(dealer.cards)<=11&&table.deck.length>=2){
      const first=table.deck.pop(), second=table.deck.pop();
      const optionScore=card=>{
        const total=blackjackTotal([...dealer.cards,card]);
        return total<=21?total:-total;
      };
      const useFirst=optionScore(first)>=optionScore(second);
      dealer.cards.push(useFirst?first:second);
      table.deck.unshift(useFirst?second:first);
      table.powerUsed=true;
      table.notice='Boss 发动探牌，从牌堆顶的两张牌里选了一张。';
    }else dealer.cards.push(table.deck.pop());
    setTurn(table,dealer,time);
    return;
  }
  const dealerTotal=blackjackTotal(dealer.cards);
  const dealerNatural=naturalBlackjack(dealer);
  const outcomes=tourists.map(seat=>{
    const total=blackjackTotal(seat.cards),natural=naturalBlackjack(seat);
    let outcome='win';
    if(total>21||dealerNatural&&!natural)outcome='loss';
    else if(dealerTotal<=21&&!natural&&total<dealerTotal)outcome='loss';
    else if(total===dealerTotal&&natural===dealerNatural)outcome='draw';
    return {id:seat.id,total,outcome};
  });
  const winners=tourists.filter(seat=>outcomes.some(row=>row.id===seat.id&&row.outcome==='win'));
  const victor=winners.length?winners:outcomes.every(row=>row.outcome==='loss')?[dealer]:[];
  finish(table,time,victor,`Boss ${dealerTotal} 点，本桌结算完成。`,{outcomes,dealerTotal});
}

function nextPokerActor(table, after, time) {
  for(let offset=1;offset<=table.seats.length;offset++){
    const seat=table.seats[(after+offset)%table.seats.length];
    if(table.remaining.has(seat.id)){
      setTurn(table,seat,time);
      return;
    }
  }
  revealPokerStreet(table,time);
}

function openPokerStreet(table,time) {
  table.raised=false;
  table.remaining=new Set(table.seats.filter(seat=>!seat.folded).map(seat=>seat.id));
  nextPokerActor(table,-1,time);
}

function revealPokerStreet(table,time) {
  if(table.street===3){
    const visible=table.seats.filter(seat=>!seat.folded);
    const ranks=visible.map(seat=>({seat,rank:bestBossPokerRank([...seat.cards,...table.community])}));
    ranks.sort((a,b)=>-comparePokerRanks(a.rank,b.rank));
    const winners=ranks.filter(row=>comparePokerRanks(row.rank,ranks[0].rank)===0).map(row=>row.seat);
    table.showdown=true;
    const type=BOSS_POKER_HANDS[ranks[0].rank[0]];
    const message=winners.length>1?`最佳牌型为${type}，本局平分。`:`${winners[0].boss?'Boss':'游客'}以${type}胜出。`;
    finish(table,time,winners,message,{hand:type});
    return;
  }
  table.street++;
  if(table.id==='holdem') {
    const count=table.street===1?3:1;
    for(let index=0;index<count;index++)table.community.push(table.deck.pop());
  }else for(const seat of table.seats)if(!seat.folded)seat.cards.push(table.deck.pop());
  openPokerStreet(table,time);
}

function settlePokerSeat(table,seat,action,time) {
  if(action==='fold')seat.folded=true;
  table.remaining.delete(seat.id);
  if(action==='raise'){
    table.raised=true;
    table.remaining=new Set(table.seats.filter(candidate=>!candidate.folded&&candidate.id!==seat.id).map(candidate=>candidate.id));
  }
  const contenders=table.seats.filter(candidate=>!candidate.folded);
  if(contenders.length===1){
    finish(table,time,contenders,contenders[0].boss?'其余座位弃牌，Boss 获胜。':'其余座位弃牌，挑战成功！');
    return;
  }
  nextPokerActor(table,table.seats.indexOf(seat),time);
}

function pokerChoices(table) {
  return table.raised?['call','fold']:['check','raise','fold'];
}

function runBossPoker(table,seat,time){
  if(table.powerEnabled&&table.street===2&&!table.powerUsed){
    const old=seat.cards[0];
    if(bossCardRank(old)<=10){
      seat.cards[0]=table.deck.pop();
      table.deck.unshift(old);
      table.notice='Boss 已盲换一张暗牌，原牌回到牌堆底。';
    }else table.notice='Boss 保留了原牌，本局换牌机会结束。';
    table.powerUsed=true;
  }
  const rank=bestBossPokerRank([...seat.cards,...table.community]);
  const pair=seat.cards.length===2&&bossCardRank(seat.cards[0])===bossCardRank(seat.cards[1]);
  const strong=(rank?.[0]??0)>=1||pair;
  const action=table.raised?'call':strong?'raise':'check';
  settlePokerSeat(table,seat,action,time);
}

function followingSeat(table,seat,steps=1){
  return table.seats[(table.seats.indexOf(seat)+steps)%table.seats.length];
}

function beginLandlord(table,state,time){
  table.deck=makeLandlordDeck(state.random);
  for(let index=0;index<17;index++)for(const seat of table.seats)seat.cards.push(table.deck.pop());
  const landlord=table.seats.at(-1);
  table.bottom=table.deck.splice(0);
  landlord.cards.push(...table.bottom);
  for(const seat of table.seats)sortLandlordHand(seat.cards);
  table.lastPlay=null;
  table.passes=0;
  setTurn(table,landlord,time);
}

function playLandlord(table,seat,cards,time){
  if(cards===null){
    if(!table.lastPlay)return '本轮由你领出，请先出牌。';
    table.passes++;
    if(table.passes===2){
      table.lastPlay=null;
      table.passes=0;
    }
  }else{
    const play=classifyBossLandlord(cards);
    if(!beatsBossLandlord(play,table.lastPlay?.play))return '牌型不符，或无法压过上一手牌。';
    const selected=new Set(cards);
    seat.cards=seat.cards.filter(card=>!selected.has(card));
    table.lastPlay={id:seat.id,cards,play};
    table.passes=0;
    if(!seat.cards.length){
      const winners=seat.boss?[seat]:liveHumans(table);
      finish(table,time,winners,seat.boss?'Boss 先出完手牌，地主获胜。':'农民队先出完手牌，挑战成功！');
      return null;
    }
  }
  setTurn(table,followingSeat(table,seat),time);
  return null;
}

function runLandlordBot(table,seat,time,random){
  let peek;
  if(seat.boss&&table.powerEnabled&&!table.powerUsed){
    const close=liveHumans(table).find(player=>player.cards.length<=5);
    if(close){
      peek=landlordCardRank(close.cards[Math.floor(random()*close.cards.length)]);
      table.powerUsed=true;
      table.notice='Boss 发动窥牌，偷看了一张农民的手牌。';
    }
  }
  const play=chooseBossLandlord(seat.cards,table.lastPlay?.play,peek);
  playLandlord(table,seat,play,time);
}

function drawMahjong(table,seat,time){
  if(!table.deck.length){
    finish(table,time,[],'牌墙已空，本局流局。');
    return;
  }
  const top=table.deck.pop();
  let picked=top;
  if(seat.boss&&table.powerEnabled&&!table.powerUsed&&table.deck.length>0&&table.deck.length<65){
    const second=table.deck.pop();
    const keepTop=isBossMahjongWin([...seat.cards,top])||isBossMahjongWin([...seat.cards,second])||
      bossMahjongShape([...seat.cards,top])>=bossMahjongShape([...seat.cards,second]);
    picked=keepTop?top:second;
    table.deck.unshift(keepTop?second:top);
    table.powerUsed=true;
    table.notice='Boss 发动探牌，从下一张与第二张之间选了一张。';
  }
  seat.cards.push(picked);
  seat.cards.sort((a,b)=>a-b);
  table.claiming=false;
  setTurn(table,seat,time);
}

function beginMahjong(table,state,time){
  table.deck=makeMahjongDeck(state.random);
  for(const seat of table.seats)seat.discards=[];
  for(let round=0;round<13;round++)for(const seat of table.seats)seat.cards.push(table.deck.pop());
  for(const seat of table.seats)seat.cards.sort((a,b)=>a-b);
  table.lastTile=null;
  table.claims=[];
  drawMahjong(table,table.seats[0],time);
}

function advanceMahjongClaim(table,time){
  const claimant=table.claims.shift();
  if(claimant){
    table.claiming=true;
    setTurn(table,claimant,time);
  }else{
    const discarder=table.seats.find(seat=>seat.id===table.lastTile.id);
    drawMahjong(table,followingSeat(table,discarder),time);
  }
}

function playMahjong(table,seat,action,index,time){
  if(action==='win'){
    const method=table.claiming?'点炮':'自摸';
    if(table.claiming)seat.cards.push(table.lastTile.card);
    finish(table,time,[seat],`${seat.boss?'Boss':'游客'}${method}胡牌。`,{method});
  }else if(action==='pass')advanceMahjongClaim(table,time);
  else{
    if(!Number.isInteger(index)||index<0||index>=seat.cards.length)return '请选择手牌中要打出的一张。';
    const [card]=seat.cards.splice(index,1);
    seat.discards.push(card);
    table.lastTile={id:seat.id,card};
    table.claims=[1,2,3].map(step=>followingSeat(table,seat,step)).filter(candidate=>isBossMahjongWin([...candidate.cards,card]));
    advanceMahjongClaim(table,time);
  }
  return null;
}

function runMahjongBot(table,seat,time){
  if(table.claiming||isBossMahjongWin(seat.cards)){
    playMahjong(table,seat,'win',undefined,time);
    return;
  }
  let preferred=0,shape=-Infinity;
  for(let index=0;index<seat.cards.length;index++){
    const candidate=bossMahjongShape(seat.cards.filter((_,position)=>position!==index));
    if(candidate>shape){shape=candidate;preferred=index;}
  }
  playMahjong(table,seat,'discard',preferred,time);
}

function begin(table,state,time) {
  table.seats.push(newSeat(PARK_BOSS_HOST_ID,true));
  table.status='playing';
  table.notice='人数已齐，挑战开始。每名游客已支付 100 游园币。';
  table.powerUsed=false;
  table.powerEnabled=state.random()<.5;
  if(table.id==='landlord')return beginLandlord(table,state,time);
  if(table.id==='mahjong')return beginMahjong(table,state,time);
  if(table.id==='gomoku'){
    table.board=Array.from({length:BOARD_SIZE},()=>Array(BOARD_SIZE).fill(0));
    table.placed=0;
    setTurn(table,table.seats[0],time);
    return;
  }
  table.deck=createBossDeck(state.random);
  for(let round=0;round<2;round++)for(const seat of table.seats)seat.cards.push(table.deck.pop());
  if(table.id==='blackjack'){
    for(const seat of table.seats)if(!seat.boss)seat.done=naturalBlackjack(seat);
    advanceBlackjackTurn(table,time);
  }else{
    table.community=[];
    table.street=0;
    openPokerStreet(table,time);
  }
}

function choices(table,seat){
  if(table.status!=='playing'||table.turnId!==seat.id||seat.left)return [];
  if(table.id==='gomoku')return ['place'];
  if(table.id==='blackjack')return ['hit','stand'];
  if(table.id==='landlord')return table.lastPlay?['play','pass']:['play'];
  if(table.id==='mahjong'){
    if(table.claiming)return ['win','pass'];
    return isBossMahjongWin(seat.cards)?['discard','win']:['discard'];
  }
  return pokerChoices(table);
}

export function parkBossAction(state,playerId,message,{time,charge}={}) {
  if(!playerId||playerId===PARK_BOSS_HOST_ID||!message||!Number.isFinite(time))return {ok:false,error:'无效的挑战请求。'};
  const table=activeTable(state,playerId);
  const action=message.action;
  if(action==='join'){
    if(table)return {ok:false,error:'请先离开你当前的牌桌。'};
    const game=PARK_BOSS_GAMES.find(item=>item.id===message.gameId);
    if(!game?.available)return {ok:false,error:'这张牌桌暂未开放。'};
    let target=state.tables.get(game.id);
    if(target&&target.status!=='waiting')return {ok:false,error:'这张牌桌正在对局，请稍等。'};
    if(!target){
      target={id:game.id,status:'waiting',seats:[],notice:'等候其他游客，人数齐后自动开局。',turnId:null,deadline:time+WAIT_SECONDS};
      state.tables.set(game.id,target);
    }
    target.seats.push(newSeat(playerId));
    if(target.seats.length===game.players){
      const payment=charge?.(target.seats.map(seat=>seat.id),PARK_BOSS_ENTRY_FEE);
      if(!payment){
        target.seats.pop();
        if(!target.seats.length)state.tables.delete(game.id);
        return {ok:false,error:'有游客的游园币不足 100，本局未扣费。'};
      }
      target.settle=payment.settle;
      begin(target,state,time);
    }
    return {ok:true};
  }
  if(!table)return {ok:false,error:'你还没有加入牌桌。'};
  if(action==='leave'){
    removeParkBossPlayer(state,playerId,time);
    return {ok:true};
  }
  const seat=table.seats.find(item=>item.id===playerId);
  if(!choices(table,seat).includes(action))return {ok:false,error:'现在无法执行这个牌桌动作。'};
  if(table.id==='gomoku'){
    const error=placeGomoku(table,seat,message,time);
    return error?{ok:false,error}:{ok:true};
  }
  if(table.id==='landlord'){
    const selected=message.cards;
    if(action==='play'&&(!Array.isArray(selected)||selected.length===0||selected.length>seat.cards.length||new Set(selected).size!==selected.length||selected.some(index=>!Number.isInteger(index)||index<0||index>=seat.cards.length))){
      return {ok:false,error:'请从手牌里选择要打出的牌。'};
    }
    const error=playLandlord(table,seat,action==='pass'?null:selected.map(index=>seat.cards[index]),time);
    return error?{ok:false,error}:{ok:true};
  }
  if(table.id==='mahjong'){
    const error=playMahjong(table,seat,action,message.index,time);
    return error?{ok:false,error}:{ok:true};
  }
  if(table.id==='blackjack')playBlackjack(table,seat,action,time);
  else if(PLAYING_POKER.has(table.id))settlePokerSeat(table,seat,action,time);
  return {ok:true};
}

export function removeParkBossPlayer(state,playerId,time) {
  const table=activeTable(state,playerId);
  if(!table)return;
  const seat=table.seats.find(item=>item.id===playerId);
  if(table.status==='playing')table.settle?.([{id:seat.id,outcome:'forfeit'}]);
  if(table.status==='waiting')table.seats=table.seats.filter(item=>item!==seat);
  else seat.left=true;
  if(!liveHumans(table).length){
    state.tables.delete(table.id);
    return;
  }
  if(table.status!=='playing')return;
  if(table.id==='landlord'||table.id==='mahjong'){
    if(table.turnId===seat.id)setTurn(table,seat,time);
    return;
  }
  if(table.id==='blackjack'){
    seat.done=true;
    if(table.turnId===seat.id)advanceBlackjackTurn(table,time);
    return;
  }
  if(PLAYING_POKER.has(table.id)){
    const isTurn=table.turnId===seat.id;
    seat.folded=true;
    table.remaining.delete(seat.id);
    if(isTurn)settlePokerSeat(table,seat,'fold',time);
  }
}

export function advanceParkBoss(state,{time}={}) {
  if(!Number.isFinite(time))return;
  for(const table of state.tables.values()){
    if(time<table.deadline)continue;
    if(table.status!=='playing'){
      state.tables.delete(table.id);
      continue;
    }
    const seat=table.seats.find(item=>item.id===table.turnId);
    if(table.id==='landlord')runLandlordBot(table,seat,time,state.random);
    else if(table.id==='mahjong')runMahjongBot(table,seat,time);
    else if(table.id==='gomoku'){
      if(seat.boss)runBossGomoku(table,seat,time);
      else finish(table,time,[table.seats.at(-1)],'黑方落子超时，Boss 获胜。');
    }else if(table.id==='blackjack'){
      if(seat.boss)bossBlackjack(table,seat,time);
      else playBlackjack(table,seat,'stand',time);
    }else if(seat.boss)runBossPoker(table,seat,time);
    else settlePokerSeat(table,seat,table.raised?'fold':'check',time);
  }
}

function visibleCards(table,seat,viewerId) {
  if(table.status==='waiting'||table.id==='gomoku')return undefined;
  if(table.id==='blackjack'){
    if(seat.id===viewerId||table.status==='finished'||seat.boss&&table.revealDealer)return seat.cards.map(bossCardLabel);
    return seat.cards.map((card,index)=>seat.boss&&index===0?bossCardLabel(card):'背面');
  }
  if(table.id==='landlord'||table.id==='mahjong'){
    const label=table.id==='landlord'?landlordCardLabel:bossTileLabel;
    if(seat.id===viewerId||table.status==='finished')return seat.cards.map(label);
    return seat.cards.map(()=>'背面');
  }
  if(seat.id===viewerId||table.showdown&&!seat.folded)return seat.cards.map(bossCardLabel);
  return seat.cards.map((card,index)=>table.id==='stud'&&index>0?bossCardLabel(card):'背面');
}

function publicPowerCue(table){
  if(table.status!=='playing')return null;
  if(!table.powerEnabled)return '普通局 · 本局 Boss 按常规规则行动。';
  if(table.powerUsed)return '本局的 Boss 技能机会已用完。';
  switch(table.id){
    case 'gomoku':
      return table.mark?`星位预告 · 第 ${table.mark.row+1} 行、第 ${table.mark.col+1} 列。黑方现在落在标记处即可封住双落。`:'星位双落 · 第三手白棋起，Boss 会提前一回合标出额外棋位。';
    case 'blackjack':
      return '庄家探牌 · 游客全部停牌后，庄家在 11 点及以下可从接下来的两张牌中选一次。';
    case 'landlord': {
      const seat=table.seats.findIndex(seat=>!seat.boss&&!seat.left&&seat.cards.length<=5);
      return seat<0?'窥牌 · 有农民剩五张或更少时，地主将在自己的回合看其一张随机手牌。':
        `窥牌预告 · 地主下回合要看 ${seat+1} 号游客的一张随机手牌。`;
    }
    case 'mahjong':
      return table.deck.length>70?'探牌 · 余牌降至 65 张时，Boss 有一次二选一摸牌机会。':
        '探牌预告 · 余牌 65 张及以下时 Boss 可择牌一次；额外探到的牌不能直接自摸。';
    default:
      return table.street<1?'盲换 · 第三轮下注时，Boss 可盲换第一张暗牌一次。':
        '盲换预告 · 第三轮下注时，Boss 会换掉点数在 10 及以下的第一张暗牌，新牌好坏都要留下。';
  }
}

export function publicParkBoss(state,viewerId,time) {
  const table=activeTable(state,viewerId);
  const gameStatus=game=>{
    const occupant=state.tables.get(game.id);
    return {...game,status:occupant?.status??'open',seated:occupant?liveHumans(occupant).length:0};
  };
  const result={entryFee:PARK_BOSS_ENTRY_FEE,games:PARK_BOSS_GAMES.map(gameStatus),table:null};
  if(!table)return result;
  const seat=table.seats.find(item=>item.id===viewerId);
  result.table={
    id:table.id,status:table.status,turnId:table.turnId,notice:table.notice,
    availableActions:choices(table,seat),powerUsed:!!table.powerUsed,powerCue:publicPowerCue(table),
    ...(table.mark&&table.status==='playing'?{powerMark:{...table.mark}}:{}),
    deadline:table.deadline,remaining:Math.max(0,table.deadline-time),result:table.result?structuredClone(table.result):null,
    seats:table.seats.map(item=>({id:item.id,boss:item.boss,left:item.left,folded:item.folded,done:item.done,count:item.cards.length,cards:visibleCards(table,item,viewerId)})),
    ...(table.board?{board:table.board.map(row=>row.slice()),lastMove:table.lastMove?{...table.lastMove}:null}:{}),
    ...(table.community?{community:table.community.map(bossCardLabel),street:table.street}:{}),
    ...(table.id==='blackjack'&&seat.cards.length?{total:blackjackTotal(seat.cards)}:{}),
    ...(table.id==='landlord'&&table.bottom?{bottom:table.bottom.map(landlordCardLabel),lastPlay:table.lastPlay?{id:table.lastPlay.id,cards:table.lastPlay.cards.map(landlordCardLabel),type:table.lastPlay.play.label}:null}:{}),
    ...(table.id==='mahjong'&&table.deck?{discards:table.seats.map(item=>({id:item.id,cards:item.discards.map(bossTileLabel)})),lastTile:table.lastTile?{id:table.lastTile.id,card:bossTileLabel(table.lastTile.card)}:null,tilesLeft:table.deck.length,claiming:table.claiming}:{}),
  };
  return result;
}
