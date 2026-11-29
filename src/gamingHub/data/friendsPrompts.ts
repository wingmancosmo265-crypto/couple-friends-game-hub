// Handcrafted prompts for Friends Games (7–12)

export const WHOS_MOST_LIKELY_PROMPTS: string[] = [
  'Who is most likely to accidentally become famous from a 6-second video?',
  'Who is most likely to show up 20 minutes late holding an iced coffee?',
  'Who is most likely to adopt three stray cats during a weekend vacation?',
  'Who is most likely to survive longest on a deserted island using pure stubbornness?',
  'Who is most likely to text "I’m on my way!" while still in the shower?',
  'Who is most likely to start a passionate 45-minute debate over pizza toppings?',
  'Who is most likely to forget why they walked into a room three times in a row?',
  'Who is most likely to spend $80 on a quirky impulse gadget at 2 AM?',
  'Who is most likely to befriend the DJ and end up on stage?',
  'Who is most likely to cry laughing at their own joke before finishing the punchline?',
];

export interface BluffPair {
  id: string;
  realPrompt: string;
  bluffPrompt: string;
}

export const BLUFF_MASTER_PAIRS: BluffPair[] = [
  {
    id: 'bm1',
    realPrompt: 'Name a food you could happily eat every single day for a month.',
    bluffPrompt: 'Name a food that sounds weird to eat for breakfast.',
  },
  {
    id: 'bm2',
    realPrompt: 'How many hours of sleep do you need to feel fully human?',
    bluffPrompt: 'Pick a random number between 2 and 14.',
  },
  {
    id: 'bm3',
    realPrompt: 'What animal would make the funniest roommate?',
    bluffPrompt: 'What animal are you slightly afraid of in real life?',
  },
  {
    id: 'bm4',
    realPrompt: 'Name a superpower you would use mostly for laziness.',
    bluffPrompt: 'Name a movie cliché you secretly love.',
  },
  {
    id: 'bm5',
    realPrompt: 'What is the ideal temperature (in °F or °C) for a cozy day?',
    bluffPrompt: 'How many unread notifications are on your phone right now?',
  },
];

export const SILENT_CHAOS_CARDS: Array<{ id: string; phrase: string; category: string }> = [
  { id: 'sc1', phrase: 'Parallel parking a monster truck', category: 'Action' },
  { id: 'sc2', phrase: 'Eating soup on a roller coaster', category: 'Chaos' },
  { id: 'sc3', phrase: 'Trying to swat an invisible mosquito during a serious speech', category: 'Comedy' },
  { id: 'sc4', phrase: 'Walk-testing shoes that are way too small', category: 'Everyday' },
  { id: 'sc5', phrase: 'DJing at a silent disco for penguins', category: 'Absurd' },
  { id: 'sc6', phrase: 'Opening a pickle jar in slow motion', category: 'Drama' },
  { id: 'sc7', phrase: 'Astronaut taking a selfie on the Moon', category: 'Sci-Fi' },
  { id: 'sc8', phrase: 'Cat knocking a glass of water off a table', category: 'Animal' },
  { id: 'sc9', phrase: 'Taming a rebellious shopping cart with one bad wheel', category: 'Everyday' },
  { id: 'sc10', phrase: 'Chef flipping a giant pancake that sticks to the ceiling', category: 'Kitchen' },
];

export const FRIEND_MEMORY_STARTERS: Array<{
  prompt: string;
  options: [string, string, string, string];
}> = [
  {
    prompt: 'What is the group’s unofficial go-to hangout food?',
    options: ['Pizza', 'Tacos', 'Sushi / Ramen', 'Burgers & Fries'],
  },
  {
    prompt: 'How does our group usually decide plans?',
    options: ['30-message group chat poll', 'One person books it and tells everyone', 'Last-minute spontaneous text', 'Someone sends a meme until everyone agrees'],
  },
  {
    prompt: 'What time does a "quick hangout" with this crew actually end?',
    options: ['Right on schedule', '1 hour later', 'Way past midnight', 'Turns into breakfast the next morning'],
  },
  {
    prompt: 'What is the first thing someone says when everyone arrives?',
    options: ['"Did you eat yet?"', '"Wait, hear me out..."', '"Put on music!"', '"Who took the good seat?"'],
  },
  {
    prompt: 'What happens whenever someone suggests taking a group photo?',
    options: ['One blurry chaotic selfie', '15 takes until lighting is right', 'Someone immediately photobombs', 'Everyone forgets until saying goodbye'],
  },
];

