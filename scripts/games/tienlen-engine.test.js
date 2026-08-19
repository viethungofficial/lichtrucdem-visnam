import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPlay,
  calculateScores,
  calculateScoreBreakdown,
  canBeat,
  createDeck,
  createGame,
  playCards,
  passTurn,
  scoreRanks,
  timeoutTurn,
  publicGame,
  hasDragonStraight,
} from './tienlen-engine.js';

test('nhận diện các bộ bài hợp lệ', () => {
  assert.equal(classifyPlay(['7S']).type, 'single');
  assert.equal(classifyPlay(['9S', '9H']).type, 'pair');
  assert.equal(classifyPlay(['11S', '11C', '11D']).type, 'triple');
  assert.equal(classifyPlay(['4S', '5H', '6D']).type, 'straight');
  assert.equal(classifyPlay(['7S', '7C', '7D', '7H']).type, 'fourKind');
  assert.equal(classifyPlay(['5S', '5H', '6S', '6H', '7S', '7H']).type, 'threePairs');
  assert.equal(classifyPlay(['13S', '14H', '15D']), null, 'Heo không nằm trong sảnh');
});

test('so bài thường và luật chặt', () => {
  assert.equal(canBeat(['8H'], ['8S']), true);
  assert.equal(canBeat(['9S', '9C'], ['8D', '8H']), true);
  assert.equal(canBeat(['4S', '5S', '6S'], ['3H', '4H', '5H']), true);
  assert.equal(canBeat(['5S', '5H', '6S', '6H', '7S', '7H'], ['15H']), true);
  assert.equal(canBeat(['8S', '8C', '8D', '8H'], ['15H']), true);
  assert.equal(canBeat(['8S', '8C', '8D', '8H'], ['15S', '15H']), true, 'Tứ quý chặt được đôi Heo');
  assert.equal(canBeat(['8S', '8C', '9S', '9C', '10S', '10C', '11S', '11C'], ['15S', '15H']), true);
});

test('ván đầu bắt buộc đánh 3 Bích', () => {
  const deck = createDeck();
  const game = createGame(['a', 'b'], { deck });
  const owner = game.order.find((uid) => game.hands[uid].includes('3S'));
  assert.throws(() => playCards(game, owner, [game.hands[owner].find((card) => card !== '3S')]), /3 Bích/);
  assert.doesNotThrow(() => playCards(game, owner, ['3S']));
});

test('ván đầu 2-3 người không có 3 Bích thì đánh lá nhỏ nhất', () => {
  // Tạo bộ bài không có 3S trong 26 lá đầu
  const allCards = createDeck().filter((card) => card !== '3S');
  // Thêm 3S vào cuối
  const deck = [...allCards, '3S'];
  const game = createGame(['a', 'b'], { deck });
  assert.ok(game.turnUid, 'Phải có turnUid');
  assert.ok(game.requiredFirstCard, 'Phải có requiredFirstCard');
  assert.notEqual(game.requiredFirstCard, '3S');
  const starter = game.turnUid;
  const wrongCard = game.hands[starter].find((c) => c !== game.requiredFirstCard);
  if (wrongCard) {
    assert.throws(() => playCards(game, starter, [wrongCard]));
  }
  assert.doesNotThrow(() => playCards(game, starter, [game.requiredFirstCard]));
});

test('không cho phép về bằng Heo', () => {
  const game = createGame(['a', 'b'], { firstGame: false });
  game.turnUid = 'a';
  game.hands.a = ['15H'];
  game.hands.b = ['3S'];
  assert.throws(() => playCards(game, 'a', ['15H']), /Không được về bằng Heo/);
});

test('ván tiếp tục sau khi người đầu tiên hết bài', () => {
  const game = createGame(['a', 'b', 'c', 'd'], { firstGame: false });
  game.turnUid = 'a';
  game.hands.a = ['3S'];
  game.hands.b = ['4S'];
  game.hands.c = ['5S'];
  game.hands.d = ['6S'];
  const result = playCards(game, 'a', ['3S']);
  assert.equal(result.game.finishers[0], 'a');
  assert.equal(result.game.status, 'playing');
  assert.equal(result.game.turnUid, 'b');
});

test('cho phép về hết bằng một đôi thường và giữ tay bài rỗng', () => {
  const game = createGame(['a', 'b'], { firstGame: false });
  game.turnUid = 'a';
  game.hands.a = ['5S', '5H'];
  game.hands.b = ['6S', '7H'];
  const result = playCards(game, 'a', ['5S', '5H']);
  assert.deepEqual(result.game.hands.a, []);
  assert.equal(result.game.finishers[0], 'a');
  assert.equal(result.event.finishedRank, 1);
});

