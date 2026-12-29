// Complete 10-Player Secret Hitler Rules Engine

class SecretCouncilEngine {
  constructor(tableName, humanName, callbacks) {
    this.tableName = tableName;
    this.callbacks = callbacks; // { onStateChange, onChat, onClaim, onBubble, onPrivateInfo, onSound }
    this.players = createTablePlayers(humanName);

    this.drawPile = this.createShuffledDeck();
    this.discardPile = [];

    this.liberalPolicies = 0;
    this.fascistPolicies = 0;
    this.electionTracker = 0;

    this.round = 1;
    this.phase = 'ROLE_REVEAL'; // ROLE_REVEAL, NOMINATION, DISCUSSION, VOTING, LEGISLATIVE_PRES, LEGISLATIVE_CHAN, VETO_CONFIRM, EXECUTIVE, GAME_OVER
    this.winner = null; // 'Liberal' | 'Fascist'
    this.winReason = '';

    this.presidentId = 0; // Start with random or seat 0; let's pick random starting candidate
    this.presidentId = Math.floor(Math.random() * 10);
    this.chancellorId = null;

    this.lastPresidentId = null;
    this.lastChancellorId = null;
    this.specialElectionReturnId = null; // Stores next normal president after a Special Election

    this.votes = {}; // playerId -> 'Ja' | 'Nein'
    this.drawnPolicies = [];
    this.chancellorPolicies = [];
    this.lastGovernmentPolicies = { presSaw: [], chanSaw: [], enacted: null };

    this.pendingPower = null; // 'INVESTIGATE' | 'SPECIAL_ELECTION' | 'EXECUTE'
    this.vetoRejectedThisRound = false;

    this.claims = [];
    this.aiMemory = new AIMemory(this.players);
    this.timers = [];
  }

  destroy() {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
  }

  schedule(fn, ms) {
    const id = setTimeout(() => {
      if (this.phase === 'GAME_OVER') return;
      fn();
    }, ms);
    this.timers.push(id);
    return id;
  }

  createShuffledDeck() {
    const deck = [];
    for (let i = 0; i < DECK_COMPOSITION.Liberal; i++) deck.push(POLICY.LIBERAL);
    for (let i = 0; i < DECK_COMPOSITION.Fascist; i++) deck.push(POLICY.FASCIST);
    return shuffle(deck);
  }

  ensureDeckHas(count) {
    if (this.drawPile.length < count) {
      this.drawPile = shuffle([...this.drawPile, ...this.discardPile]);
      this.discardPile = [];
      this.systemChat('🔄 Policy deck reshuffled from discard pile.');
    }
  }

  getAlivePlayers() {
    return this.players.filter((p) => p.alive);
  }

  getPlayer(id) {
    return this.players.find((p) => p.id === id);
  }

  getEligibleChancellors() {
    const alive = this.getAlivePlayers();
    const aliveCount = alive.length;
    return alive.filter((p) => {
      if (p.id === this.presidentId) return false;
      if (p.id === this.lastChancellorId) return false;
      if (aliveCount > 5 && p.id === this.lastPresidentId) return false;
      return true;
    });
  }

  systemChat(text) {
    this.callbacks.onChat({ sender: 'SYSTEM', text, isSystem: true });
  }

  playerChat(playerId, text) {
    const p = this.getPlayer(playerId);
    if (!p) return;
    this.callbacks.onChat({ sender: p.name, avatar: p.avatar, text, isSystem: false, playerId });
    this.callbacks.onBubble(playerId, text);
  }

  emit() {
    this.callbacks.onStateChange(this);
  }

  // Called when human clicks "I Understand My Role"
  startAfterRoleReveal() {
    if (this.phase !== 'ROLE_REVEAL') return;
    this.systemChat(`🏛️ All 10 players are seated at ${this.tableName}. Round 1 begins!`);
    this.beginNominationPhase();
  }

  beginNominationPhase() {
    this.phase = 'NOMINATION';
    this.chancellorId = null;
    this.votes = {};
    this.vetoRejectedThisRound = false;
    const pres = this.getPlayer(this.presidentId);
    this.systemChat(`👑 Round ${this.round}: ${pres.name} is the Presidential Candidate.`);
    this.emit();

    if (!pres.isHuman) {
      this.schedule(() => {
        const eligible = this.getEligibleChancellors();
        const pick = AI.chooseChancellor(pres, eligible, this);
        this.nominateChancellor(pick.id);
      }, 1100);
    }
  }

