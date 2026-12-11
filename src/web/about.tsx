const rules = [
  [
    'The deal',
    '发牌',
    'Shuffle two complete decks, including their jokers. Deal all 108 cards, one at a time, so each seat has 27. Seats act in order 0, 1, 2, 3. Your partner sits opposite. Both teams start at level 2, and a random seat opens the first hand. After that, play at the updated level of the team that finished first.',
    '两副牌共108张，含四张王，依次发完，每人27张。座位按0、1、2、3轮流行动，对面是队友。双方都从2开始打，首局随机先出。以后每局打上局头游一方升级后的级别。',
  ],
  [
    'Ranks and wild hearts',
    '牌点与逢人配',
    'Singles, pairs, triples, full houses and rank bombs use this order from low to high: 2 through ace, the current level, small joker, big joker. Lift the level cards out of their normal place. When playing at 8, an 8 beats an ace. Suits have equal value. The two hearts at the hand level are wild hearts. Play either or both as themselves or as any non-joker rank and suit. At level 5, a heart 5 and a 9 can make a pair of 9s. Use the highest reading on a lead. On a reply, match the top combination or beat it with a bomb.',
    '单张、对子、三张、三带二及同点炸弹按2至A、级牌、小王、大王排序。级牌离开原位，例如打8时8大于A。花色不分大小。两张红桃级牌叫逢人配，可以按本牌使用，也可同时或分别代替王以外的任何点数和花色。打5时，红桃5配一张9可以当对9。首出按最高组合解释，跟牌时按对应牌型解释，也可以用炸弹压过。',
  ],
  [
    'Matching plays',
    '普通牌型',
    'Lead one card, two of a rank, three of a rank, or a full house (three of one rank and two of another). Compare full houses by the triple. Jokers may be singles, identical pairs, or the four jokers together. A mixed joker pair is illegal. Follow with the same shape and number of cards at a strictly higher rank, or pass.',
    '首出可选单张、对子、三张或三带二（三张同点加另一点数的一对），三带二比三张的点数。王只能单出、两张相同的王作对，或四王一起出。大小王不能配对。跟牌须牌型和张数相同且点数更大，也可过牌。',
  ],
  [
    'Runs',
    '连续牌型',
    'A straight uses five consecutive ranks in multiple suits. Three consecutive pairs and two consecutive triples are six-card runs. Compare the highest rank. Level cards keep their printed rank in runs. An ace goes low or high: A2345 to 10JQKA, AA2233 to QQKKAA, and AAA222 to KKKAAA. Never wrap from king through ace to 2.',
    '顺子是五个连续点数且花色不同一；三连对和两连三各六张。比连续组合的最高点，级牌按原点数算。A可在最小或最大端：顺子从A2345到10JQKA，三连对从AA2233到QQKKAA，两连三从AAA222到KKKAAA。不能跨越K、A再接2。',
  ],
  [
    'Bombs',
    '炸弹',
    'Bombs beat ordinary plays. A rank bomb has four to ten cards of one rank, including any wilds. More cards win, then higher rank breaks a size tie. A straight flush is a five-card straight of one suit: it beats every four- or five-card bomb and loses to every bomb of six or more. Compare straight flushes by high card. The four jokers beat everything.',
    '炸弹压过普通牌型。同点炸弹由四到十张相同点数的牌组成，可含逢人配。张数多者胜，张数相同比点数。同花顺是五张同花色顺子，大于四张和五张炸弹，小于六张及以上炸弹；同花顺之间比最高点。四大天王由两大王和两小王组成，最大。',
  ],
  [
    'Taking the lead',
    '领出与接风',
    'The leader must play. Continue around the table, skipping empty hands. After a play, if every other active seat passes once, the last player to play leads a fresh trick. If that player has gone out, their partner leads. Players place in the order they empty their hands. Once both partners are out, the hand ends immediately. Assign remaining places in turn order starting after the seat that just finished.',
    '领出不能过，轮到没牌的人就跳过。一次出牌后，其余有牌者都过一次，最后出牌者重新领出。若其已出完，则由对家接风。出完的先后决定名次。一方两人都出完，本局立刻结束，从刚出完者的下家开始，依次排定余下名次。',
  ],
  [
    'Tribute and return tribute',
    '进贡与还贡',
    'Every deal after the first starts with tribute. If first and second were opponents, fourth gives first their highest card, excluding wild hearts. Choose among tied cards. The giver leads. If partners finished first and second, both losers give. The higher gift goes to first, the lower to second, and the higher giver leads. On a tie, the giver next after first gives to first and leads. If the giver or givers together hold both big jokers, refuse tribute and first leads instead.',
    '除首局外，发牌后先处理进贡。如果头游与二游不是队友，末游向头游进贡除逢人配外最大的牌，同点任选，末游先出。若头游二游同队，另两人都进贡，大牌给头游，小牌给二游，进大牌者先出。同点时头游下家给头游并先出。进贡方合计持两张大王可抗贡，不交换，由头游先出。',
  ],
  [
    'Returning a card',
    '还牌选择',
    'Each recipient returns one card to the person who gave to them. Pick any printed 2 through 10, even if it is a level card. With none, return a lowest card by the current rank order. For example, after receiving a big joker, you can return a 9 of clubs.',
    '收到贡牌的人各还给原进贡者一张牌，可任选牌面2至10，包括级牌。若没有，则按本局牌力还最小的一张。例如收到大王后可还梅花9。',
  ],
  [
    'Levels and victory',
    '升级与获胜',
    'Only the first finisher’s team advances. Gain three levels for a partner in second, two for third, one for fourth. Stop at ace: a three-level gain from queen reaches ace. Reaching ace does not end the match. To win, play a hand at ace while your team is at ace, finish first and have your partner finish second or third. First and fourth at ace stay at ace and try again, with unlimited attempts.',
    '只有头游一方升级。对家二游升三级，三游升两级，末游升一级，最高到A，例如从Q升三级到A。升到A后还要过A：本方已到A且本局打A，拿头游并且对家是二游或三游才赢得比赛。若对家末游则留在A，尝试次数不限。',
  ],
]
export function About({ zh }: { zh: boolean }) {
  return (
    <main className="guide">
      <h1>{zh ? '关于掼蛋' : 'About Guandan'}</h1>
      <section>
        <h2>{zh ? '什么是掼蛋' : 'What is Guandan'}</h2>
        <p>
          {zh
            ? '掼蛋是四人两队的纸牌游戏。你和对面的队友一起出完手牌，逐级打到A。'
            : 'Guandan is a four-player climbing card game. You and the player across the table work together to shed your cards and climb from 2 to ace.'}
        </p>
      </section>
      <section>
        <h2>{zh ? '玩法' : 'How to play'}</h2>
        <p>
          {zh
            ? '在首页开桌，轮到你时点选手牌并按出牌。跟牌时可以过，或按提示选一组合法牌。进贡或还贡时选择一张可用牌，再按出牌。'
            : 'Start a table from the home page. On your turn, select cards and press Play. Press Pass to sit out a reply, or Hint to select a legal play if one is available. To give or return tribute, select an eligible card and press Play.'}
        </p>
      </section>
      <section>
        <h2>{zh ? '规则' : 'The rules'}</h2>
        {rules.map(([en, cn, body, translation]) => (
          <div key={en}>
            <h3>{zh ? cn : en}</h3>
            <p>{zh ? translation : body}</p>
          </div>
        ))}
      </section>
    </main>
  )
}
