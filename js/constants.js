// 10-Player Secret Hitler Constants & Virtual World Generators

const ROLES = {
  LIBERAL: 'Liberal',
  FASCIST: 'Fascist',
  HITLER: 'Hitler',
};

const PARTIES = {
  LIBERAL: 'Liberal',
  FASCIST: 'Fascist',
};

const POLICY = {
  LIBERAL: 'Liberal',
  FASCIST: 'Fascist',
};

// Standard 10-player distribution: 6 Liberals, 3 Fascists, 1 Hitler
const ROLE_DISTRIBUTION_10 = [
  ROLES.LIBERAL, ROLES.LIBERAL, ROLES.LIBERAL,
  ROLES.LIBERAL, ROLES.LIBERAL, ROLES.LIBERAL,
  ROLES.FASCIST, ROLES.FASCIST, ROLES.FASCIST,
  ROLES.HITLER,
];

// Standard 17-tile policy deck: 6 Liberal, 11 Fascist
const DECK_COMPOSITION = {
  Liberal: 6,
  Fascist: 11,
};

// 9-10 Player Fascist Board Executive Powers (1-indexed by enacted Fascist policies)
const FASCIST_POWERS_10 = {
  1: 'INVESTIGATE',
  2: 'INVESTIGATE',
  3: 'SPECIAL_ELECTION',
  4: 'EXECUTE',
  5: 'EXECUTE', // Also unlocks Veto Power
  6: 'WIN',
};

const AVATARS = [
  '🦊', '🦉', '🐺', '🦁', '🦅', '🐍', '🦌', '🐻', '🦡', '🦢',
  '🎭', '🎩', '🕵️', '🧐', '🕶️', '👑', '⚖️', '🕯️', '🗝️', '📜',
];

const RANDOM_HANDLES = [
  'Vesper', 'Kael', 'Mireille', 'Soren', 'Nyx', 'Octavia', 'Dorian', 'Zara',
  'Cassian', 'Lyra', 'Gideon', 'Isolde', 'Rowan', 'Theron', 'Elara', 'Bram',
  'Freya', 'Lucian', 'Maeve', 'Corvus', 'Astrid', 'Julian', 'Sylvia', 'Nikolai',
];

const PERSONALITIES = [
  'analytical', // focuses on claim conflicts & math
  'skeptic',    // tends to Nein questionable governments
  'diplomat',   // tries to build consensus and read tone
  'bold',       // makes strong accusations and decisive votes
];

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateVirtualTables() {
  const roomNames = [
    'Grand Rotunda #104',
    'Obsidian Lounge #217',
    'Velvet Parlor #088',
    'Clockwork Hall #312',
    'Marble Chamber #045',
    'Lantern Room #509',
  ];
  return roomNames.map((name, idx) => {
    const seated = idx === 0 ? 9 : 6 + Math.floor(Math.random() * 4);
    return {
      id: `table-${idx + 1}`,
      name,
      seated: Math.min(9, seated),
      capacity: 10,
      speed: idx % 2 === 0 ? 'Standard' : 'Brisk',
    };
  });
}

function createTablePlayers(humanRosterOrName) {
  const roster = Array.isArray(humanRosterOrName)
    ? humanRosterOrName.slice(0, 10)
    : [{ name: (humanRosterOrName || 'Citizen').trim() || 'Citizen', peerId: 'local' }];

  const aiNeeded = 10 - roster.length;
  const handles = shuffle(RANDOM_HANDLES).slice(0, aiNeeded);
  const avatars = shuffle(AVATARS).slice(0, 10);
  const roles = shuffle(ROLE_DISTRIBUTION_10);

  const players = [];
  for (let i = 0; i < 10; i++) {
    const isHuman = i < roster.length;
    const name = isHuman
      ? (roster[i].name || `Player ${i + 1}`).trim() || `Player ${i + 1}`
      : handles[i - roster.length];

    players.push({
      id: i,
      name,
      avatar: avatars[i],
      isHuman,
      peerId: isHuman ? roster[i].peerId : null,
      personality: isHuman ? 'human' : PERSONALITIES[i % PERSONALITIES.length],
      role: roles[i],
      party: roles[i] === ROLES.LIBERAL ? PARTIES.LIBERAL : PARTIES.FASCIST,
      alive: true,
      investigatedBy: null,
    });
  }

  return players;
}
