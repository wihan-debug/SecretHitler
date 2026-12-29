// Main Application Controller & Web Audio Sound Effects

let currentEngine = null;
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

function startTableGame(tableName) {
  if (currentEngine) currentEngine.destroy();
  currentTableName = tableName || currentTableName;
  const humanName = document.getElementById('player-name-input').value;

  UI.showGameView(currentTableName);

  currentEngine = new SecretCouncilEngine(currentTableName, humanName, {
    onStateChange: (eng) => UI.render(eng),
    onChat: (msg) => UI.appendChat(msg),
    onClaim: (claim) => UI.appendClaim(claim),
    onBubble: (id, text) => UI.showBubble(id, text),
    onPrivateInfo: (info) => UI.showPrivateInfoModal(info),
    onSound: (type) => playSound(type),
  });

  UI.render(currentEngine);
}

window.startNewGame = () => startTableGame(currentTableName);

window.leaveGame = () => {
  if (currentEngine) {
    currentEngine.destroy();
    currentEngine = null;
  }
  UI.showLobbyView();
};

document.addEventListener('DOMContentLoaded', () => {
  const tables = generateVirtualTables();
  UI.initLobby(tables, (table) => startTableGame(table.name));

  document.getElementById('btn-quick-join').onclick = () => {
    const pick = tables[Math.floor(Math.random() * tables.length)];
    startTableGame(pick.name);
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
    if (!currentEngine) return;
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';

    const human = currentEngine.getPlayer(0);
    if (!human.alive) {
      UI.appendChat({ sender: 'SYSTEM', text: 'Dead players cannot speak at the council table.', isSystem: true });
      return;
    }

    currentEngine.playerChat(0, text);

    // Occasional natural AI reaction to human chat
    const aliveAIs = currentEngine.getAlivePlayers().filter((p) => !p.isHuman);
    if (aliveAIs.length > 0 && Math.random() < 0.6) {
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
