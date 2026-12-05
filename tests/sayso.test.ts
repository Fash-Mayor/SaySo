import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { WebSocket, WebSocketServer } from 'ws';
import { getServerDeck } from '../server/deckRegistry.ts';
import { validateDeck } from '../server/deck.ts';
import {
  assignRepresentatives,
  createRoom,
  createTeam,
  disbandTeam,
  endMatch,
  expireTurn,
  GameError,
  joinRoom,
  joinTeam,
  leaveTeam,
  markWord,
  projectRoomStateForPlayer,
  reassignCaptain,
  selectMode,
  setTeamLocked,
  startTurn,
  TURN_DURATION_MS,
} from '../server/engine.ts';
import { SaysoRoomManager } from '../server/roomManager.ts';
import { TEAM_PALETTE } from '../shared/palette.ts';
import type { ClientMessage, ServerMessage } from '../shared/types.ts';

test('deck validator reports malformed cards clearly without crashing and starter deck is 100% valid', () => {
  const starter = getServerDeck();
  assert.equal(starter.issues.length, 0, `Starter deck has issues: ${JSON.stringify(starter.issues)}`);
  assert.ok(starter.byMode.forbidden.length >= 20);
  assert.ok(starter.byMode.opposites.length >= 15);
  assert.ok(starter.byMode.clues.length >= 15);

  const malformed = validateDeck([
    {
      id: 'ok-1',
      category: 'Food',
      mode: 'forbidden',
      saysoWord: 'SUYA',
      forbiddenWords: ['Meat', 'Yaji'],
    },
    {
      id: 'ok-1', // duplicate ID
      category: 'Food',
      mode: 'forbidden',
      saysoWord: 'MASA',
      forbiddenWords: ['Rice'],
    },
    {
      id: 'bad-forb',
      category: 'Food',
      mode: 'forbidden',
      saysoWord: 'PUFF-PUFF',
      forbiddenWords: [], // empty
    },
    {
      id: 'bad-clues',
      category: 'Everyday',
      mode: 'clues',
      targetWord: 'DANFO',
      clueCards: [{ saysoWord: 'Only one clue', forbiddenWords: ['Bus'] }], // < 2 clues
    },
    {
      id: 'bad-mode',
      category: 'Test',
      mode: 'charades',
    },
  ]);

  assert.equal(malformed.cards.length, 1);
  assert.equal(malformed.issues.length, 4);
  assert.match(malformed.issues[0].message, /Duplicate card id/);
  assert.match(malformed.issues[1].message, /non-empty array/);
  assert.match(malformed.issues[2].message, /at least 2 entries/);
  assert.match(malformed.issues[3].message, /Invalid mode/);
});

test('lobby flow: neutral GM, unlimited teams, colour repeat after all 10 used, and 1-player locking', () => {
  const deck = getServerDeck();
  const { room, gm } = createRoom('NAIJA', 'Tunde', deck);

  // Neutral GM cannot create or join teams
  assert.throws(
    () => createTeam(room, gm.id, 'GM Squad', TEAM_PALETTE[0].id),
    (err: unknown) => err instanceof GameError && err.code === 'GM_NEUTRAL',
  );

  // Create 10 teams using all 10 unique colours
  const captains = Array.from({ length: 11 }, (_, idx) => joinRoom(room, `Captain_${idx + 1}`));
  for (let i = 0; i < 10; i++) {
    const team = createTeam(room, captains[i].id, `Team ${i + 1}`, TEAM_PALETTE[i].id);
    // Lock with just 1 member (confirmed rule: no minimum team size)
    setTeamLocked(room, captains[i].id, team.id, true);
    assert.equal(team.locked, true);
  }

  // While colours were unused, reusing a colour fails; now that all 10 are used, 11th team MAY repeat colour with unique name
  const team11 = createTeam(room, captains[10].id, 'Team 11 Repeat', TEAM_PALETTE[0].id);
  assert.equal(team11.colorId, TEAM_PALETTE[0].id);
  assert.equal(Object.keys(room.teams).length, 11);

  // Duplicate team name still rejected
  const extra = joinRoom(room, 'Ada');
  assert.throws(
    () => createTeam(room, extra.id, 'team 11 repeat', TEAM_PALETTE[1].id),
    (err: unknown) => err instanceof GameError && err.code === 'TEAM_NAME_TAKEN',
  );
});

