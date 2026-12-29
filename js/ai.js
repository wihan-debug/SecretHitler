// AI Deduction, Voting, Legislative Choices & Table Chatter

class AIMemory {
  constructor(players) {
    this.suspicion = {};
    players.forEach((p) => {
      this.suspicion[p.id] = 0; // Positive = more suspicious (looks Fascist)
    });
  }

  recordGovernment(presId, chanId, enacted, conflict) {
    if (enacted === POLICY.LIBERAL) {
      this.suspicion[presId] -= 1.2;
      this.suspicion[chanId] -= 1.5;
    } else {
      this.suspicion[presId] += 0.8;
      this.suspicion[chanId] += 1.0;
    }
    if (conflict) {
      this.suspicion[presId] += 2.2;
      this.suspicion[chanId] += 2.2;
    }
  }

  recordInvestigation(presId, targetId, actualParty, claimedParty) {
    if (claimedParty === PARTIES.FASCIST) {
      this.suspicion[targetId] += 4.0;
    } else {
      this.suspicion[targetId] -= 2.0;
    }
  }
}

const AI = {
  isFascistTeam(player) {
    return player.role === ROLES.FASCIST || player.role === ROLES.HITLER;
  },

  chooseChancellor(pres, eligible, engine) {
    const mem = engine.aiMemory.suspicion;
    const sorted = [...eligible].sort((a, b) => mem[a.id] - mem[b.id]);

    if (pres.role === ROLES.FASCIST) {
      // In Hitler Zone (3+ Fascist policies), try to nominate Hitler!
      if (engine.fascistPolicies >= 3) {
        const hitler = eligible.find((p) => p.role === ROLES.HITLER);
        if (hitler) return hitler;
      }
      // Otherwise pick a fellow Fascist or low-suspicion Liberal to blend in
      const ally = eligible.find((p) => p.role === ROLES.FASCIST);
      if (ally && Math.random() < 0.55) return ally;
      return sorted[0];
    }

    // Liberal or Hitler (who doesn't know teammates) picks lowest suspicion
    const topPool = sorted.slice(0, Math.min(3, sorted.length));
    return topPool[Math.floor(Math.random() * topPool.length)];
  },

  decideVote(ai, engine) {
    const pres = engine.getPlayer(engine.presidentId);
    const chan = engine.getPlayer(engine.chancellorId);
    const mem = engine.aiMemory.suspicion;

    // Early game (round 1-2): people mostly vote Ja to get info
    if (engine.round <= 2 && engine.electionTracker < 2) {
      return Math.random() < 0.8 ? 'Ja' : 'Nein';
    }

    // Never risk 3rd failed election unless desperate
    if (engine.electionTracker === 2 && ai.role === ROLES.LIBERAL) {
      return Math.random() < 0.75 ? 'Ja' : 'Nein';
    }

    if (ai.role === ROLES.FASCIST) {
      // Vote Ja if Hitler is Chancellor in Hitler Zone!
      if (engine.fascistPolicies >= 3 && chan.role === ROLES.HITLER) return 'Ja';
      // Vote Ja if both or either is Fascist ally
      if (this.isFascistTeam(pres) || this.isFascistTeam(chan)) {
        return Math.random() < 0.85 ? 'Ja' : 'Nein';
      }
      return Math.random() < 0.45 ? 'Ja' : 'Nein';
    }

    // Liberal & Hitler logic: evaluate suspicion of Pres + Chan
    const combinedSusp = mem[pres.id] + mem[chan.id];
    if (engine.fascistPolicies >= 3 && combinedSusp > 1.2) {
      return 'Nein';
    }
    if (combinedSusp > 2.4) return 'Nein';
    if (combinedSusp < 0.2) return 'Ja';

    return Math.random() < 0.62 ? 'Ja' : 'Nein';
  },

  generateVoteChatter(ai, vote, engine) {
    const chan = engine.getPlayer(engine.chancellorId);
    const pres = engine.getPlayer(engine.presidentId);
    if (vote === 'Ja') {
      const lines = [
        `I'll give ${pres.name} & ${chan.name} a shot.`,
        `Voting Ja — let's see what they pass.`,
        `Seems fine to me, Ja.`,
        `Let's keep the table moving. Ja!`,
      ];
      return lines[Math.floor(Math.random() * lines.length)];
    } else {
      const lines = [
        `I don't trust this ticket. Nein.`,
        `Too risky right now — Nein!`,
        `Something feels off about ${chan.name}, voting Nein.`,
        `Nein from me, let's rotate the Presidency.`,
      ];
      return lines[Math.floor(Math.random() * lines.length)];
    }
  },

  presidentDiscard(pres, drawn, engine) {
    const libIdx = drawn.indexOf(POLICY.LIBERAL);
    const fasIdx = drawn.indexOf(POLICY.FASCIST);

    if (pres.role === ROLES.LIBERAL) {
      // Liberals always discard Fascist if they have one
      return fasIdx !== -1 ? fasIdx : 0;
    }

    if (pres.role === ROLES.HITLER) {
      // Hitler tries to look Liberal early, plays Fascist later
      if (engine.fascistPolicies < 2 && Math.random() < 0.5 && fasIdx !== -1) {
        return fasIdx;
      }
      return libIdx !== -1 ? libIdx : 0;
    }

    // Regular Fascist: usually discards Liberal to force Fascist
    if (libIdx !== -1) {
      // Occasionally pass 1L 1F to build trust early
      if (engine.fascistPolicies < 2 && Math.random() < 0.22 && fasIdx !== -1) {
        return fasIdx;
      }
      return libIdx;
    }
    return 0;
  },

  chancellorEnact(chan, hand, engine) {
    const libIdx = hand.indexOf(POLICY.LIBERAL);
    const fasIdx = hand.indexOf(POLICY.FASCIST);

    if (chan.role === ROLES.LIBERAL) {
      return libIdx !== -1 ? libIdx : 0;
    }

    if (chan.role === ROLES.HITLER) {
      // Hitler often enacts Liberal if offered early to stay unsuspected
      if (libIdx !== -1 && engine.fascistPolicies < 3 && Math.random() < 0.6) {
        return libIdx;
      }
      return fasIdx !== -1 ? fasIdx : 0;
    }

    // Regular Fascist enacts Fascist
    return fasIdx !== -1 ? fasIdx : 0;
  },

  shouldProposeVeto(chan, hand) {
    if (chan.role === ROLES.LIBERAL) {
      // Liberal Chancellor vetoes if handed 2 Fascist policies
      return hand.every((p) => p === POLICY.FASCIST);
    }
    // Fascist vetoes if handed 2 Liberal policies
    return hand.every((p) => p === POLICY.LIBERAL);
  },

  shouldAcceptVeto(pres, presSaw) {
    if (pres.role === ROLES.LIBERAL) {
      return presSaw.filter((p) => p === POLICY.FASCIST).length >= 2;
    }
    return presSaw.filter((p) => p === POLICY.LIBERAL).length >= 2;
  },

  generatePresClaim(pres, saw, enacted) {
    const trueLib = saw.filter((p) => p === POLICY.LIBERAL).length;
    const trueFas = 3 - trueLib;

    if (pres.isHuman || pres.role === ROLES.LIBERAL || pres.role === ROLES.HITLER) {
      // Report truthfully what they saw
      const pLib = Math.min(2, trueLib);
      return {
        passedLib: pLib,
        text: `I drew ${trueLib}L ${trueFas}F and passed ${pLib}L ${2 - pLib}F.`,
      };
    }

    // Fascist President: if they forced F by discarding L, they often lie and say "I drew 3F!"
    if (enacted === POLICY.FASCIST && trueLib >= 1 && Math.random() < 0.75) {
      return {
        passedLib: 0,
        text: `I drew 0L 3F! Nothing I could do.`,
      };
    }

    const pLib = Math.min(2, trueLib);
    return {
      passedLib: pLib,
      text: `I drew ${trueLib}L ${trueFas}F and passed ${pLib}L ${2 - pLib}F.`,
    };
  },

  generateChanClaim(chan, saw, enacted) {
    const trueLib = saw.filter((p) => p === POLICY.LIBERAL).length;
    const trueFas = 2 - trueLib;

    if (chan.isHuman || chan.role === ROLES.LIBERAL || chan.role === ROLES.HITLER) {
      return {
        gotLib: trueLib,
        text: `I received ${trueLib}L ${trueFas}F and enacted ${enacted}.`,
      };
    }

    // Fascist Chancellor who discarded a Liberal to enact Fascist will claim 2F!
    if (enacted === POLICY.FASCIST && trueLib >= 1 && Math.random() < 0.8) {
      return {
        gotLib: 0,
        text: `I was handed 0L 2F! No choice.`,
      };
    }

    return {
      gotLib: trueLib,
      text: `I received ${trueLib}L ${trueFas}F and enacted ${enacted}.`,
    };
  },

  chooseExecutiveTarget(pres, power, engine) {
    const eligible = engine.getEligiblePowerTargets();
    if (eligible.length === 0) return null;
    const mem = engine.aiMemory.suspicion;

    if (power === 'SPECIAL_ELECTION') {
      if (pres.role === ROLES.FASCIST) {
        const ally = eligible.find((p) => p.role === ROLES.FASCIST);
        if (ally) return ally;
      }
      return [...eligible].sort((a, b) => mem[a.id] - mem[b.id])[0];
    }

    // INVESTIGATE or EXECUTE
    if (pres.role === ROLES.FASCIST) {
      // Target Liberals (never execute Hitler or fellow Fascists)
      const liberals = eligible.filter((p) => p.role === ROLES.LIBERAL);
      if (liberals.length > 0) {
        return liberals[Math.floor(Math.random() * liberals.length)];
      }
    }

    // Liberal or Hitler targets highest suspicion
    return [...eligible].sort((a, b) => mem[b.id] - mem[a.id])[0];
  },

  claimInvestigation(pres, target) {
    if (pres.role === ROLES.FASCIST) {
      // Fascist might clear a fellow Fascist/Hitler as Liberal, or frame a Liberal as Fascist
      if (target.role !== ROLES.LIBERAL) return PARTIES.LIBERAL;
      return Math.random() < 0.5 ? PARTIES.FASCIST : PARTIES.LIBERAL;
    }
    return target.party;
  },
};
