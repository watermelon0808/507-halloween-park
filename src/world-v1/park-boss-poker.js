const SUITS = ['♠', '♥', '♣', '♦'];
const RANK_LABELS = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export function shuffleBossDeck(deck, random) {
  for (let index = deck.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [deck[index], deck[other]] = [deck[other], deck[index]];
  }
  return deck;
}

export function createBossDeck(random) {
  return shuffleBossDeck(Array.from({length: 52}, (_, card) => card), random);
}

export const bossCardRank = card => (card % 13) + 2;
export const bossCardLabel = card => `${RANK_LABELS[bossCardRank(card)]}${SUITS[Math.floor(card / 13)]}`;

export function blackjackTotal(cards) {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    const rank = bossCardRank(card);
    if (rank === 14) aces++;
    total += rank === 14 ? 11 : Math.min(rank, 10);
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

export function comparePokerRanks(left, right) {
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

function fiveCardRank(cards) {
  const ranks = cards.map(bossCardRank).sort((a, b) => b - a);
  const counts = new Map();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts].sort(([aRank, aSize], [bRank, bSize]) => bSize - aSize || bRank - aRank);
  const flush = cards.every(card => Math.floor(card / 13) === Math.floor(cards[0] / 13));
  const straight = counts.size === 5 && (ranks[0] - ranks[4] === 4 ? ranks[0] : ranks.join(',') === '14,5,4,3,2' ? 5 : 0);
  if (flush && straight) return [8, straight];
  if (groups[0][1] === 4) return [7, groups[0][0], groups[1][0]];
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, groups[0][0], groups[1][0]];
  if (flush) return [5, ...ranks];
  if (straight) return [4, straight];
  if (groups[0][1] === 3) return [3, ...groups.map(([rank]) => rank)];
  if (groups[0][1] === 2) return [groups[1][1] === 2 ? 2 : 1, ...groups.map(([rank]) => rank)];
  return [0, ...ranks];
}

export const BOSS_POKER_HANDS = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺'];

export function bestBossPokerRank(cards) {
  let best = null;
  for (let a = 0; a < cards.length - 4; a++) {
    for (let b = a + 1; b < cards.length - 3; b++) {
      for (let c = b + 1; c < cards.length - 2; c++) {
        for (let d = c + 1; d < cards.length - 1; d++) {
          for (let e = d + 1; e < cards.length; e++) {
            const rank = fiveCardRank([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || comparePokerRanks(rank, best) > 0) best = rank;
          }
        }
      }
    }
  }
  return best;
}