test('captain departure after locking auto-promotes next teammate; GM can reassign captain or disband', () => {
  const deck = getServerDeck();
  const { room, gm } = createRoom('LAGOS', 'Ref', deck);
  const cap = joinRoom(room, 'Chinedu');
  const mate1 = joinRoom(room, 'Amina');
  const mate2 = joinRoom(room, 'Seyi');

  const team = createTeam(room, cap.id, 'Eko Stars', TEAM_PALETTE[0].id);
  joinTeam(room, mate1.id, team.id);
  joinTeam(room, mate2.id, team.id);
  setTeamLocked(room, cap.id, team.id, true);

  // Captain leaves after locking -> Amina auto-promoted, team stays intact & locked
  leaveTeam(room, cap.id);
  assert.equal(room.teams[team.id].captainId, mate1.id);
  assert.equal(room.teams[team.id].locked, true);

  // GM reassigns captain to Seyi
  reassignCaptain(room, gm.id, team.id, mate2.id);
  assert.equal(room.teams[team.id].captainId, mate2.id);

  // GM disbands team
  disbandTeam(room, gm.id, team.id);
  assert.equal(room.teams[team.id], undefined);
  assert.equal(room.players[mate1.id].teamId, null);
  assert.equal(room.players[mate2.id].teamId, null);
});

test('scoring (+1 correct, 0 wrong/skip, -1 failed/skip), non-repeating deck, and authoritative 100s expiry', () => {
  const deck = getServerDeck();
  const t0 = 1_000_000;
  const { room, gm } = createRoom('ENUGU', 'Ref', deck, t0);
  const p1 = joinRoom(room, 'Ngozi', t0);
  const p2 = joinRoom(room, 'Bola', t0);
  const team = createTeam(room, p1.id, 'Coal City', TEAM_PALETTE[1].id, t0);
  joinTeam(room, p2.id, team.id, t0);
  setTeamLocked(room, p1.id, team.id, true, t0);
  assignRepresentatives(room, p1.id, team.id, [p1.id], deck, t0);

  const turn = startTurn(room, gm.id, team.id, deck, 'forbidden', t0);
  const seenIds = new Set<string>([turn.currentCard.id]);

  // Correct (+1), Wrong (0, skip), Failed (-1, skip), Correct (+1) => total +1
  const r1 = markWord(room, gm.id, 'correct', deck, t0 + 10_000);
  assert.equal(r1.pointsDelta, 1);
  assert.equal(r1.turnScoreDelta, 1);
  seenIds.add(room.activeTurn!.currentCard.id);

  const r2 = markWord(room, gm.id, 'wrong', deck, t0 + 20_000);
  assert.equal(r2.pointsDelta, 0);
  assert.equal(r2.turnScoreDelta, 1);
  seenIds.add(room.activeTurn!.currentCard.id);

  const r3 = markWord(room, gm.id, 'failed', deck, t0 + 30_000);
  assert.equal(r3.pointsDelta, -1);
  assert.equal(r3.turnScoreDelta, 0);
  seenIds.add(room.activeTurn!.currentCard.id);

  const r4 = markWord(room, gm.id, 'correct', deck, t0 + 40_000);
  assert.equal(r4.pointsDelta, 1);
  assert.equal(r4.turnScoreDelta, 1);
  seenIds.add(room.activeTurn!.currentCard.id);

  // All 5 drawn cards were distinct (non-repeating)
  assert.equal(seenIds.size, 5);

  // Late mark at exact 100s expiry is rejected and expires turn to reveal
  const late = markWord(room, gm.id, 'correct', deck, t0 + TURN_DURATION_MS);
  assert.equal(late.expired, true);
  assert.equal(room.phase, 'reveal');
  assert.equal(room.teams[team.id].score, 1);
  assert.equal(room.lastReveal?.playedWords.length, 4);

  // GM ends match
  endMatch(room, gm.id, t0 + TURN_DURATION_MS + 1000);
  assert.equal(room.phase, 'ended');
});