  nominateChancellor(targetId, actorId = this.presidentId) {
    if (this.phase !== 'NOMINATION' || actorId !== this.presidentId) return;
    const eligible = this.getEligibleChancellors();
    if (!eligible.some((p) => p.id === targetId)) return;

    this.chancellorId = targetId;
    const pres = this.getPlayer(this.presidentId);
    const chan = this.getPlayer(this.chancellorId);
    this.systemChat(`📜 ${pres.name} nominated ${chan.name} for Chancellor.`);
    this.phase = 'VOTING';
    this.votes = {};
    this.callbacks.onSound('gavel');
    this.emit();

    // AI players discuss briefly & cast votes
    this.runAIVotes();
  }

  runAIVotes() {
    const aliveAIs = this.getAlivePlayers().filter((p) => !p.isHuman);
    aliveAIs.forEach((ai, idx) => {
      this.schedule(() => {
        if (this.phase !== 'VOTING') return;
        const vote = AI.decideVote(ai, this);
        this.votes[ai.id] = vote;

        // Occasional pre-vote table chatter
        if (idx % 3 === 0) {
          const line = AI.generateVoteChatter(ai, vote, this);
          if (line) this.playerChat(ai.id, line);
        }

        this.checkAllVotesIn();
      }, 450 + idx * 220);
    });

    // If no alive humans, check immediately after AIs finish
    const anyAliveHuman = this.getAlivePlayers().some((p) => p.isHuman);
    if (!anyAliveHuman) {
      this.schedule(() => this.checkAllVotesIn(), 450 + aliveAIs.length * 240);
    }
  }

  castVote(playerId, vote) {
    if (this.phase !== 'VOTING') return;
    const voter = this.getPlayer(playerId);
    if (!voter || !voter.alive || this.votes[playerId]) return;
    if (vote !== 'Ja' && vote !== 'Nein') return;
    this.votes[playerId] = vote;
    this.callbacks.onSound('click');
    this.emit();
    this.checkAllVotesIn();
  }

  castHumanVote(vote) {
    this.castVote(0, vote);
  }

  checkAllVotesIn() {
    if (this.phase !== 'VOTING') return;
    const alive = this.getAlivePlayers();
    const allVoted = alive.every((p) => this.votes[p.id] === 'Ja' || this.votes[p.id] === 'Nein');
    if (!allVoted) return;

    const jaCount = alive.filter((p) => this.votes[p.id] === 'Ja').length;
    const neinCount = alive.length - jaCount;
    const passed = jaCount > alive.length / 2;

    this.systemChat(`🗳️ Vote Result: ${jaCount} Ja! — ${neinCount} Nein! (${passed ? 'PASSED' : 'FAILED'})`);
    this.emit();

    this.schedule(() => {
      if (passed) {
        this.onElectionPassed();
      } else {
        this.onElectionFailed();
      }
    }, 1500);
  }

  onElectionPassed() {
    const chan = this.getPlayer(this.chancellorId);

    // Check Hitler Zone win condition
    if (this.fascistPolicies >= 3 && chan.role === ROLES.HITLER) {
      this.endGame(
        PARTIES.FASCIST,
        `${chan.name} (Secret Hitler) was elected Chancellor with 3+ Fascist policies enacted!`
      );
      return;
    }

    this.electionTracker = 0;
    this.lastPresidentId = this.presidentId;
    this.lastChancellorId = this.chancellorId;

    this.ensureDeckHas(3);
    this.drawnPolicies = [this.drawPile.pop(), this.drawPile.pop(), this.drawPile.pop()];
    this.lastGovernmentPolicies = { presSaw: [...this.drawnPolicies], chanSaw: [], enacted: null };

    this.phase = 'LEGISLATIVE_PRES';
    this.emit();

    const pres = this.getPlayer(this.presidentId);
    if (!pres.isHuman) {
      this.schedule(() => {
        const discardIdx = AI.presidentDiscard(pres, this.drawnPolicies, this);
        this.presidentDiscardPolicy(discardIdx);
      }, 1100);
    }
  }

  onElectionFailed() {
    this.electionTracker += 1;
    this.callbacks.onSound('fail');

    if (this.electionTracker >= 3) {
      this.systemChat('💥 CHAOS! 3 failed elections in a row — enacting the top policy automatically!');
      this.ensureDeckHas(1);
      const topPolicy = this.drawPile.pop();
      this.electionTracker = 0;
      this.lastPresidentId = null;
      this.lastChancellorId = null;
      this.enactPolicy(topPolicy, true);
      return;
    }

    this.advancePresident();
    this.beginNominationPhase();
  }

