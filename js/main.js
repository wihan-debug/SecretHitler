// Main Application Controller & Web Audio Sound Effects

let currentEngine = null;
let remoteProxy = null;
let currentTableName = 'Grand Rotunda #104';
let soundEnabled = true;
let audioCtx = null;
let ambientNodes = null;

function ensureAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function startAmbientDrone() {
  if (!soundEnabled || ambientNodes) return;
  try {
    const ctx = ensureAudioCtx();
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 2.0);

    // Low eerie detuned drone (A1 + slightly sharp A1 + E2 fifth/tritone shimmer)
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc3.type = 'sine';

    osc1.frequency.setValueAtTime(55, ctx.currentTime);
    osc2.frequency.setValueAtTime(55.8, ctx.currentTime);
    osc3.frequency.setValueAtTime(77.78, ctx.currentTime); // D#2 tritone eerie tension

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, ctx.currentTime);

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(filter);
    filter.connect(master);
    master.connect(ctx.destination);

    osc1.start();
    osc2.start();
    osc3.start();
    ambientNodes = { osc1, osc2, osc3, master };
  } catch (_) {
    // Ignore audio context restrictions
  }
}

function stopAmbientDrone() {
  if (!ambientNodes) return;
  try {
    const { osc1, osc2, osc3, master } = ambientNodes;
    if (audioCtx) {
      master.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.4);
    }
    setTimeout(() => {
      try { osc1.stop(); osc2.stop(); osc3.stop(); } catch (_) {}
    }, 450);
  } catch (_) {}
  ambientNodes = null;
}

function playSound(type) {
  if (!soundEnabled) return;
  try {
    const ctx = ensureAudioCtx();
    const now = ctx.currentTime;

    if (type === 'reveal') {
      // Spooky minor/tritone swell + bell chime when flipping your secret card
      [110, 130.81, 155.56, 207.65].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? 'sawtooth' : 'sine';
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(700, now);

        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.06, now + 0.25 + idx * 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 2.1);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.06);
        osc.stop(now + 2.2);
      });
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'click') {
      osc.frequency.setValueAtTime(480, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'gavel') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.22);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (type === 'liberal') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(392, now);
      osc.frequency.setValueAtTime(493.88, now + 0.12);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.start(now);
      osc.stop(now + 0.45);
    } else if (type === 'fascist' || type === 'execute' || type === 'fail') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.linearRampToValueAtTime(58, now + 0.45);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.start(now);
      osc.stop(now + 0.5);
    }
  } catch (_) {
    // Ignore audio context restrictions
  }
}

window.onCardRevealAudio = () => {
  startAmbientDrone();
  playSound('reveal');
};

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
  stopAmbientDrone();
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
    if (!soundEnabled) {
      stopAmbientDrone();
    } else if (currentEngine || remoteProxy) {
      startAmbientDrone();
    }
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
