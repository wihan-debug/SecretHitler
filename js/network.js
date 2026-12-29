// PeerJS Room-Code Multiplayer (Host & Client + Sanitized State Sync)

const PEER_PREFIX = 'secret-council-';

class RemoteEngineProxy {
  constructor(state, sendActionFn) {
    this.updateState(state);
    this.sendAction = sendActionFn;
  }

  updateState(state) {
    Object.assign(this, state);
    this.drawPile = { length: state.drawCount };
    this.discardPile = { length: state.discardCount };
  }

  getPlayer(id) {
    return this.players.find((p) => p.id === id);
  }

  getAlivePlayers() {
    return this.players.filter((p) => p.alive);
  }

  getEligibleChancellors() {
    const set = new Set(this.eligibleChancellors || []);
    return this.players.filter((p) => set.has(p.id));
  }

  getEligiblePowerTargets() {
    const set = new Set(this.eligiblePowerTargets || []);
    return this.players.filter((p) => set.has(p.id));
  }

  formatPowerName(power) {
    if (power === 'INVESTIGATE') return 'Investigate Loyalty';
    if (power === 'SPECIAL_ELECTION') return 'Call a Special Election';
    if (power === 'EXECUTE') return 'Execute a Player';
    return power || '';
  }

  startAfterRoleReveal() {
    // Host controls round 1 start; client just closes its own Role modal
  }

  nominateChancellor(targetId) {
    this.sendAction('NOMINATE', { targetId });
  }

  castVote(_playerId, vote) {
    this.sendAction('VOTE', { vote });
  }

  presidentDiscardPolicy(index) {
    this.sendAction('PRES_DISCARD', { index });
  }

  chancellorEnactPolicy(index) {
    this.sendAction('CHAN_ENACT', { index });
  }

  proposeVeto() {
    this.sendAction('PROPOSE_VETO', {});
  }

  resolveVeto(accepted) {
    this.sendAction('RESOLVE_VETO', { accepted });
  }

  executePower(targetId) {
    this.sendAction('EXECUTE_POWER', { targetId });
  }
}

