// Handcrafted prompts for Games for Everyone (13–22)

export interface EmojiPuzzle {
  id: string;
  emojis: string;
  category: string;
  answer: string;
  options: [string, string, string, string];
  correctIndex: number;
  hint: string;
}

export const EMOJI_DECODE_PUZZLES: EmojiPuzzle[] = [
  {
    id: 'ed1',
    emojis: '🦁👑🌅',
    category: 'Classic Movie',
    answer: 'The Lion King',
    options: ['The Lion King', 'Madagascar', 'Jungle Book', 'Safari Sunrise'],
    correctIndex: 0,
    hint: 'Animated Disney classic with Simba.',
  },
  {
    id: 'ed2',
    emojis: '🧊🚢💔🎻',
    category: 'Classic Movie',
    answer: 'Titanic',
    options: ['Frozen', 'Titanic', 'Ice Age', 'Life of Pi'],
    correctIndex: 1,
    hint: 'Unsinkable ship meets an iceberg.',
  },
  {
    id: 'ed3',
    emojis: '🕷️🧑🏙️🕸️',
    category: 'Superhero',
    answer: 'Spider-Man',
    options: ['Ant-Man', 'Batman', 'Spider-Man', 'Venom'],
    correctIndex: 2,
    hint: 'Friendly neighborhood web-slinger.',
  },
  {
    id: 'ed4',
    emojis: '🌧️🐱🐶',
    category: 'Idiom',
    answer: 'Raining cats and dogs',
    options: ['Pet storm', 'Raining cats and dogs', 'Under the weather', 'Dog days of summer'],
    correctIndex: 1,
    hint: 'A heavy downpour phrase.',
  },
  {
    id: 'ed5',
    emojis: '🧙‍♂️💍🌋🦅',
    category: 'Fantasy Epic',
    answer: 'Lord of the Rings',
    options: ['Harry Potter', 'Narnia', 'Game of Thrones', 'Lord of the Rings'],
    correctIndex: 3,
    hint: 'One ring to rule them all.',
  },
  {
    id: 'ed6',
    emojis: '👻🚫🔫🟢',
    category: '80s Comedy',
    answer: 'Ghostbusters',
    options: ['Ghostbusters', 'Beetlejuice', 'Casper', 'Scooby-Doo'],
    correctIndex: 0,
    hint: 'Who ya gonna call?',
  },
  {
    id: 'ed7',
    emojis: '🧠💭🌀🕰️',
    category: 'Sci-Fi Thriller',
    answer: 'Inception',
    options: ['Interstellar', 'Inception', 'Tenet', 'The Matrix'],
    correctIndex: 1,
    hint: 'A dream within a dream.',
  },
  {
    id: 'ed8',
    emojis: '🥐🗼🐀👨‍🍳',
    category: 'Animated Film',
    answer: 'Ratatouille',
    options: ['Midnight in Paris', 'Ratatouille', 'Chef', 'Emily in Paris'],
    correctIndex: 1,
    hint: 'Anyone can cook in Paris!',
  },
];

export const NEVER_HAVE_I_EVER_PROMPTS: string[] = [
  'Never have I ever waved back at someone who was waving at the person behind me.',
  'Never have I ever stayed up past 3 AM binge-watching an entire season in one sitting.',
  'Never have I ever accidentally sent a text to the exact person it was about.',
  'Never have I ever pretended to understand a reference just to fit in.',
  'Never have I ever eaten dessert before dinner on purpose.',
  'Never have I ever rehearsed an imaginary argument in the shower and won.',
  'Never have I ever fallen asleep during a movie in the theater.',
  'Never have I ever bought something online and completely forgotten what it was by delivery day.',
  'Never have I ever sung loudly with headphones on not realizing others could hear me.',
  'Never have I ever walked into a glass door or tripped on completely flat ground.',
];

export const RAPID_FIRE_PROMPTS: string[] = [
  'Coffee or tea?',
  'Beach vacation or mountain cabin?',
  'Early bird or night owl?',
  'Sweet or savory snacks?',
  'Texting or voice notes?',
  'Dogs or cats?',
  'Window seat or aisle seat?',
  'Summer heat or winter snow?',
  'Pineapple on pizza: yes or no?',
  'Teleportation or time travel?',
  'Cooking at home or ordering takeout?',
  'Books or movies?',
  'Spontaneous road trip or detailed itinerary?',
  'Pancakes or waffles?',
  'Roller coasters or Ferris wheel?',
  'Comedy or thriller?',
  'Rainy nights or sunny mornings?',
  'Board games or video games?',
  'Sneakers or boots?',
  'Stargazing or sunrise hike?',
  'Spicy food or mild?',
  'Concert front row or cozy acoustic cafe?',
  'Invisible for a day or able to fly?',
  'Classic vintage or sleek futuristic?',
];