  presidentDiscardPolicy(index, actorId = this.presidentId) {
    if (this.phase !== 'LEGISLATIVE_PRES' || actorId !== this.presidentId) return;
    if (index < 0 || index >= this.drawnPolicies.length) return;

    const discarded = this.drawnPolicies.splice(index, 1)[0];
    this.discardPile.push(discarded);
    this.chancellorPolicies = [...this.drawnPolicies];
    this.lastGovernmentPolicies.chanSaw = [...this.chancellorPolicies];

    this.phase = 'LEGISLATIVE_CHAN';
    this.emit();

    const chan = this.getPlayer(this.chancellorId);
    if (!chan.isHuman) {
      this.schedule(() => {
        if (this.fascistPolicies >= 5 && !this.vetoRejectedThisRound && AI.shouldProposeVeto(chan, this.chancellorPolicies)) {
          this.proposeVeto();
        } else {
          const enactIdx = AI.chancellorEnact(chan, this.chancellorPolicies, this);
          this.chancellorEnactPolicy(enactIdx);
        }
      }, 1100);
    }
  }

  proposeVeto(actorId = this.chancellorId) {
    if (this.phase !== 'LEGISLATIVE_CHAN' || actorId !== this.chancellorId || this.fascistPolicies < 5 || this.vetoRejectedThisRound) return;
    const chan = this.getPlayer(this.chancellorId);
    this.systemChat(`✋ Chancellor ${chan.name} proposed a VETO!`);
    this.phase = 'VETO_CONFIRM';
    this.emit();

    const pres = this.getPlayer(this.presidentId);
    if (!pres.isHuman) {
      this.schedule(() => {
        const accept = AI.shouldAcceptVeto(pres, this.lastGovernmentPolicies.presSaw);
        this.resolveVeto(accept, pres.id);
      }, 1000);
    }
  }

  resolveVeto(accepted, actorId = this.presidentId) {
    if (this.phase !== 'VETO_CONFIRM' || actorId !== this.presidentId) return;
    const pres = this.getPlayer(this.presidentId);
    if (accepted) {
      this.systemChat(`🚫 President ${pres.name} ACCEPTED the Veto. Both policies discarded.`);
      this.discardPile.push(...this.chancellorPolicies);
      this.chancellorPolicies = [];
      this.onElectionFailed(); // Advances election tracker by 1 (and triggers Chaos if 3)
    } else {
      this.systemChat(`⚖️ President ${pres.name} REJECTED the Veto. Chancellor must enact a policy.`);
      this.vetoRejectedThisRound = true;
      this.phase = 'LEGISLATIVE_CHAN';
      this.emit();

      const chan = this.getPlayer(this.chancellorId);
      if (!chan.isHuman) {
        this.schedule(() => {
          const enactIdx = AI.chancellorEnact(chan, this.chancellorPolicies, this);
          this.chancellorEnactPolicy(enactIdx);
        }, 900);
      }
    }
  }

  chancellorEnactPolicy(index, actorId = this.chancellorId) {
    if (this.phase !== 'LEGISLATIVE_CHAN' || actorId !== this.chancellorId) return;
    if (index < 0 || index >= this.chancellorPolicies.length) return;

    const enacted = this.chancellorPolicies.splice(index, 1)[0];
    const discarded = this.chancellorPolicies.pop();
    if (discarded) this.discardPile.push(discarded);

    this.lastGovernmentPolicies.enacted = enacted;
    this.enactPolicy(enacted, false);
  }

  enactPolicy(policy, isChaos) {
    if (policy === POLICY.LIBERAL) {
      this.liberalPolicies += 1;
      this.callbacks.onSound('liberal');
      this.systemChat(`🕊️ A LIBERAL policy was enacted! (${this.liberalPolicies}/5)`);
    } else {
      this.fascistPolicies += 1;
      this.callbacks.onSound('fascist');
      this.systemChat(`🦅 A FASCIST policy was enacted! (${this.fascistPolicies}/6)`);
    }

    if (!isChaos) {
      this.generateGovernmentClaims(policy);
    }

    // Check immediate policy win conditions
    if (this.liberalPolicies >= 5) {
      this.endGame(PARTIES.LIBERAL, '5 Liberal policies have been enacted!');
      return;
    }
    if (this.fascistPolicies >= 6) {
      this.endGame(PARTIES.FASCIST, '6 Fascist policies have been enacted!');
      return;
    }

    // Trigger Executive Action if Fascist policy enacted by government
    if (!isChaos && policy === POLICY.FASCIST) {
      const power = FASCIST_POWERS_10[this.fascistPolicies];
      if (power && power !== 'WIN') {
        this.pendingPower = power;
        this.phase = 'EXECUTIVE';
        const pres = this.getPlayer(this.presidentId);
        this.systemChat(`⚡ Executive Power unlocked: ${pres.name} must ${this.formatPowerName(power)}!`);
        this.emit();

        if (!pres.isHuman) {
          this.schedule(() => {
            const target = AI.chooseExecutiveTarget(pres, power, this);
            if (target) this.executePower(target.id);
          }, 1200);
        }
        return;
      }
    }

    this.advancePresident();
    this.beginNominationPhase();
  }