const Network = {
  peer: null,
  isHost: false,
  roomCode: null,
  localPlayerId: 0,
  connections: [], // Host only: [{ conn, playerId, name }]
  hostConn: null,  // Client only
  roster: [],      // [{ name, peerId }]
  onRosterUpdate: null,
  onClientStart: null,
  onClientState: null,
  onClientEvent: null,

  reset() {
    if (this.peer) {
      try { this.peer.destroy(); } catch (_) {}
    }
    this.peer = null;
    this.isHost = false;
    this.roomCode = null;
    this.localPlayerId = 0;
    this.connections = [];
    this.hostConn = null;
    this.roster = [];
  },

  hostRoom(hostName, callbacks) {
    this.reset();
    this.isHost = true;
    this.localPlayerId = 0;
    this.roomCode = String(1000 + Math.floor(Math.random() * 9000));
    this.roster = [{ name: (hostName || 'Host').trim() || 'Host', peerId: 'local' }];
    this.onRosterUpdate = callbacks.onRosterUpdate;

    const peerId = PEER_PREFIX + this.roomCode;
    this.peer = new Peer(peerId);

    this.peer.on('open', () => {
      callbacks.onReady(this.roomCode, this.roster);
    });

    this.peer.on('error', (err) => {
      callbacks.onError(err.message || 'PeerJS connection error');
    });

    this.peer.on('connection', (conn) => {
      conn.on('data', (msg) => {
        if (msg.type === 'JOIN') {
          if (this.roster.length >= 10) {
            conn.send({ type: 'ERROR', message: 'Table is full (10/10).' });
            return;
          }
          const seatIdx = this.roster.length;
          const cleanName = (msg.name || `Friend ${seatIdx}`).trim().slice(0, 16) || `Friend ${seatIdx}`;
          this.roster.push({ name: cleanName, peerId: conn.peer });
          this.connections.push({ conn, playerId: seatIdx, name: cleanName });

          conn.send({ type: 'JOINED', playerId: seatIdx, roomCode: this.roomCode });
          this.broadcastRoster();
          if (this.onRosterUpdate) this.onRosterUpdate(this.roster);
        } else if (msg.type === 'ACTION') {
          const entry = this.connections.find((c) => c.conn === conn);
          if (entry && callbacks.onRemoteAction) {
            callbacks.onRemoteAction(entry.playerId, msg.action, msg.payload || {});
          }
        } else if (msg.type === 'CHAT') {
          const entry = this.connections.find((c) => c.conn === conn);
          if (entry && callbacks.onRemoteChat) {
            callbacks.onRemoteChat(entry.playerId, msg.text);
          }
        }
      });

      conn.on('close', () => {
        this.connections = this.connections.filter((c) => c.conn !== conn);
      });
    });
  },

  broadcastRoster() {
    this.connections.forEach(({ conn }) => {
      conn.send({ type: 'ROSTER', roster: this.roster });
    });
  },

  buildSanitizedState(engine, viewerId) {
    const viewer = engine.getPlayer(viewerId);
    const revealAll = engine.phase === 'GAME_OVER';
    const viewerIsRegularFascist = viewer.role === ROLES.FASCIST;

    const players = engine.players.map((p) => {
      const canSeeRole =
        revealAll ||
        p.id === viewerId ||
        (viewerIsRegularFascist && p.role !== ROLES.LIBERAL);

      return {
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        isHuman: p.isHuman,
        alive: p.alive,
        role: canSeeRole ? p.role : null,
        party: canSeeRole ? p.party : null,
      };
    });

    const allVoted =
      engine.phase === 'VOTING' &&
      engine.getAlivePlayers().every((p) => engine.votes[p.id]);

    const votes = {};
    if (allVoted) {
      Object.assign(votes, engine.votes);
    } else if (engine.votes[viewerId]) {
      votes[viewerId] = engine.votes[viewerId];
    }

    return {
      tableName: engine.tableName,
      phase: engine.phase,
      round: engine.round,
      liberalPolicies: engine.liberalPolicies,
      fascistPolicies: engine.fascistPolicies,
      electionTracker: engine.electionTracker,
      drawCount: engine.drawPile.length,
      discardCount: engine.discardPile.length,
      presidentId: engine.presidentId,
      chancellorId: engine.chancellorId,
      lastPresidentId: engine.lastPresidentId,
      lastChancellorId: engine.lastChancellorId,
      pendingPower: engine.pendingPower,
      vetoRejectedThisRound: engine.vetoRejectedThisRound,
      winner: engine.winner,
      winReason: engine.winReason,
      players,
      votes,
      drawnPolicies:
        engine.phase === 'LEGISLATIVE_PRES' && viewerId === engine.presidentId
          ? [...engine.drawnPolicies]
          : [],
      chancellorPolicies:
        engine.phase === 'LEGISLATIVE_CHAN' && viewerId === engine.chancellorId
          ? [...engine.chancellorPolicies]
          : [],
      eligibleChancellors:
        engine.phase === 'NOMINATION'
          ? engine.getEligibleChancellors().map((p) => p.id)
          : [],
      eligiblePowerTargets:
        engine.phase === 'EXECUTIVE'
          ? engine.getEligiblePowerTargets().map((p) => p.id)
          : [],
    };
  },

  broadcastState(engine) {
    if (!this.isHost) return;
    this.connections.forEach(({ conn, playerId }) => {
      conn.send({
        type: 'STATE',
        state: this.buildSanitizedState(engine, playerId),
      });
    });
  },

  broadcastEvent(type, payload) {
    if (!this.isHost) return;
    this.connections.forEach(({ conn, playerId }) => {
      if (type === 'PRIVATE_INFO' && payload.targetPlayerId !== playerId) return;
      conn.send({ type, payload });
    });
  },

  joinRoom(code, playerName, callbacks) {
    this.reset();
    this.isHost = false;
    this.roomCode = code.trim().replace(/^SC-/i, '');
    this.onRosterUpdate = callbacks.onRosterUpdate;
    this.onClientStart = callbacks.onStart;
    this.onClientState = callbacks.onState;
    this.onClientEvent = callbacks.onEvent;

    this.peer = new Peer();
    this.peer.on('open', () => {
      const conn = this.peer.connect(PEER_PREFIX + this.roomCode);
      this.hostConn = conn;

      conn.on('open', () => {
        conn.send({ type: 'JOIN', name: playerName });
      });

      conn.on('data', (msg) => {
        if (msg.type === 'JOINED') {
          this.localPlayerId = msg.playerId;
          callbacks.onJoined(msg.roomCode, msg.playerId);
        } else if (msg.type === 'ROSTER') {
          this.roster = msg.roster;
          if (this.onRosterUpdate) this.onRosterUpdate(msg.roster);
        } else if (msg.type === 'STATE') {
          if (this.onClientState) this.onClientState(msg.state);
        } else if (['CHAT', 'CLAIM', 'BUBBLE', 'SOUND', 'PRIVATE_INFO'].includes(msg.type)) {
          if (this.onClientEvent) this.onClientEvent(msg.type, msg.payload);
        } else if (msg.type === 'ERROR') {
          callbacks.onError(msg.message);
        }
      });

      conn.on('error', (err) => {
        callbacks.onError(err.message || 'Connection failed');
      });
    });

    this.peer.on('error', (err) => {
      callbacks.onError(err.message || 'Could not find room');
    });
  },

  sendAction(action, payload) {
    if (this.hostConn) {
      this.hostConn.send({ type: 'ACTION', action, payload });
    }
  },

  sendChat(text) {
    if (this.hostConn) {
      this.hostConn.send({ type: 'CHAT', text });
    }
  },
};