test('ironclad anti-leak visibility across Forbidden Words, Opposites, and Clues', () => {
  const deck = getServerDeck();
  const { room, gm } = createRoom('KANOO', 'Referee', deck);

  const rep1 = joinRoom(room, 'Ibrahim');
  const rep2 = joinRoom(room, 'Zainab');
  const mate = joinRoom(room, 'Yusuf');
  const rival = joinRoom(room, 'Kemi');

  const teamA = createTeam(room, rep1.id, 'Kano Lions', TEAM_PALETTE[0].id);
  joinTeam(room, rep2.id, teamA.id);
  joinTeam(room, mate.id, teamA.id);
  setTeamLocked(room, rep1.id, teamA.id, true);

  const teamB = createTeam(room, rival.id, 'Ibadan Royals', TEAM_PALETTE[2].id);
  setTeamLocked(room, rival.id, teamB.id, true);

  // 1. Forbidden Words
  assignRepresentatives(room, rep1.id, teamA.id, [rep1.id], deck);
  startTurn(room, gm.id, teamA.id, deck, 'forbidden');
  const forbCard = room.activeTurn!.currentCard;
  assert.equal(forbCard.mode, 'forbidden');

  const mateForbView = projectRoomStateForPlayer(room, mate.id, deck);
  assert.equal(mateForbView.activeTurn?.viewerRole, 'active_teammate');
  assert.equal(mateForbView.activeTurn?.card, null);
  assert.ok(!JSON.stringify(mateForbView).includes(forbCard.saysoWord));

  const repForbView = projectRoomStateForPlayer(room, rep1.id, deck);
  assert.equal(repForbView.activeTurn?.card?.kind, 'forbidden');

  const rivalForbView = projectRoomStateForPlayer(room, rival.id, deck);
  assert.equal(rivalForbView.activeTurn?.card?.kind, 'forbidden');
  expireTurn(room);

  // 2. Opposites
  selectMode(room, gm.id, 'opposites');
  startTurn(room, gm.id, teamA.id, deck, 'opposites');
  const oppCard = room.activeTurn!.currentCard;
  assert.equal(oppCard.mode, 'opposites');

  const mateOppView = projectRoomStateForPlayer(room, mate.id, deck);
  assert.equal(mateOppView.activeTurn?.card, null);
  assert.ok(!JSON.stringify(mateOppView).includes(oppCard.promptWord));
  assert.ok(!JSON.stringify(mateOppView).includes(oppCard.oppositeWord));

  const repOppView = projectRoomStateForPlayer(room, rep1.id, deck);
  assert.equal(repOppView.activeTurn?.card?.kind, 'opposites_play');
  assert.ok(!JSON.stringify(repOppView).includes(oppCard.oppositeWord));

  const rivalOppView = projectRoomStateForPlayer(room, rival.id, deck);
  assert.equal(rivalOppView.activeTurn?.card?.kind, 'opposites_play');
  assert.ok(!JSON.stringify(rivalOppView).includes(oppCard.oppositeWord));

  const gmOppView = projectRoomStateForPlayer(room, gm.id, deck);
  assert.equal(gmOppView.activeTurn?.card?.kind, 'opposites_gm');
  assert.equal(gmOppView.activeTurn?.card?.oppositeWord, oppCard.oppositeWord);
  expireTurn(room);

  // 3. Clues (2 representatives)
  selectMode(room, gm.id, 'clues');
  assignRepresentatives(room, rep1.id, teamA.id, [rep1.id, rep2.id], deck);
  startTurn(room, gm.id, teamA.id, deck, 'clues');
  const cluesCard = room.activeTurn!.currentCard;
  assert.equal(cluesCard.mode, 'clues');

  const mateCluesView = projectRoomStateForPlayer(room, mate.id, deck);
  assert.equal(mateCluesView.activeTurn?.card, null);
  assert.ok(!JSON.stringify(mateCluesView).includes(cluesCard.targetWord));

  const rep1CluesView = projectRoomStateForPlayer(room, rep1.id, deck);
  const rep2CluesView = projectRoomStateForPlayer(room, rep2.id, deck);
  assert.equal(rep1CluesView.activeTurn?.card?.kind, 'clues_rep');
  assert.equal(rep2CluesView.activeTurn?.card?.kind, 'clues_rep');
  assert.notEqual(
    rep1CluesView.activeTurn?.card?.saysoWord,
    rep2CluesView.activeTurn?.card?.saysoWord,
  );
  // Neither representative receives the shared targetWord or the other rep's clue
  assert.ok(!JSON.stringify(rep1CluesView).includes(cluesCard.targetWord));
  assert.ok(!JSON.stringify(rep1CluesView).includes(rep2CluesView.activeTurn!.card!.saysoWord));

  // Competitor sees both clues, never targetWord
  const rivalCluesView = projectRoomStateForPlayer(room, rival.id, deck);
  assert.equal(rivalCluesView.activeTurn?.card?.kind, 'clues_competitor');
  assert.equal(rivalCluesView.activeTurn?.card?.clueCards.length, 2);
  assert.ok(!JSON.stringify(rivalCluesView).includes(cluesCard.targetWord));

  // GM sees targetWord + all clues
  const gmCluesView = projectRoomStateForPlayer(room, gm.id, deck);
  assert.equal(gmCluesView.activeTurn?.card?.kind, 'clues_gm');
  assert.equal(gmCluesView.activeTurn?.card?.targetWord, cluesCard.targetWord);
});

