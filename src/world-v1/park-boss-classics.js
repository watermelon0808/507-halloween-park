import {bossCardLabel, bossCardRank, shuffleBossDeck} from './park-boss-poker.js';

const TILE_NUMBERS = '一二三四五六七八九';
const TILE_SUITS = '万筒条';
const WINDS_AND_DRAGONS = '东南西北中发白';

export const bossTileLabel = tile => tile<27?`${TILE_NUMBERS[tile%9]}${TILE_SUITS[Math.floor(tile/9)]}`:WINDS_AND_DRAGONS[tile-27];
export const makeMahjongDeck = random => shuffleBossDeck(Array.from({length:136},(_,tile)=>tile>>2),random);
export const makeLandlordDeck = random => shuffleBossDeck(Array.from({length:54},(_,card)=>card),random);
export const landlordCardRank = card => card>=52?card-36:bossCardRank(card)===2?15:bossCardRank(card);
export const landlordCardLabel = card => card===52?'小王':card===53?'大王':bossCardLabel(card);
export const sortLandlordHand = cards => cards.sort((a,b)=>landlordCardRank(a)-landlordCardRank(b)||a-b);

function tileGroups(counts) {
  const first=counts.findIndex(count=>count>0);
  if(first===-1)return true;
  if(counts[first]>=3){
    counts[first]-=3;
    const result=tileGroups(counts);
    counts[first]+=3;
    if(result)return true;
  }
  if(first<27&&first%9<7&&counts[first+1]&&counts[first+2]){
    for(let next=first;next<=first+2;next++)counts[next]--;
    const result=tileGroups(counts);
    for(let next=first;next<=first+2;next++)counts[next]++;
    return result;
  }
  return false;
}

export function isBossMahjongWin(cards) {
  if(cards.length!==14)return false;
  const counts=Array(34).fill(0);
  for(const card of cards)counts[card]++;
  if(counts.every(count=>count%2===0))return true;
  for(let tile=0;tile<counts.length;tile++){
    if(counts[tile]<2)continue;
    counts[tile]-=2;
    const result=tileGroups(counts);
    counts[tile]+=2;
    if(result)return true;
  }
  return false;
}

export function bossMahjongShape(cards) {
  if(isBossMahjongWin(cards))return 1000;
  const counts=Array(34).fill(0);
  for(const card of cards)counts[card]++;
  return counts.reduce((score,count,tile)=>{
    if(count===0)return score;
    if(tile>=27)return score+(count>=2?count**2:-1);
    const pos=tile%9;
    const right=pos<8&&counts[tile+1]>0,left=pos>0&&counts[tile-1]>0;
    const gap=pos<7&&counts[tile+2]>0;
    return score+count**2+(left?2:0)+(right?2:0)+(gap?1:0)-(!left&&!right&&count===1?1:0);
  },0);
}

const LANDLORD_TYPES = {
  single:'单张', pair:'对子', triple:'三张', tripleSingle:'三带一', triplePair:'三带二',
  straight:'顺子', pairs:'连对', plane:'飞机', planeSingle:'飞机带单', planePair:'飞机带对',
  quadSingles:'四带二', quadPairs:'四带两对', bomb:'炸弹', rocket:'王炸',
};

function rankGroups(cards) {
  const groups=new Map();
  for(const card of cards){
    const rank=landlordCardRank(card);
    if(!groups.has(rank))groups.set(rank,[]);
    groups.get(rank).push(card);
  }
  return [...groups].sort(([a],[b])=>a-b);
}

function sequence(groups,min,amount) {
  return groups.length>=min&&groups.at(-1)[0]<=14&&groups.every(([rank,list],index)=>list.length===amount&&rank===groups[0][0]+index);
}

function planeWithWings(groups,size,wingSize){
  const width=size/(3+wingSize);
  if(!Number.isInteger(width)||width<2||width>5)return null;
  for(let start=3;start+width-1<=14;start++){
    const finish=start+width-1;
    const body=groups.filter(([rank])=>rank>=start&&rank<=finish);
    if(body.length!==width||body.some(([,pile])=>pile.length!==3))continue;
    const wings=groups.filter(([rank])=>rank<start||rank>finish);
    if(wingSize===1||wings.length===width&&wings.every(([,pile])=>pile.length===2))return finish;
  }
  return null;
}

