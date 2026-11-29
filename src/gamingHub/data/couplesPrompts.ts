// Handcrafted prompts for Couples Games (1–6)

export const MIND_SYNC_PROMPTS: Array<{ id: string; prompt: string; placeholder: string }> = [
  { id: 'ms1', prompt: 'Our ultimate comfort food on a rainy Friday night?', placeholder: 'e.g., Ramen, pizza, homemade pasta...' },
  { id: 'ms2', prompt: 'If we could teleport anywhere for a 48-hour weekend right now, where?', placeholder: 'e.g., Kyoto, Amalfi Coast, cabin in the woods...' },
  { id: 'ms3', prompt: 'One song that instantly reminds you of us?', placeholder: 'e.g., Song title or artist...' },
  { id: 'ms4', prompt: 'Who takes longer to get ready before going out?', placeholder: 'e.g., Me, or partner’s name...' },
  { id: 'ms5', prompt: 'Our ideal Sunday morning starts with...?', placeholder: 'e.g., Coffee in bed, pancakes, sleeping in...' },
  { id: 'ms6', prompt: 'If we adopted a pet tomorrow, what would we name it?', placeholder: 'e.g., Mochi, Biscuit, Luna...' },
  { id: 'ms7', prompt: 'The movie genre we always agree on without arguing?', placeholder: 'e.g., Sci-fi, thriller, rom-com...' },
  { id: 'ms8', prompt: 'What small habit of mine secretly makes you smile?', placeholder: 'e.g., Singing in the shower, making tea...' },
];

export const DECODE_MY_MIND_IDEAS: Array<{ category: string; example: string }> = [
  { category: 'Favorite Shared Memory', example: 'Getting caught in the rain on our walk' },
  { category: 'Secret Craving Right Now', example: 'Warm chocolate chip cookies' },
  { category: 'Dream Trip Together', example: 'Northern Lights in Iceland' },
  { category: 'First Impression of You', example: 'Your laugh across the room' },
  { category: 'Comfort Movie / Show', example: 'Spirited Away' },
];

export interface FateScenario {
  id: string;
  chapter: string;
  title: string;
  description: string;
  options: [
    { id: 'A'; label: string; vibe: string },
    { id: 'B'; label: string; vibe: string },
    { id: 'C'; label: string; vibe: string }
  ];
}

export const CHOOSE_OUR_FATE_SCENARIOS: FateScenario[] = [
  {
    id: 'cf1',
    chapter: 'Chapter 1 · The Surprise Envelope',
    title: 'Two Mystery Tickets Arrive',
    description: 'You find an envelope with two free tickets for tonight. Which envelope do you both rip open?',
    options: [
      { id: 'A', label: 'Rooftop Stargazing & Acoustic Jazz', vibe: 'Romantic & Cozy' },
      { id: 'B', label: 'Midnight Street Food Tour', vibe: 'Adventurous & Chaotic' },
      { id: 'C', label: 'Private Arcade Lock-In All Night', vibe: 'Playful & Nostalgic' },
    ],
  },
  {
    id: 'cf2',
    chapter: 'Chapter 2 · The Plot Twist',
    title: 'A Sudden Downpour Hits',
    description: 'Right after dinner, a warm summer storm rolls in and your ride is 30 minutes away.',
    options: [
      { id: 'A', label: 'Duck into a tiny bookstore and pick books for each other', vibe: 'Thoughtful' },
      { id: 'B', label: 'Run through the rain laughing to the nearest dessert spot', vibe: 'Movie Moment' },
      { id: 'C', label: 'Find a cozy booth at a 24-hour diner for milkshakes', vibe: 'Classic Comfort' },
    ],
  },
  {
    id: 'cf3',
    chapter: 'Chapter 3 · Dream Home Choice',
    title: 'One Splurge Upgrade',
    description: 'You are designing your dream place together and get one totally free luxury upgrade.',
    options: [
      { id: 'A', label: 'Sunlit conservatory with plants and a reading hammock', vibe: 'Peaceful Sanctuary' },
      { id: 'B', label: 'Home theater room with a popcorn bar', vibe: 'Cozy Nights In' },
      { id: 'C', label: 'Chef’s outdoor patio with a wood-fired pizza oven', vibe: 'Host & Feast' },
    ],
  },
  {
    id: 'cf4',
    chapter: 'Chapter 4 · The Time Machine',
    title: 'One Day to Relive or Preview',
    description: 'A golden watch gives you one single trip through time together.',
    options: [
      { id: 'A', label: 'Relive the exact day we first met from the start', vibe: 'Origin Story' },
      { id: 'B', label: 'Jump 10 years forward for one sunset dinner', vibe: 'Future Peek' },
      { id: 'C', label: 'Pause today for an extra 24 uninterrupted hours', vibe: 'Present Moment' },
    ],
  },
  {
    id: 'cf5',
    chapter: 'Chapter 5 · The Grand Finale',
    title: 'A Year-Long Sabbatical',
    description: 'You win a fully funded year off work together. How do you spend it?',
    options: [
      { id: 'A', label: 'Rent a cottage by the sea and slow down completely', vibe: 'Slow Living' },
      { id: 'B', label: 'Backpack across 12 countries chasing local food', vibe: 'World Travelers' },
      { id: 'C', label: 'Build a quirky creative studio or cafe together', vibe: 'Dream Builders' },
    ],
  },
];