export interface ChaosWheelSlice {
  id: string;
  label: string;
  challenge: string;
  points: number;
  timerSec: number;
  color: string;
}

export const CHAOS_WHEEL_SLICES: ChaosWheelSlice[] = [
  {
    id: 'cw1',
    label: 'Accent Pitch',
    challenge: 'Deliver a 15-second infomercial selling the nearest object in a dramatic movie-trailer voice.',
    points: 120,
    timerSec: 25,
    color: '#6366F1',
  },
  {
    id: 'cw2',
    label: 'Speed Rhyme',
    challenge: 'Name 5 words that rhyme with "STAR" in under 15 seconds without repeating.',
    points: 100,
    timerSec: 15,
    color: '#14B8A6',
  },
  {
    id: 'cw3',
    label: 'Compliment Storm',
    challenge: 'Give every other player in the room a hyper-specific, genuine compliment in 20 seconds.',
    points: 110,
    timerSec: 25,
    color: '#F59E0B',
  },
  {
    id: 'cw4',
    label: 'Freeze Frame',
    challenge: 'Strike a heroic action-movie pose and hold it completely still while the group tries to make you laugh for 15s.',
    points: 130,
    timerSec: 15,
    color: '#EC4899',
  },
  {
    id: 'cw5',
    label: 'Emoji Story',
    challenge: 'Explain your favorite movie plot in 15 seconds WITHOUT saying any character names or the title.',
    points: 115,
    timerSec: 20,
    color: '#8B5CF6',
  },
  {
    id: 'cw6',
    label: 'Alphabet Dash',
    challenge: 'Name 6 countries or cities starting with different letters in 20 seconds!',
    points: 125,
    timerSec: 20,
    color: '#10B981',
  },
  {
    id: 'cw7',
    label: 'Sound Effects',
    challenge: 'Perform 3 convincing sound effects (e.g., microwave beep, espresso machine, lightsaber) guessed by the group.',
    points: 105,
    timerSec: 25,
    color: '#F97316',
  },
  {
    id: 'cw8',
    label: 'Jackpot Bonus',
    challenge: 'Wild Card! Invent a 10-second victory dance and teach one move to another player.',
    points: 150,
    timerSec: 20,
    color: '#0EA5E9',
  },
];

export const SECRET_IDENTITIES: Array<{
  id: string;
  persona: string;
  category: string;
  hint: string;
}> = [
  { id: 'si1', persona: 'Sherlock Holmes', category: 'Fictional Detective', hint: 'Uses a magnifying glass and lives on Baker Street' },
  { id: 'si2', persona: 'Taylor Swift', category: 'Music Icon', hint: 'Known for stadium Eras tours and storytelling lyrics' },
  { id: 'si3', persona: 'Spider-Man', category: 'Superhero', hint: 'Swings through New York City on webs' },
  { id: 'si4', persona: 'Gordon Ramsay', category: 'Celebrity Chef', hint: 'Famous for Michelin stars and intense kitchen critiques' },
  { id: 'si5', persona: 'Cleopatra', category: 'Historical Figure', hint: 'Last active ruler of Ptolemaic Egypt' },
  { id: 'si6', persona: 'Albert Einstein', category: 'Scientist', hint: 'Developed relativity and has iconic wild hair' },
  { id: 'si7', persona: 'Beyoncé', category: 'Music Icon', hint: 'Queen Bey, former Destiny’s Child lead' },
  { id: 'si8', persona: 'Darth Vader', category: 'Movie Villain', hint: 'Heavy breathing, black helmet, red lightsaber' },
  { id: 'si9', persona: 'Mario', category: 'Video Game Hero', hint: 'Red cap, mustache, jumps on mushrooms' },
  { id: 'si10', persona: 'Hermione Granger', category: 'Book Character', hint: 'Brightest witch of her age at Hogwarts' },
  { id: 'si11', persona: 'Lionel Messi', category: 'Sports Legend', hint: 'World Cup winning Argentine football maestro' },
  { id: 'si12', persona: 'Pirate Captain', category: 'Archetype', hint: 'Hunts treasure chests with a compass and parrot' },
];
