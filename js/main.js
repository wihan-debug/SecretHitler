// Main Application Controller & Web Audio Sound Effects

let currentEngine = null;
let remoteProxy = null;
let currentTableName = 'Grand Rotunda #104';
let soundEnabled = true;
let audioCtx = null;

function playSound(type) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    const now = audioCtx.currentTime;
    if (type === 'click') {
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'gavel') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190, now);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.18);
    } else if (type === 'liberal') {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(554, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.28);
    } else if (type === 'fascist' || type === 'execute' || type === 'fail') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.linearRampToValueAtTime(95, now + 0.26);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  } catch (_) {
    // Ignore audio context restrictions
  }
}

function startTableGame(tableName, rosterOverride = null) {
  if (currentEngine) currentEngine.destroy();
  remoteProxy = null;
  currentTableName = tableName || currentTableName;
  const humanName = document.getElementById('player-name-input').value;
  const roster = rosterOverride || [{ name: humanName, peerId: 'local' }];

  UI.showGameView(currentTableName);

  currentEngine = new SecretCouncilEngine(currentTableName, roster, {
    onStateChange: (eng) => {
      UI.render(eng, 0);
      if (Network.isHost) Network.broadcastState(eng);
    },
    onChat: (msg) => {
      UI.appendChat(msg);
      if (Network.isHost) Network.broadcastEvent('CHAT', msg);
    },
    onClaim: (claim) => {
      UI.appendClaim(claim);
      if (Network.isHost) Network.broadcastEvent('CLAIM', claim);
    },
    onBubble: (id, text) => {
      UI.showBubble(id, text);
      if (Network.isHost) Network.broadcastEvent('BUBBLE', { id, text });
    },
    onPrivateInfo: (info) => {
      if (info.targetPlayerId === 0 || info.targetPlayerId === undefined) {
        UI.showPrivateInfoModal(info);
      } else if (Network.isHost) {
        Network.broadcastEvent('PRIVATE_INFO', info);
      }
    },
    onSound: (type) => {
      playSound(type);
      if (Network.isHost) Network.broadcastEvent('SOUND', type);
    },
  });

  UI.render(currentEngine, 0);
  if (Network.isHost) Network.broadcastState(currentEngine);
}

window.startNewGame = () => {
  if (Network.isHost && Network.roster.length > 0) {
    startTableGame(`Room ${Network.roomCode}`, Network.roster);
  } else {
    startTableGame(currentTableName);
  }
};

window.leaveGame = () => {
  if (currentEngine) {
    currentEngine.destroy();
    currentEngine = null;
  }
  remoteProxy = null;
  Network.reset();
  UI.showLobbyView();
};