test('cho phép đánh sảnh thường để về hết bài', () => {
  const game = createGame(['a', 'b'], { firstGame: false });
  game.turnUid = 'a';
  game.hands.a = ['3S', '4H', '5D', '6C', '7S'];
  game.hands.b = ['8S', '9H'];
  const result = playCards(game, 'a', game.hands.a);
  assert.deepEqual(result.game.hands.a, []);
  assert.equal(result.game.finishers[0], 'a');
});

test('sảnh rồng 3-A được nhận diện và tới trắng ngay khi chia', () => {
  const dragon = Array.from({ length: 12 }, (_, index) => `${index + 3}S`).concat('15S');
  assert.equal(hasDragonStraight(dragon), true);
  const other = createDeck().filter((card) => !dragon.includes(card)).slice(0, 13);
  const deck = dragon.flatMap((card, index) => [card, other[index]]);
  const game = createGame(['a', 'b'], { deck, firstGame: false });
  assert.equal(game.status, 'finished');
  assert.equal(game.instantWin.type, 'dragonStraight');
  assert.equal(game.finishers[0], 'a');
});

test('bảng chi tiết điểm cộng trừ luôn cân bằng với tổng kết', () => {
  const game = createGame(['a', 'b'], { firstGame: false });
  game.status = 'finished';
  game.finishers = ['a', 'b'];
  game.events = [{ chopped: true, uid: 'a', victimUid: 'b', previousPlay: classifyPlay(['15S']) }];
  const rows = calculateScoreBreakdown(game, 10);
  const totals = rows.reduce((all, row) => ({ ...all, [row.uid]: Number(all[row.uid] || 0) + row.delta }), {});
  assert.deepEqual(totals, calculateScores(game, 10));
  assert.equal(Object.values(totals).reduce((sum, value) => sum + value, 0), 0);
});

test('bỏ lượt và trả quyền mở vòng đúng người', () => {
  const game = createGame(['a', 'b', 'c'], { firstGame: false });
  game.turnUid = 'a';
  game.hands.a = ['3S', '8S'];
  game.hands.b = ['4S'];
  game.hands.c = ['5S'];
  let state = playCards(game, 'a', ['3S']).game;
  state = passTurn(state, 'b').game;
  state = passTurn(state, 'c').game;
  assert.equal(state.turnUid, 'a');
  assert.equal(state.currentPlay, null);
});

test('tính điểm thứ hạng cân bằng', () => {
  const game = createGame(['a', 'b', 'c', 'd'], { firstGame: false });
  game.status = 'finished';
  game.finishers = ['c', 'a', 'd', 'b'];
  const scores = scoreRanks(game, 100);
  assert.deepEqual(scores, { c: 300, a: 100, d: -100, b: -300 });
  assert.equal(Object.values(scores).reduce((sum, value) => sum + value, 0), 0);
});

test('hết giờ tự bỏ lượt hoặc đánh lá nhỏ nhất', () => {
  const game = createGame(['a', 'b'], { firstGame: false });
  game.turnUid = 'a';
  game.hands.a = ['4S', '8H'];
  game.hands.b = ['5S', '9H'];
  let state = timeoutTurn(game, 'a').game;
  assert.deepEqual(state.currentPlay.cards, ['4S']);
  state = timeoutTurn(state, 'b').game;
  assert.equal(state.currentPlay, null);
  assert.equal(state.turnUid, 'a');
});

test('thưởng phạt cóng, thối Heo và chặt vẫn cân bằng', () => {
  const game = createGame(['a', 'b', 'c', 'd'], { firstGame: false });
  game.status = 'finished';
  game.finishers = ['a', 'b', 'c', 'd'];
  game.congUids = ['d'];
  game.hands.d = ['15H'];
  game.events = [{ chopped: true, uid: 'b', victimUid: 'c', previousPlay: classifyPlay(['15D']) }];
  const scores = calculateScores(game, 100);
  assert.equal(Object.values(scores).reduce((sum, value) => sum + value, 0), 0);
  assert.ok(scores.a > 300);
  assert.ok(scores.d < -300);
  assert.ok(scores.b > 100);
});

test('trạng thái công khai không làm lộ bài đối thủ', () => {
  const game = createGame(['a', 'b', 'c', 'd']);
  const publicState = publicGame(game);
  assert.equal('hands' in publicState, false);
  assert.deepEqual(Object.keys(publicState.handCounts), ['a', 'b', 'c', 'd']);
  const secretCard = game.hands.a.find((c) => c !== game.requiredFirstCard);
  assert.equal(JSON.stringify(publicState).includes(secretCard), false);
});

test('trạng thái công khai tương thích dữ liệu Firebase bị mất object rỗng', () => {
  const publicState = publicGame({
    id: 'legacy',
    status: 'playing',
    order: ['a', 'b'],
    hands: { a: ['3S'], b: ['4S'] },
  });
  assert.deepEqual(publicState.passed, {});
  assert.deepEqual(publicState.finishers, []);
  assert.deepEqual(publicState.playedCount, {});
  assert.equal(publicState.turnUid, '');
  assert.equal(publicState.lastEvent, null);
});