export interface PredictionScenario {
  id: string;
  question: string;
  options: [string, string, string, string];
}

export const PREDICTION_SCENARIOS: PredictionScenario[] = [
  {
    id: 'pg1',
    question: 'If Spotlight won $10,000 today and had to spend it by tonight, what would they pick?',
    options: ['Book a spontaneous luxury trip', 'Upgrade all tech & gadgets', 'Throw an epic feast for everyone', 'Invest or stash it immediately'],
  },
  {
    id: 'pg2',
    question: 'Spotlight finds a mysterious unlabeled door in an old library. What do they do?',
    options: ['Open it right away without hesitation', 'Peek through the keyhole first', 'Snap a photo and text friends first', 'Walk away — that is how horror movies start'],
  },
  {
    id: 'pg3',
    question: 'Which karaoke track would Spotlight secretly crush at midnight?',
    options: ['90s/2000s pop throwback', 'Dramatic power ballad', 'High-energy rock anthem', 'Rap verse at 2x speed'],
  },
  {
    id: 'pg4',
    question: 'What is Spotlight’s ultimate recharge activity after a long week?',
    options: ['Zero-plans couch & snacks', 'Long walk with headphones', 'Cooking or baking something new', 'Going out to socialize and laugh'],
  },
  {
    id: 'pg5',
    question: 'If Spotlight were stranded on Mars with one unlimited supply, which would they bring?',
    options: ['Endless iced coffee', 'Infinite Spotify library', 'Gourmet noodle bar', 'Bottomless bookshelf'],
  },
];

export const WORD_ASSOCIATION_SEEDS: string[] = [
  'OCEAN',
  'MIDNIGHT',
  'PIZZA',
  'GALAXY',
  'SUMMER',
  'MUSIC',
  'COFFEE',
  'MAGIC',
];

export const MEMORY_MATCH_DECK_SYMBOLS: string[] = [
  '🦊', '🌙', '🍕', '⚡', '🎸', '🌺', '🚀', '💎',
];

export const STORY_BUILDER_OPENERS: string[] = [
  'At precisely 11:42 PM, the group chat received a mysterious map drawn on a coffee napkin.',
  'Nobody expected the neighborhood pigeon to drop a golden key right into our popcorn bowl.',
  'Our weekend road trip took a wild detour the moment the GPS announced: "Entering Secret Level."',
];

export const STORY_TWIST_WORDS: string[] = [
  'umbrella',
  'disco ball',
  'espresso',
  'time machine',
  'sunglasses',
  'cactus',
  'karaoke',
  'secret door',
  'pancake',
  'fireworks',
  'skateboard',
  'telescope',
];

export const HOT_TAKES_PROMPTS: string[] = [
  'Cereal is technically a cold soup, and everyone knows it.',
  'Voice notes longer than 60 seconds should come with chapter timestamps.',
  'Breakfast food tastes strictly better at 10 PM than at 8 AM.',
  'Rewatching a comfort show beats starting a brand-new 10-season drama 9 times out of 10.',
  'The crispy corner piece of any brownie or lasagna is objectively superior.',
  'Leaving someone on read is totally fine if you reply mentally and forget for 4 hours.',
  'Rainy weekends are better than sunny weekends because there is zero pressure to be productive.',
  'Spoilers do not actually ruin a great movie if the journey is good.',
];

export const PHOTO_CHALLENGE_PROMPTS: Array<{ id: string; prompt: string; tip: string }> = [
  { id: 'pc1', prompt: 'Snap something cozy within 5 feet of you right now', tip: 'Mugs, blankets, soft lighting, or pets count!' },
  { id: 'pc2', prompt: 'Capture the weirdest or coolest tiny object on your desk or table', tip: 'Creative angles win extra votes.' },
  { id: 'pc3', prompt: 'Show your current vibe using only colors, textures, or a quick peace-sign shot', tip: 'Keep it playful and aesthetic.' },
  { id: 'pc4', prompt: 'Best "album cover" photo taken from right where you are sitting', tip: 'Dramatic framing makes anything look iconic.' },
];