test('realtime WebSocket lifecycle: unauthorized action rejection, Clues mid-turn reconnect, and abuse guards', async () => {
  const deck = getServerDeck();
  const manager = new SaysoRoomManager(deck);
  const server = http.createServer();
  const wss = new WebSocketServer({ server });
  wss.on('connection', (ws) => manager.attachConnection(ws));

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `ws://127.0.0.1:${address.port}`;

  const connectClient = async () => {
    const ws = new WebSocket(url);
    const queue: ServerMessage[] = [];
    const waiters: Array<(msg: ServerMessage) => void> = [];
    ws.on('message', (data) => {
      const parsed = JSON.parse(data.toString('utf8')) as ServerMessage;
      const waiter = waiters.shift();
      if (waiter) waiter(parsed);
      else queue.push(parsed);
    });
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    const nextMsg = (predicate?: (m: ServerMessage) => boolean): Promise<ServerMessage> =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Timed out waiting for WS message')), 3000);
        const check = (m: ServerMessage) => {
          if (!predicate || predicate(m)) {
            clearTimeout(timer);
            resolve(m);
          } else {
            waiters.push(check);
          }
        };
        while (queue.length > 0) {
          const item = queue.shift()!;
          if (!predicate || predicate(item)) {
            clearTimeout(timer);
            resolve(item);
            return;
          }
        }
        waiters.push(check);
      });
    const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
    return { ws, nextMsg, send };
  };

  try {
    const gmClient = await connectClient();
    gmClient.send({ type: 'create_room', playerName: 'HostGM' });
    const gmJoined = await gmClient.nextMsg((m) => m.type === 'session_joined');
    assert.equal(gmJoined.type, 'session_joined');
    const roomCode = gmJoined.roomCode;

    const rep1Client = await connectClient();
    rep1Client.send({ type: 'join_room', roomCode, playerName: 'RepOne' });
    const rep1Joined = await rep1Client.nextMsg((m) => m.type === 'session_joined');
    assert.equal(rep1Joined.type, 'session_joined');

    const rep2Client = await connectClient();
    rep2Client.send({ type: 'join_room', roomCode, playerName: 'RepTwo' });
    const rep2Joined = await rep2Client.nextMsg((m) => m.type === 'session_joined');
    assert.equal(rep2Joined.type, 'session_joined');

    const mateClient = await connectClient();
    mateClient.send({ type: 'join_room', roomCode, playerName: 'Guesser' });
    const mateJoined = await mateClient.nextMsg((m) => m.type === 'session_joined');
    assert.equal(mateJoined.type, 'session_joined');

    // Non-GM trying to select mode is rejected
    rep1Client.send({ type: 'select_mode', mode: 'clues' });
    const forbiddenErr = await rep1Client.nextMsg((m) => m.type === 'error');
    assert.equal(forbiddenErr.type, 'error');
    assert.equal(forbiddenErr.code, 'FORBIDDEN');

    // Create team, join, lock, assign 2 reps for Clues
    rep1Client.send({ type: 'create_team', name: 'PH Flames', colorId: TEAM_PALETTE[0].id });
    const createdSync = await rep1Client.nextMsg(
      (m) => m.type === 'state_sync' && m.state.teams.length === 1,
    );
    assert.equal(createdSync.type, 'state_sync');
    const teamId = createdSync.state.teams[0].id;

    rep2Client.send({ type: 'join_team', teamId });
    mateClient.send({ type: 'join_team', teamId });
    await rep1Client.nextMsg(
      (m) => m.type === 'state_sync' && m.state.teams[0]?.memberIds.length === 3,
    );

    rep1Client.send({ type: 'lock_team', teamId });
    await rep1Client.nextMsg((m) => m.type === 'state_sync' && m.state.teams[0]?.locked === true);

    rep1Client.send({
      type: 'assign_reps',
      teamId,
      representativeIds: [rep1Joined.playerId, rep2Joined.playerId],
    });
    await rep1Client.nextMsg(
      (m) => m.type === 'state_sync' && m.state.teams[0]?.representativeIds.length === 2,
    );

    // GM starts Clues turn
    gmClient.send({ type: 'start_turn', teamId, mode: 'clues' });
    const rep1TurnMsg = await rep1Client.nextMsg(
      (m) => m.type === 'state_sync' && m.state.phase === 'active_turn',
    );
    const mateTurnMsg = await mateClient.nextMsg(
      (m) => m.type === 'state_sync' && m.state.phase === 'active_turn',
    );
    assert.equal(rep1TurnMsg.type, 'state_sync');
    assert.equal(mateTurnMsg.type, 'state_sync');
    assert.equal(mateTurnMsg.state.activeTurn?.card, null);
    assert.equal(rep1TurnMsg.state.activeTurn?.card?.kind, 'clues_rep');
    const originalClueWord = rep1TurnMsg.state.activeTurn.card.saysoWord;

    // Simulate mobile browser drop + reconnect for rep1 mid-turn
    rep1Client.ws.close();
    const rep1Reconnected = await connectClient();
    rep1Reconnected.send({
      type: 'reconnect',
      roomCode,
      playerId: rep1Joined.playerId,
      reconnectToken: rep1Joined.reconnectToken,
    });
    const restored = await rep1Reconnected.nextMsg((m) => m.type === 'session_joined');
    assert.equal(restored.type, 'session_joined');
    assert.equal(restored.state.activeTurn?.card?.kind, 'clues_rep');
    assert.equal(restored.state.activeTurn?.card?.saysoWord, originalClueWord);

    // Oversized payload (> 4 KB) rejected
    rep1Reconnected.ws.send(JSON.stringify({ type: 'ping', pad: 'x'.repeat(5000) }));
    const bigErr = await rep1Reconnected.nextMsg((m) => m.type === 'error');
    assert.equal(bigErr.type, 'error');
    assert.equal(bigErr.code, 'PAYLOAD_TOO_LARGE');

    gmClient.ws.close();
    rep1Reconnected.ws.close();
    rep2Client.ws.close();
    mateClient.ws.close();
  } finally {
    manager.dispose();
    wss.close();
    server.close();
  }
});