export function classifyBossLandlord(cards) {
  if(!cards.length)return null;
  const groups=rankGroups(cards), high=groups.at(-1)[0], size=cards.length;
  const entry=(type,rank=high)=>({type,rank,size,label:LANDLORD_TYPES[type]});
  if(size===2&&groups[0][0]===16&&high===17)return entry('rocket');
  if(groups.length===1){
    const sameRank=['single','pair','triple','bomb'][size-1];
    if(sameRank)return entry(sameRank);
  }
  const trio=groups.find(([,pile])=>pile.length===3);
  if(trio&&groups.length===2&&(size===4||size===5))return entry(size===4?'tripleSingle':'triplePair',trio[0]);
  if(sequence(groups,5,1))return entry('straight');
  if(sequence(groups,3,2))return entry('pairs');
  if(sequence(groups,2,3))return entry('plane');
  const bodySingle=planeWithWings(groups,size,1);
  if(bodySingle!==null)return entry('planeSingle',bodySingle);
  const bodyPair=planeWithWings(groups,size,2);
  if(bodyPair!==null)return entry('planePair',bodyPair);
  const quad=groups.find(([,pile])=>pile.length===4);
  if(quad&&size===6)return entry('quadSingles',quad[0]);
  if(quad&&size===8&&groups.length===3&&groups.every(([,pile])=>pile.length===4||pile.length===2))return entry('quadPairs',quad[0]);
  return null;
}

export function beatsBossLandlord(play,previous) {
  if(!play)return false;
  if(!previous)return true;
  if(play.type==='rocket')return previous.type!=='rocket';
  if(previous.type==='rocket')return false;
  if(play.type==='bomb'&&previous.type!=='bomb')return true;
  return play.type===previous.type&&play.size===previous.size&&play.rank>previous.rank;
}

function landlordCandidates(cards) {
  const groups=rankGroups(cards),byRank=new Map(groups),candidates=[];
  const add=cards=>{if(cards.length)candidates.push(cards);};
  for(const [rank,pile] of groups){
    for(let size=1;size<=pile.length;size++)add(pile.slice(0,size));
    const other=groups.filter(([value])=>value!==rank);
    if(pile.length>=3)for(const [,wing] of other){
      add([...pile.slice(0,3),wing[0]]);
      if(wing.length>=2)add([...pile.slice(0,3),...wing.slice(0,2)]);
    }
    if(pile.length===4){
      const singles=other.flatMap(([,pile])=>pile);
      if(singles.length>=2)add([...pile,...singles.slice(0,2)]);
      const pairs=other.filter(([,pile])=>pile.length>=2).slice(0,2);
      if(pairs.length===2)add([...pile,...pairs.flatMap(([,pile])=>pile.slice(0,2))]);
    }
    if(rank>14)continue;
    for(const [amount,min] of [[1,5],[2,3],[3,2]]){
      const body=[];
      for(let next=rank;next<=14&&(byRank.get(next)?.length??0)>=amount;next++){
        body.push(...byRank.get(next).slice(0,amount));
        const width=next-rank+1;
        if(width<min)continue;
        add(body.slice());
        if(amount!==3)continue;
        const wings=other.filter(([value])=>value<rank||value>next);
        const singles=wings.flatMap(([,pile])=>pile);
        if(singles.length>=width)add([...body,...singles.slice(0,width)]);
        const pairs=wings.filter(([,pile])=>pile.length>=2).slice(0,width);
        if(pairs.length===width)add([...body,...pairs.flatMap(([,pile])=>pile.slice(0,2))]);
      }
    }
  }
  if(byRank.has(16)&&byRank.has(17))add([52,53]);
  return candidates;
}

export function chooseBossLandlord(cards,previous,peekRank) {
  const legal=landlordCandidates(cards).map(cards=>({cards,play:classifyBossLandlord(cards)}))
    .filter(({play})=>beatsBossLandlord(play,previous));
  if(!legal.length)return null;
  const winning=legal.find(candidate=>candidate.cards.length===cards.length);
  if(winning)return winning.cards;
  const value=({play})=>{
    if(peekRank&&play.type==='single'&&play.rank>peekRank&&peekRank<16)return -10;
    if(play.type==='rocket'||play.type==='bomb')return 1000+play.rank;
    return (previous?0:-play.size*16)+play.rank;
  };
  legal.sort((a,b)=>value(a)-value(b));
  return legal[0].cards;
}