document.addEventListener('DOMContentLoaded', () => {
  const tables = generateVirtualTables();
  UI.initLobby(tables, (table) => startTableGame(table.name));

  document.getElementById('btn-quick-join').onclick = () => {
    Network.reset();
    const pick = tables[Math.floor(Math.random() * tables.length)];
    startTableGame(pick.name);
  };

  // Pre-fill room code if opened via ?room=XXXX invite link
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    document.getElementById('join-code-input').value = urlRoom;
  }

  document.getElementById('btn-host-mp').onclick = () => {
    if (typeof Peer === 'undefined') {
      alert('PeerJS failed to load. Please check your internet connection.');
      return;
    }
    const humanName = document.getElementById('player-name-input').value;
    const renderWaiting = (code, roster) => {
      UI.showWaitingRoomModal(
        code,
        roster,
        true,
        () => startTableGame(`Room ${code}`, Network.roster),
        () => Network.reset()
      );
    };

    Network.hostRoom(humanName, {
      onReady: (code, roster) => renderWaiting(code, roster),
      onRosterUpdate: (roster) => renderWaiting(Network.roomCode, roster),
      onRemoteAction: (actorId, action, payload) => {
        if (!currentEngine) return;
        if (action === 'NOMINATE') currentEngine.nominateChancellor(payload.targetId, actorId);
        else if (action === 'VOTE') currentEngine.castVote(actorId, payload.vote);
        else if (action === 'PRES_DISCARD') currentEngine.presidentDiscardPolicy(payload.index, actorId);
        else if (action === 'CHAN_ENACT') currentEngine.chancellorEnactPolicy(payload.index, actorId);
        else if (action === 'PROPOSE_VETO') currentEngine.proposeVeto(actorId);
        else if (action === 'RESOLVE_VETO') currentEngine.resolveVeto(payload.accepted, actorId);
        else if (action === 'EXECUTE_POWER') currentEngine.executePower(payload.targetId, actorId);
      },
      onRemoteChat: (playerId, text) => {
        if (!currentEngine) return;
        const p = currentEngine.getPlayer(playerId);
        if (p && p.alive) currentEngine.playerChat(playerId, text);
      },
      onError: (msg) => alert(`Multiplayer error: ${msg}`),
    });
  };

  document.getElementById('btn-join-mp').onclick = () => {
    if (typeof Peer === 'undefined') {
      alert('PeerJS failed to load. Please check your internet connection.');
      return;
    }
    const code = document.getElementById('join-code-input').value.trim();
    if (!code) {
      alert('Please enter a Room Code (e.g. 4821).');
      return;
    }
    const humanName = document.getElementById('player-name-input').value;
    let gameStarted = false;

    Network.joinRoom(code, humanName, {
      onJoined: (roomCode) => {
        UI.showWaitingRoomModal(roomCode, Network.roster, false, null, () => Network.reset());
      },
      onRosterUpdate: (roster) => {
        if (!gameStarted) {
          UI.showWaitingRoomModal(Network.roomCode, roster, false, null, () => Network.reset());
        }
      },
      onState: (state) => {
        if (!gameStarted) {
          gameStarted = true;
          UI.activeModalKey = null;
          UI.showGameView(state.tableName || `Room ${Network.roomCode}`);
        }
        if (!remoteProxy) {
          remoteProxy = new RemoteEngineProxy(state, (action, payload) => Network.sendAction(action, payload));
        } else {
          remoteProxy.updateState(state);
        }
        UI.render(remoteProxy, Network.localPlayerId);
      },
      onEvent: (type, payload) => {
        if (type === 'CHAT') UI.appendChat(payload);
        else if (type === 'CLAIM') UI.appendClaim(payload);
        else if (type === 'BUBBLE') UI.showBubble(payload.id, payload.text);
        else if (type === 'PRIVATE_INFO') UI.showPrivateInfoModal(payload);
        else if (type === 'SOUND') playSound(payload);
      },
      onError: (msg) => {
        UI.closeModal();
        alert(`Could not join room: ${msg}`);
      },
    });
  };

  document.getElementById('btn-leave').onclick = window.leaveGame;
  document.getElementById('btn-rules').onclick = () => UI.showRulesModal();

  const soundBtn = document.getElementById('btn-sound');
  soundBtn.onclick = () => {
    soundEnabled = !soundEnabled;
    soundBtn.textContent = soundEnabled ? '🔊 Sound On' : '🔇 Muted';
  };

  // Sidebar tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    };
  });

  // Human Table Chat
  document.getElementById('chat-form').onsubmit = (e) => {
    e.preventDefault();
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';

    if (remoteProxy) {
      const me = remoteProxy.getPlayer(Network.localPlayerId);
      if (!me || !me.alive) {
        UI.appendChat({ sender: 'SYSTEM', text: 'Dead players cannot speak at the council table.', isSystem: true });
        return;
      }
      Network.sendChat(text);
      return;
    }

    if (!currentEngine) return;
    const human = currentEngine.getPlayer(0);
    if (!human.alive) {
      UI.appendChat({ sender: 'SYSTEM', text: 'Dead players cannot speak at the council table.', isSystem: true });
      return;
    }

    currentEngine.playerChat(0, text);

    // Occasional natural AI reaction to human chat (in solo or when AIs are present)
    const aliveAIs = currentEngine.getAlivePlayers().filter((p) => !p.isHuman);
    if (aliveAIs.length > 0 && Math.random() < 0.45) {
      const responder = aliveAIs[Math.floor(Math.random() * aliveAIs.length)];
      const replies = [
        `Interesting point, ${human.name}. Let's watch the votes.`,
        `I'm keeping an eye on everyone's claims right now.`,
        `Fair enough — actions speak louder than words at this table.`,
        `Wait, are you sure about that?`,
      ];
      setTimeout(() => {
        if (currentEngine && currentEngine.phase !== 'GAME_OVER') {
          currentEngine.playerChat(responder.id, replies[Math.floor(Math.random() * replies.length)]);
        }
      }, 750);
    }
  };
});