  formatPowerName(power) {
    if (power === 'INVESTIGATE') return 'Investigate Loyalty';
    if (power === 'SPECIAL_ELECTION') return 'Call a Special Election';
    if (power === 'EXECUTE') return 'Execute a Player';
    return power;
  }

  generateGovernmentClaims(enacted) {
    const pres = this.getPlayer(this.presidentId);
    const chan = this.getPlayer(this.chancellorId);
    const presClaim = AI.generatePresClaim(pres, this.lastGovernmentPolicies.presSaw, enacted);
    const chanClaim = AI.generateChanClaim(chan, this.lastGovernmentPolicies.chanSaw, enacted);

    const conflict = presClaim.passedLib !== chanClaim.gotLib;
    const claimEntry = {
      round: this.round,
      presName: pres.name,
      chanName: chan.name,
      enacted,
      presText: presClaim.text,
      chanText: chanClaim.text,
      conflict,
    };
    this.claims.unshift(claimEntry);
    this.callbacks.onClaim(claimEntry);

    this.playerChat(pres.id, presClaim.text);
    this.schedule(() => {
      this.playerChat(chan.id, chanClaim.text);
      if (conflict) {
        this.systemChat(`⚠️ CONFLICT DETECTED between ${pres.name} and ${chan.name}!`);
      }
    }, 550);

    // Update AI memory with this government & conflict
    this.aiMemory.recordGovernment(pres.id, chan.id, enacted, conflict);
  }

  getEligiblePowerTargets() {
    const aliveOthers = this.getAlivePlayers().filter((p) => p.id !== this.presidentId);
    if (this.pendingPower === 'INVESTIGATE') {
      const uninvestigated = aliveOthers.filter((p) => p.investigatedBy === null);
      return uninvestigated.length > 0 ? uninvestigated : aliveOthers;
    }
    return aliveOthers;
  }

  executePower(targetId, actorId = this.presidentId) {
    if (this.phase !== 'EXECUTIVE' || actorId !== this.presidentId) return;
    const pres = this.getPlayer(this.presidentId);
    const target = this.getPlayer(targetId);
    if (!target || !target.alive || target.id === pres.id) return;

    const power = this.pendingPower;
    this.pendingPower = null;

    if (power === 'INVESTIGATE') {
      target.investigatedBy = pres.id;
      this.systemChat(`🔍 ${pres.name} investigated ${target.name}'s party membership.`);
      if (pres.isHuman) {
        this.callbacks.onPrivateInfo({
          targetPlayerId: pres.id,
          title: `Investigation Result: ${target.name}`,
          party: target.party,
          message: `${target.name} belongs to the ${target.party} party.`,
        });
      } else {
        const claimedParty = AI.claimInvestigation(pres, target);
        this.aiMemory.recordInvestigation(pres.id, target.id, target.party, claimedParty);
        this.schedule(() => {
          this.playerChat(pres.id, `I investigated ${target.name} — they are ${claimedParty}!`);
        }, 500);
      }
      this.advancePresident();
      this.beginNominationPhase();
    } else if (power === 'SPECIAL_ELECTION') {
      this.systemChat(`👑 ${pres.name} called a Special Election and chose ${target.name} as the next President!`);
      this.specialElectionReturnId = this.getNextAliveId(this.presidentId);
      this.presidentId = target.id;
      this.round += 1;
      this.beginNominationPhase();
    } else if (power === 'EXECUTE') {
      target.alive = false;
      this.callbacks.onSound('execute');
      this.systemChat(`💀 ${pres.name} EXECUTED ${target.name}!`);
      if (target.role === ROLES.HITLER) {
        this.endGame(PARTIES.LIBERAL, `${target.name} was Secret Hitler and has been executed!`);
        return;
      }
      this.advancePresident();
      this.beginNominationPhase();
    }
  }

  getNextAliveId(fromId) {
    let idx = fromId;
    for (let step = 0; step < 10; step++) {
      idx = (idx + 1) % 10;
      if (this.players[idx].alive) return idx;
    }
    return fromId;
  }

  advancePresident() {
    this.round += 1;
    if (this.specialElectionReturnId !== null) {
      const candidate = this.getPlayer(this.specialElectionReturnId);
      this.presidentId = candidate && candidate.alive
        ? candidate.id
        : this.getNextAliveId(this.specialElectionReturnId);
      this.specialElectionReturnId = null;
    } else {
      this.presidentId = this.getNextAliveId(this.presidentId);
    }
  }

  endGame(winner, reason) {
    this.phase = 'GAME_OVER';
    this.winner = winner;
    this.winReason = reason;
    this.systemChat(`🏁 GAME OVER — ${winner.toUpperCase()} VICTORY! ${reason}`);
    this.callbacks.onSound(winner === PARTIES.LIBERAL ? 'liberal' : 'fascist');
    this.emit();
  }
}
