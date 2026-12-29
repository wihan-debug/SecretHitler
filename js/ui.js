// UI Renderer for Virtual Lobby, 10-Seat Council Table, Modals & Deduction Notebook

const UI = {
  notes: {}, // playerId -> 'unknown' | 'lib' | 'fas' | 'hit'
  activeModalKey: null,
  localPlayerId: 0,

  initLobby(tables, onJoinTable) {
    const dir = document.getElementById('table-directory');
    dir.innerHTML = '';

    tables.forEach((t) => {
      const card = document.createElement('div');
      card.className = 'table-card';

      const dotsHtml = Array.from({ length: 10 })
        .map((_, i) => `<span class="mini-dot ${i < t.seated ? '' : 'empty'}"></span>`)
        .join('');

      card.innerHTML = `
        <div class="table-card-top">
          <span class="table-name">${t.name}</span>
          <span class="table-status">${t.seated}/10 Seated</span>
        </div>
        <div class="table-seats-mini">${dotsHtml}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;">
          <span style="font-size:12px;color:var(--text-muted)">Pace: ${t.speed}</span>
          <button class="btn btn-primary" data-join="${t.id}">Take Seat #10</button>
        </div>
      `;

      card.querySelector('[data-join]').addEventListener('click', () => onJoinTable(t));
      dir.appendChild(card);
    });
  },

  showGameView(tableName) {
    document.getElementById('lobby-view').classList.add('hidden');
    document.getElementById('game-view').classList.remove('hidden');
    document.getElementById('btn-leave').classList.remove('hidden');
    const badge = document.getElementById('room-badge');
    badge.textContent = `${tableName} • 10 Players`;
    badge.classList.remove('hidden');

    document.getElementById('chat-log').innerHTML = '';
    document.getElementById('claims-log').innerHTML = '';
    this.notes = {};
    this.activeModalKey = null;
    this.closeModal();
  },

  showLobbyView() {
    document.getElementById('game-view').classList.add('hidden');
    document.getElementById('lobby-view').classList.remove('hidden');
    document.getElementById('btn-leave').classList.add('hidden');
    document.getElementById('room-badge').classList.add('hidden');
    this.closeModal();
  },

  render(engine, localPlayerId = 0) {
    this.localPlayerId = localPlayerId;
    this.renderBoards(engine);
    this.renderPhaseBanner(engine);
    this.renderSeats(engine);
    this.renderCenterActions(engine);
    this.renderNotes(engine);
    this.handlePhaseModals(engine);
  },

  renderBoards(engine) {
    document.getElementById('lib-count').textContent = `${engine.liberalPolicies} / 5`;
    document.getElementById('fas-count').textContent = `${engine.fascistPolicies} / 6`;
    document.getElementById('draw-count').textContent = engine.drawPile.length;
    document.getElementById('discard-count').textContent = engine.discardPile.length;

    const libSlots = document.getElementById('liberal-slots').children;
    for (let i = 0; i < 5; i++) {
      libSlots[i].className = i < engine.liberalPolicies ? 'slot enacted-liberal' : 'slot';
      libSlots[i].textContent = i < engine.liberalPolicies ? '🕊️' : '';
    }

    const fasSlots = document.getElementById('fascist-slots').children;
    const powers = [
      ['🔍', 'Inspect'],
      ['🔍', 'Inspect'],
      ['👑', 'Special'],
      ['💀', 'Execute'],
      ['💀', 'Exec+Veto'],
      ['☠️', 'Win'],
    ];
    for (let i = 0; i < 6; i++) {
      if (i < engine.fascistPolicies) {
        fasSlots[i].className = 'slot enacted-fascist';
        fasSlots[i].innerHTML = '<span>🦅</span>';
      } else {
        fasSlots[i].className = 'slot';
        fasSlots[i].innerHTML = `<span>${powers[i][0]}</span><small>${powers[i][1]}</small>`;
      }
    }

    const dots = document.getElementById('tracker-dots').children;
    for (let i = 0; i < 3; i++) {
      dots[i].className = i < engine.electionTracker ? 'dot active' : 'dot';
    }
  },

  renderPhaseBanner(engine) {
    const banner = document.getElementById('phase-banner');
    const titleEl = document.getElementById('phase-title');
    const subEl = document.getElementById('phase-sub');
    const pres = engine.getPlayer(engine.presidentId);
    const chan = engine.chancellorId !== null ? engine.getPlayer(engine.chancellorId) : null;

    banner.className = 'phase-banner';
    if (engine.phase === 'VOTING') banner.classList.add('phase-voting');
    if (engine.phase === 'EXECUTIVE') banner.classList.add('phase-executive');

    const activeStep =
      engine.phase === 'NOMINATION'
        ? 'NOMINATION'
        : engine.phase === 'VOTING'
        ? 'VOTING'
        : engine.phase.startsWith('LEGISLATIVE') || engine.phase === 'VETO_CONFIRM'
        ? 'LEGISLATIVE'
        : engine.phase === 'EXECUTIVE'
        ? 'EXECUTIVE'
        : '';

    document.querySelectorAll('#phase-steps .p-step').forEach((el) => {
      el.classList.toggle('active', el.dataset.step === activeStep);
    });

    const map = {
      ROLE_REVEAL: ['Secret Role Briefing', 'Inspect your secret identity before the council begins.'],
      NOMINATION: [`Round ${engine.round} • Nomination`, `${pres.name} is selecting a Chancellor candidate.`],
      VOTING: [`Round ${engine.round} • Council Vote`, `Vote Ja! or Nein! on ${pres.name} & ${chan ? chan.name : ''}.`],
      LEGISLATIVE_PRES: ['Legislative Session', `President ${pres.name} is reviewing 3 policies.`],
      LEGISLATIVE_CHAN: ['Legislative Session', `Chancellor ${chan ? chan.name : ''} is enacting a policy.`],
      VETO_CONFIRM: ['Veto Proposed!', `President ${pres.name} must accept or reject the Veto.`],
      EXECUTIVE: ['Executive Action', `President ${pres.name} must ${engine.formatPowerName(engine.pendingPower)}.`],
      GAME_OVER: [`Game Over — ${engine.winner} Victory!`, engine.winReason],
    };

    const [t, s] = map[engine.phase] || ['Council in Session', ''];
    titleEl.textContent = t;
    subEl.textContent = s;
  },

  renderSeats(engine) {
    const layer = document.getElementById('seats-layer');
    layer.innerHTML = '';

    const human = engine.getPlayer(this.localPlayerId);
    const humanIsFascist = human.role === ROLES.FASCIST; // Note: Hitler does NOT know Fascists in 10-player!

    const pres = engine.getPlayer(engine.presidentId);
    const isLocalPres = pres.id === this.localPlayerId;
    const canHumanNominate = engine.phase === 'NOMINATION' && isLocalPres;
    const canHumanPower = engine.phase === 'EXECUTIVE' && isLocalPres;

    const eligibleIds = new Set();
    if (canHumanNominate) {
      engine.getEligibleChancellors().forEach((p) => eligibleIds.add(p.id));
    } else if (canHumanPower) {
      engine.getEligiblePowerTargets().forEach((p) => eligibleIds.add(p.id));
    }

    const showVotes =
      engine.phase === 'VOTING' &&
      engine.getAlivePlayers().every((p) => engine.votes[p.id]);

    engine.players.forEach((p, idx) => {
      // Rotate seats so localPlayerId sits at bottom center (6 o'clock)
      const relIdx = (idx - this.localPlayerId + 10) % 10;
      const angle = Math.PI / 2 + (relIdx * 2 * Math.PI) / 10;
      const xPct = 50 + 40 * Math.cos(angle);
      const yPct = 50 + 39 * Math.sin(angle);

      const seat = document.createElement('div');
      seat.className = 'seat';
      seat.dataset.playerId = p.id;
      seat.style.left = `${xPct}%`;
      seat.style.top = `${yPct}%`;

      const isYou = p.id === this.localPlayerId;
      if (isYou) seat.classList.add('is-you');
      if (p.id === engine.presidentId) seat.classList.add('is-president');
      if (p.id === engine.chancellorId) seat.classList.add('is-chancellor');
      if (!p.alive) seat.classList.add('is-dead');
      if (eligibleIds.has(p.id)) seat.classList.add('selectable');

      const badges = [];
      if (p.id === engine.presidentId) badges.push('<span class="badge badge-pres">Pres</span>');
      if (p.id === engine.chancellorId) badges.push('<span class="badge badge-chan">Chan</span>');
      if (!p.alive) badges.push('<span class="badge badge-dead">Dead</span>');
      if (p.alive && p.id === engine.lastChancellorId) badges.push('<span class="badge badge-term">Term</span>');
      if (p.alive && engine.getAlivePlayers().length > 5 && p.id === engine.lastPresidentId) {
        badges.push('<span class="badge badge-term">Prev P</span>');
      }

      if (humanIsFascist && !isYou) {
        if (p.role === ROLES.FASCIST) badges.push('<span class="badge badge-fascist-ally">Fascist</span>');
        if (p.role === ROLES.HITLER) badges.push('<span class="badge badge-hitler-ally">Hitler</span>');
      }

      let voteHtml = '';
      if (engine.phase === 'VOTING' && p.alive) {
        if (showVotes && engine.votes[p.id]) {
          const v = engine.votes[p.id];
          voteHtml = `<div class="vote-pill ${v.toLowerCase()}">${v}!</div>`;
        } else if (engine.votes[p.id]) {
          voteHtml = `<div class="vote-pill locked">✓ Voted</div>`;
        } else {
          voteHtml = `<div class="vote-pill thinking">⏳</div>`;
        }
      }

      let noteBtnHtml = '';
      if (!isYou) {
        const noteState = this.notes[p.id] || 'unknown';
        const noteIcon = { unknown: '?', lib: '🕊️', fas: '🦅', hit: '☠️' }[noteState];
        noteBtnHtml = `<button class="seat-note-btn ${noteState === 'unknown' ? '' : noteState}" title="Tag suspicion (private)" data-note-id="${p.id}">${noteIcon}</button>`;
      }

      let selectHintHtml = '';
      if (eligibleIds.has(p.id)) {
        const actionWord = canHumanNominate
          ? 'NOMINATE'
          : engine.pendingPower === 'INVESTIGATE'
          ? 'INSPECT'
          : engine.pendingPower === 'EXECUTE'
          ? 'EXECUTE'
          : 'SELECT';
        selectHintHtml = `<div class="seat-select-hint">${actionWord}</div>`;
      }

      seat.innerHTML = `
        <div class="seat-card">
          ${noteBtnHtml}
          ${voteHtml}
          <div class="seat-avatar">${p.avatar}</div>
          <div class="seat-name">${p.name}${isYou ? ' (You)' : ''}</div>
          <div class="seat-badges">${badges.join('')}</div>
          ${selectHintHtml}
        </div>
      `;

      const noteBtn = seat.querySelector('[data-note-id]');
      if (noteBtn) {
        noteBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const cycle = ['unknown', 'lib', 'fas', 'hit'];
          const cur = this.notes[p.id] || 'unknown';
          this.notes[p.id] = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
          this.renderSeats(engine);
          this.renderNotes(engine);
        });
      }

      if (eligibleIds.has(p.id)) {
        seat.addEventListener('click', () => {
          if (canHumanNominate) engine.nominateChancellor(p.id, this.localPlayerId);
          else if (canHumanPower) engine.executePower(p.id, this.localPlayerId);
        });
      }

      layer.appendChild(seat);
    });
  },

  renderCenterActions(engine) {
    const prompt = document.getElementById('center-prompt');
    const bar = document.getElementById('action-bar');
    bar.innerHTML = '';

    const pres = engine.getPlayer(engine.presidentId);
    const chan = engine.chancellorId !== null ? engine.getPlayer(engine.chancellorId) : null;
    const human = engine.getPlayer(this.localPlayerId);
    const isLocalPres = pres.id === this.localPlayerId;

    if (engine.phase === 'NOMINATION') {
      prompt.textContent = isLocalPres
        ? 'Click an eligible glowing seat to nominate your Chancellor.'
        : `${pres.name} is choosing a Chancellor...`;
    } else if (engine.phase === 'VOTING') {
      prompt.textContent = `Proposed Ticket: ${pres.name} (Pres) & ${chan.name} (Chan)`;
      if (human.alive && !engine.votes[this.localPlayerId]) {
        const jaBtn = document.createElement('button');
        jaBtn.className = 'btn btn-ja';
        jaBtn.textContent = 'JA! (Approve)';
        jaBtn.onclick = () => engine.castVote(this.localPlayerId, 'Ja');

        const neinBtn = document.createElement('button');
        neinBtn.className = 'btn btn-nein';
        neinBtn.textContent = 'NEIN! (Reject)';
        neinBtn.onclick = () => engine.castVote(this.localPlayerId, 'Nein');

        bar.append(jaBtn, neinBtn);
      } else if (!human.alive) {
        prompt.textContent = 'You were executed — observing council vote...';
      } else {
        prompt.textContent = `You voted ${engine.votes[this.localPlayerId]}! Waiting for other players...`;
      }
    } else if (engine.phase === 'EXECUTIVE') {
      prompt.textContent = isLocalPres
        ? `Click a glowing seat to ${engine.formatPowerName(engine.pendingPower)}.`
        : `${pres.name} is using ${engine.formatPowerName(engine.pendingPower)}...`;
    } else if (engine.phase === 'GAME_OVER') {
      prompt.textContent = `${engine.winner} Victory!`;
      const btn = document.createElement('button');
      btn.className = 'btn btn-primary';
      btn.textContent = 'View Final Summary';
      btn.onclick = () => this.showGameOverModal(engine);
      bar.appendChild(btn);
    } else if (engine.phase === 'LEGISLATIVE_PRES' || engine.phase === 'LEGISLATIVE_CHAN' || engine.phase === 'VETO_CONFIRM') {
      const cardCount = engine.phase === 'LEGISLATIVE_PRES' ? 3 : 2;
      prompt.textContent =
        engine.phase === 'LEGISLATIVE_PRES'
          ? `President ${pres.name} drew 3 policies...`
          : engine.phase === 'VETO_CONFIRM'
          ? `Veto proposed! Waiting on President ${pres.name}...`
          : `Chancellor ${chan ? chan.name : ''} received 2 policies...`;

      const cardsDiv = document.createElement('div');
      cardsDiv.className = 'table-cards-visual';
      cardsDiv.innerHTML = Array.from({ length: cardCount })
        .map(() => '<div class="mini-policy-card">⚖️</div>')
        .join('');
      bar.appendChild(cardsDiv);
    } else {
      prompt.textContent = 'Council in Session';
    }
  },

  handlePhaseModals(engine) {
    const isLocalPres = engine.presidentId === this.localPlayerId;
    const isLocalChan = engine.chancellorId === this.localPlayerId;

    if (engine.phase === 'ROLE_REVEAL') {
      if (this.activeModalKey !== 'ROLE_REVEAL') {
        this.activeModalKey = 'ROLE_REVEAL';
        this.showRoleModal(engine);
      }
    } else if (engine.phase === 'LEGISLATIVE_PRES' && isLocalPres) {
      const key = `LEG_PRES_${engine.round}`;
      if (this.activeModalKey !== key) {
        this.activeModalKey = key;
        this.showPresLegislativeModal(engine);
      }
    } else if (engine.phase === 'LEGISLATIVE_CHAN' && isLocalChan) {
      const key = `LEG_CHAN_${engine.round}_${engine.vetoRejectedThisRound}`;
      if (this.activeModalKey !== key) {
        this.activeModalKey = key;
        this.showChanLegislativeModal(engine);
      }
    } else if (engine.phase === 'VETO_CONFIRM' && isLocalPres) {
      const key = `VETO_${engine.round}`;
      if (this.activeModalKey !== key) {
        this.activeModalKey = key;
        this.showVetoConfirmModal(engine);
      }
    } else if (engine.phase === 'GAME_OVER') {
      if (this.activeModalKey !== 'GAME_OVER') {
        this.activeModalKey = 'GAME_OVER';
        this.showGameOverModal(engine);
      }
    } else if (
      this.activeModalKey &&
      !this.activeModalKey.startsWith('INFO_') &&
      this.activeModalKey !== 'RULES'
    ) {
      this.activeModalKey = null;
      this.closeModal();
    }
  },

  showRoleModal(engine) {
    const human = engine.getPlayer(this.localPlayerId);
    const roleClass = human.role === ROLES.LIBERAL ? 'liberal' : human.role === ROLES.HITLER ? 'hitler' : 'fascist';

    let allyHtml = '';
    if (human.role === ROLES.FASCIST) {
      const allies = engine.players.filter((p) => p.id !== this.localPlayerId && p.role && p.role !== ROLES.LIBERAL);
      allyHtml = `
        <p style="color:#fca5a5;font-size:13px;margin-top:8px;">
          <strong>Your Secret Allies:</strong><br/>
          ${allies.map((a) => `${a.avatar} ${a.name} (${a.role})`).join(' • ')}
        </p>
      `;
    } else if (human.role === ROLES.HITLER) {
      allyHtml = `<p style="color:#fca5a5;font-size:13px;margin-top:8px;">In a 10-player game, you do <strong>not</strong> know who the other Fascists are—act Liberal and survive until 3+ Fascist policies are enacted!</p>`;
    } else {
      allyHtml = `<p style="font-size:13px;margin-top:8px;">You don't know anyone else's role. Watch votes and policy claims carefully!</p>`;
    }

    this.openModal(`
      <div style="text-align:center;">
        <div class="pill">THE COUNCIL GATHERS IN SHADOW</div>
        <h2>Your Sealed Dossier</h2>
        <p style="font-size:13px;margin-bottom:6px;">
          Ten strangers sit around the mahogany table. Trust no one until the votes are cast.
        </p>
      </div>

      <div class="dossier-stage">
        <div id="dossier-card" class="dossier-card">
          <div id="dossier-front" class="dossier-face dossier-front">
            <div class="wax-seal">🕯️</div>
            <div style="font-weight:700;color:var(--gold);letter-spacing:1.5px;font-size:14px;">CONFIDENTIAL</div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">Click to break the wax seal &amp; reveal your faction</div>
          </div>
          <div class="dossier-face dossier-back ${roleClass}">
            <div style="font-size:11px;letter-spacing:1.6px;text-transform:uppercase;opacity:0.85;">Party: ${human.party}</div>
            <div style="font-size:30px;font-weight:800;margin:6px 0;">${human.role}</div>
            ${allyHtml}
          </div>
        </div>
      </div>

      <button id="modal-reveal-btn" class="btn btn-primary" style="width:100%;">🕯️ Break the Seal &amp; Reveal Card</button>
      <button id="modal-start-btn" class="btn btn-primary hidden" style="width:100%;">Take My Seat &amp; Begin</button>
    `);

    const revealCard = () => {
      const card = document.getElementById('dossier-card');
      if (!card || card.classList.contains('flipped')) return;
      if (window.onCardRevealAudio) window.onCardRevealAudio();
      card.classList.add('flipped');
      document.getElementById('modal-reveal-btn').classList.add('hidden');
      setTimeout(() => {
        const startBtn = document.getElementById('modal-start-btn');
        if (startBtn) startBtn.classList.remove('hidden');
      }, 650);
    };

    document.getElementById('dossier-front').onclick = revealCard;
    document.getElementById('modal-reveal-btn').onclick = revealCard;

    document.getElementById('modal-start-btn').onclick = () => {
      this.activeModalKey = null;
      this.closeModal();
      engine.startAfterRoleReveal();
    };
  },

  showPresLegislativeModal(engine) {
    const tilesHtml = engine.drawnPolicies
      .map(
        (pol, idx) => `
        <div class="policy-tile ${pol.toLowerCase()}" data-discard="${idx}">
          <span style="font-size:30px;">${pol === POLICY.LIBERAL ? '🕊️' : '🦅'}</span>
          <span>${pol}</span>
          <span style="font-size:10px;opacity:0.8;">Discard</span>
        </div>
      `
      )
      .join('');

    this.openModal(`
      <h2>Presidential Legislative Session</h2>
      <p>You drew 3 policies. Choose <strong>1 policy to discard</strong>; the remaining 2 will be passed secretly to the Chancellor.</p>
      <div class="policy-choices">${tilesHtml}</div>
    `);

    document.querySelectorAll('[data-discard]').forEach((el) => {
      el.onclick = () => {
        const idx = Number(el.dataset.discard);
        this.activeModalKey = null;
        this.closeModal();
        engine.presidentDiscardPolicy(idx, this.localPlayerId);
      };
    });
  },

  showChanLegislativeModal(engine) {
    const tilesHtml = engine.chancellorPolicies
      .map(
        (pol, idx) => `
        <div class="policy-tile ${pol.toLowerCase()}" data-enact="${idx}">
          <span style="font-size:30px;">${pol === POLICY.LIBERAL ? '🕊️' : '🦅'}</span>
          <span>${pol}</span>
          <span style="font-size:10px;opacity:0.8;">Enact</span>
        </div>
      `
      )
      .join('');

    const vetoBtnHtml =
      engine.fascistPolicies >= 5 && !engine.vetoRejectedThisRound
        ? `<button id="modal-veto-btn" class="btn btn-danger" style="width:100%;margin-top:8px;">✋ Propose Veto (Discard Both)</button>`
        : '';

    this.openModal(`
      <h2>Chancellor Legislative Session</h2>
      <p>You received 2 policies from the President. Choose <strong>1 policy to enact</strong>.</p>
      <div class="policy-choices">${tilesHtml}</div>
      ${vetoBtnHtml}
    `);

    document.querySelectorAll('[data-enact]').forEach((el) => {
      el.onclick = () => {
        const idx = Number(el.dataset.enact);
        this.activeModalKey = null;
        this.closeModal();
        engine.chancellorEnactPolicy(idx, this.localPlayerId);
      };
    });

    const vetoBtn = document.getElementById('modal-veto-btn');
    if (vetoBtn) {
      vetoBtn.onclick = () => {
        this.activeModalKey = null;
        this.closeModal();
        engine.proposeVeto(this.localPlayerId);
      };
    }
  },

  showVetoConfirmModal(engine) {
    const chan = engine.getPlayer(engine.chancellorId);
    this.openModal(`
      <h2>Veto Proposed</h2>
      <p>Chancellor <strong>${chan.name}</strong> wants to Veto both policies. If you agree, both are discarded and the Election Tracker advances by 1.</p>
      <div style="display:flex;gap:12px;">
        <button id="veto-yes" class="btn btn-primary" style="flex:1;">Accept Veto</button>
        <button id="veto-no" class="btn btn-danger" style="flex:1;">Reject Veto</button>
      </div>
    `);
    document.getElementById('veto-yes').onclick = () => {
      this.activeModalKey = null;
      this.closeModal();
      engine.resolveVeto(true, this.localPlayerId);
    };
    document.getElementById('veto-no').onclick = () => {
      this.activeModalKey = null;
      this.closeModal();
      engine.resolveVeto(false, this.localPlayerId);
    };
  },

  showPrivateInfoModal(info) {
    this.activeModalKey = `INFO_${Date.now()}`;
    const color = info.party === PARTIES.LIBERAL ? '#60a5fa' : '#f87171';
    this.openModal(`
      <h2>${info.title}</h2>
      <p style="font-size:16px;color:${color};font-weight:700;">${info.message}</p>
      <button id="info-ok" class="btn btn-primary" style="width:100%;">Understood</button>
    `);
    document.getElementById('info-ok').onclick = () => {
      this.activeModalKey = null;
      this.closeModal();
    };
  },

  showGameOverModal(engine) {
    const rows = engine.players
      .map((p) => {
        const c = p.role === ROLES.LIBERAL ? '#60a5fa' : p.role === ROLES.HITLER ? '#ef4444' : '#fca5a5';
        return `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--border);font-size:13px;">
          <span>${p.avatar} ${p.name} ${p.isHuman ? '(You)' : ''} ${p.alive ? '' : '💀'}</span>
          <strong style="color:${c}">${p.role}</strong>
        </div>`;
      })
      .join('');

    this.openModal(`
      <h2>${engine.winner} Victory!</h2>
      <p>${engine.winReason}</p>
      <div style="max-height:240px;overflow-y:auto;margin-bottom:16px;">${rows}</div>
      <div style="display:flex;gap:10px;">
        <button id="btn-play-again" class="btn btn-primary" style="flex:1;">Play New 10-Player Table</button>
        <button id="btn-back-hall" class="btn btn-ghost" style="flex:1;">Back to Hall</button>
      </div>
    `);

    document.getElementById('btn-play-again').onclick = () => {
      this.closeModal();
      window.startNewGame();
    };
    document.getElementById('btn-back-hall').onclick = () => {
      this.closeModal();
      window.leaveGame();
    };
  },

  showRulesModal() {
    this.activeModalKey = 'RULES';
    this.openModal(`
      <h2>10-Player Secret Council Rules</h2>
      <p style="font-size:13px;">
        <strong>Factions:</strong> 6 Liberals vs 3 Fascists + 1 Secret Hitler. Fascists know each other and Hitler; Hitler does <em>not</em> know who the Fascists are.<br/><br/>
        <strong>Elections:</strong> Each round, the President nominates a Chancellor (term-limited: the previous Chancellor and previous President cannot be nominated while &gt;5 players are alive). Everyone votes Ja! or Nein! Majority (&gt;50%) passes. 3 failed elections in a row trigger <strong>Chaos</strong> (top policy enacted automatically).<br/><br/>
        <strong>Win Conditions:</strong><br/>
        • <strong>Liberals win</strong> by enacting 5 Liberal policies OR executing Hitler.<br/>
        • <strong>Fascists win</strong> by enacting 6 Fascist policies OR electing Hitler as Chancellor once 3+ Fascist policies are enacted.<br/><br/>
        <strong>9–10 Player Fascist Board Powers:</strong><br/>
        1st &amp; 2nd: Investigate Loyalty • 3rd: Special Election • 4th &amp; 5th: Execution (5th also unlocks Veto).
      </p>
      <button id="rules-close" class="btn btn-primary" style="width:100%;">Got It</button>
    `);
    document.getElementById('rules-close').onclick = () => {
      this.activeModalKey = null;
      this.closeModal();
    };
  },

  openModal(html) {
    const overlay = document.getElementById('modal-overlay');
    const card = document.getElementById('modal-card');
    card.innerHTML = html;
    overlay.classList.remove('hidden');
  },

  closeModal() {
    document.getElementById('modal-overlay').classList.add('hidden');
  },

  appendChat(msg) {
    const log = document.getElementById('chat-log');
    const div = document.createElement('div');
    div.className = `chat-msg ${msg.isSystem ? 'system' : ''}`;
    div.innerHTML = msg.isSystem
      ? msg.text
      : `<span class="sender">${msg.avatar || ''} ${msg.sender}:</span>${this.escapeHtml(msg.text)}`;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  },

  appendClaim(claim) {
    const log = document.getElementById('claims-log');
    const div = document.createElement('div');
    div.className = `claim-card ${claim.conflict ? 'conflict' : ''}`;
    div.innerHTML = `
      <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
        <strong>Round ${claim.round}: ${claim.presName} &amp; ${claim.chanName}</strong>
        <span style="color:${claim.enacted === POLICY.LIBERAL ? '#60a5fa' : '#f87171'};font-weight:700;">${claim.enacted}</span>
      </div>
      <div>Pres: "${claim.presText}"</div>
      <div>Chan: "${claim.chanText}"</div>
      ${claim.conflict ? '<div style="color:#fca5a5;font-weight:700;margin-top:4px;">⚠️ Claim Conflict!</div>' : ''}
    `;
    log.prepend(div);
  },

  showBubble(playerId, text) {
    const seat = document.querySelector(`.seat[data-player-id="${playerId}"]`);
    if (!seat) return;
    const existing = seat.querySelector('.speech-bubble');
    if (existing) existing.remove();

    const bubble = document.createElement('div');
    bubble.className = 'speech-bubble';
    bubble.textContent = text;
    seat.appendChild(bubble);
    setTimeout(() => bubble.remove(), 4200);
  },

  renderNotes(engine) {
    const list = document.getElementById('notes-list');
    list.innerHTML = '';
    const cycle = ['unknown', 'lib', 'fas', 'hit'];
    const labels = { unknown: 'Unknown', lib: 'Liberal', fas: 'Fascist', hit: 'Hitler?' };

    engine.players.forEach((p) => {
      if (p.id === this.localPlayerId) return;
      const state = this.notes[p.id] || 'unknown';
      const row = document.createElement('div');
      row.className = 'note-row';
      row.innerHTML = `
        <span>${p.avatar} ${p.name} ${p.alive ? '' : '💀'}</span>
        <button class="note-tag ${state === 'unknown' ? '' : state}">${labels[state]}</button>
      `;
      row.querySelector('button').onclick = () => {
        const next = cycle[(cycle.indexOf(state) + 1) % cycle.length];
        this.notes[p.id] = next;
        this.renderNotes(engine);
      };
      list.appendChild(row);
    });

    const human = engine.getPlayer(this.localPlayerId);
    document.getElementById('my-role-reminder').innerHTML =
      `Your Secret Role: <strong>${human.role}</strong> (${human.party} Party)`;
  },

  showWaitingRoomModal(roomCode, roster, isHost, onStart, onCancel) {
    this.activeModalKey = 'WAITING_ROOM';
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;

    const seatsHtml = Array.from({ length: 10 })
      .map((_, i) => {
        const p = roster[i];
        if (p) {
          return `<div class="waiting-seat"><span>👤 ${this.escapeHtml(p.name)}</span><span style="color:var(--gold);font-size:11px;">${i === 0 ? 'HOST' : 'READY'}</span></div>`;
        }
        return `<div class="waiting-seat ai"><span>🤖 AI Bot</span><span style="font-size:11px;">Auto-fill</span></div>`;
      })
      .join('');

    const hostControls = isHost
      ? `<button id="mp-start-btn" class="btn btn-primary" style="flex:1;">Start 10-Player Table (${roster.length} Human / ${10 - roster.length} AI)</button>`
      : `<div style="flex:1;text-align:center;color:var(--text-muted);font-size:13px;padding:8px;">Waiting for host to start...</div>`;

    this.openModal(`
      <div style="text-align:center;">
        <h2>Multiplayer Waiting Room</h2>
        <div class="room-code-pill">${roomCode}</div>
        <p style="font-size:12px;margin-bottom:8px;">Share this Room Code or copy the invite link for your friends:</p>
        <button id="mp-copy-link" class="btn" style="margin-bottom:10px;">📋 Copy Invite Link</button>
      </div>
      <div class="waiting-roster">${seatsHtml}</div>
      <div style="display:flex;gap:10px;align-items:center;">
        ${hostControls}
        <button id="mp-cancel-btn" class="btn btn-danger">Leave</button>
      </div>
    `);

    document.getElementById('mp-copy-link').onclick = () => {
      if (navigator.clipboard) navigator.clipboard.writeText(inviteUrl);
      document.getElementById('mp-copy-link').textContent = '✅ Link Copied!';
    };
    if (isHost) {
      document.getElementById('mp-start-btn').onclick = () => {
        this.activeModalKey = null;
        this.closeModal();
        onStart();
      };
    }
    document.getElementById('mp-cancel-btn').onclick = () => {
      this.activeModalKey = null;
      this.closeModal();
      onCancel();
    };
  },

  escapeHtml(str) {
    return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  },
};