export const DRAW_OUR_MEMORY_PROMPTS: string[] = [
  'Our favorite coffee date',
  'Watching a sunset together',
  'Late night pizza on the couch',
  'Road trip singing in the car',
  'Cooking dinner and making a mess',
  'Stargazing on a blanket',
  'Rainy walk under one umbrella',
  'Dancing in the kitchen',
  'Movie marathon pillow fort',
  'Ice cream cones at the beach',
];

export const COMPLETE_MY_SENTENCE_PROMPTS: Array<{ id: string; starter: string }> = [
  { id: 'cms1', starter: 'You know I am having a great day when I...' },
  { id: 'cms2', starter: 'The quickest way to make me laugh is...' },
  { id: 'cms3', starter: 'Our relationship in three words would be...' },
  { id: 'cms4', starter: 'If we ever won the lottery, the very first silly thing we would buy is...' },
  { id: 'cms5', starter: 'Ten years from now, we will still be arguing playfully about...' },
  { id: 'cms6', starter: 'My favorite quiet moment with you is when...' },
  { id: 'cms7', starter: 'If we were stuck in an airport for 8 hours, we would...' },
];

export interface DetectiveCase {
  id: string;
  title: string;
  premise: string;
  clues: [string, string, string];
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export const RELATIONSHIP_DETECTIVE_CASES: DetectiveCase[] = [
  {
    id: 'rd1',
    title: 'The Case of the Vanishing Midnight Dessert',
    premise: 'The last slice of tiramisu vanished from the fridge between 11 PM and 7 AM. Both partners claim innocence.',
    clues: [
      'A tiny cocoa smudge was discovered on the TV remote right next to the pause button.',
      'One partner’s watch logged 42 steps at 1:18 AM — directly to the kitchen and back.',
      'The dishwasher had one freshly rinsed dessert fork placed face-down on the top rack at 1:25 AM.',
    ],
    question: 'What actually happened at 1:18 AM?',
    options: [
      'The midnight snacker ate it standing in the dark and tried to hide the fork evidence',
      'A neighbor broke in solely for Italian pastry',
      'It was eaten at 6:45 AM with breakfast coffee',
      'Nobody ate it; it was accidentally thrown away during dinner cleanup',
    ],
    correctIndex: 0,
    explanation: 'The 1:18 AM kitchen steps, cocoa smudge on the remote, and freshly rinsed fork prove a classic stealth midnight raid!',
  },
  {
    id: 'rd2',
    title: 'The Mystery of the Disappearing Hoodie',
    premise: 'An oversized charcoal hoodie has been missing for 3 weeks. It was last spotted on the bedroom chair.',
    clues: [
      'It smells faintly of vanilla perfume and freshly popped movie popcorn.',
      'A selfie sent from a coffee shop last Tuesday shows a suspiciously familiar ribbed cuff.',
      'When asked about it, the suspect immediately offered to "help look in the laundry room first."',
    ],
    question: 'Where is the missing hoodie right now?',
    options: [
      'Left behind at the gym locker',
      'Permanently requisitioned into the other partner’s cozy rotation',
      'Shrunk in the dryer and hidden in the garage',
      'Donated to a charity box by mistake',
    ],
    correctIndex: 1,
    explanation: 'The cuff cameo in the coffee shop selfie and strategic deflection to the laundry room seal the case!',
  },
  {
    id: 'rd3',
    title: 'The Secret Anniversary Detour',
    premise: 'A mysterious 20-minute calendar block called "Errand" appeared on Saturday afternoon right before dinner.',
    clues: [
      'The trunk of the car smelled lightly of fresh eucalyptus and peonies.',
      'A receipt from a local bakery showed a single handwritten note request: "Still my favorite adventure."',
      'The car GPS recent destinations included the overlook where you watched your first sunset.',
    ],
    question: 'What was the real purpose of the "Errand"?',
    options: [
      'Picking up dry cleaning before it closed',
      'Staging a surprise bouquet, pastry, and sunset overlook stop',
      'Testing a new car wash across town',
      'Returning an online package at the post office',
    ],
    correctIndex: 1,
    explanation: 'Peonies, a custom bakery note, and the first-sunset overlook GPS pin reveal a full romantic ambush!',
  },
  {
    id: 'rd4',
    title: 'The Great Thermostat Conspiracy',
    premise: 'The living room temperature mysteriously shifts by 3 degrees every single evening at 9:30 PM.',
    clues: [
      'At 9:28 PM, one partner casually walks past the hallway saying "Just grabbing water."',
      'The smart app history shows a manual override from "Phone B" at 9:29 PM three nights straight.',
      'Thick fuzzy socks appear on the couch cushions every time the temperature drops.',
    ],
    question: 'Who is behind the 9:30 PM climate shift?',
    options: [
      'An automatic utility company eco-schedule',
      'A stealth hallway thermostat adjuster pretending to get water',
      'A draft from an open balcony window',
      'The smart thermostat battery running low',
    ],
    correctIndex: 1,
    explanation: 'The decoy water trip plus Phone B’s app log at 9:29 PM confirms an inside job!',
  },
];
