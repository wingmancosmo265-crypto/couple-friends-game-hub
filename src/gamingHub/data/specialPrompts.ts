// Handcrafted prompts for Special Games (23–26)

export interface DareRouletteCard {
  id: string;
  tier: 'chill' | 'bold' | 'wild';
  text: string;
  basePoints: number;
  timerSec: number;
}

export const DARE_ROULETTE_CARDS: DareRouletteCard[] = [
  // Chill (1x)
  { id: 'dr1', tier: 'chill', text: 'Give an Oscar acceptance speech thanking your snacks and everyone in the room.', basePoints: 80, timerSec: 25 },
  { id: 'dr2', tier: 'chill', text: 'Describe your day so far as if you are a sports commentator calling the final seconds.', basePoints: 80, timerSec: 25 },
  { id: 'dr3', tier: 'chill', text: 'Show the last funny meme or photo you saved (PG-rated) and explain its backstory.', basePoints: 80, timerSec: 30 },
  { id: 'dr4', tier: 'chill', text: 'Do your best slow-motion walk across the room or dramatic camera zoom.', basePoints: 80, timerSec: 20 },
  // Bold (1.5x)
  { id: 'dr5', tier: 'bold', text: 'Sing the chorus of a throwback pop song like you are headlining a stadium.', basePoints: 120, timerSec: 25 },
  { id: 'dr6', tier: 'bold', text: 'Let another player pick a random word — freestyle a 4-line poem about it right now.', basePoints: 120, timerSec: 30 },
  { id: 'dr7', tier: 'bold', text: 'Keep a totally straight face for 20 seconds while everyone else tries to make you smile.', basePoints: 120, timerSec: 20 },
  { id: 'dr8', tier: 'bold', text: 'Speak only in questions for the next full minute without slipping once.', basePoints: 120, timerSec: 30 },
  // Wild (2x)
  { id: 'dr9', tier: 'wild', text: 'Act out a 20-second dramatic soap-opera breakup with a coffee mug or pillow.', basePoints: 160, timerSec: 25 },
  { id: 'dr10', tier: 'wild', text: 'Invent a brand-new conspiracy theory about why socks disappear in the laundry and sell it convincingly.', basePoints: 160, timerSec: 30 },
  { id: 'dr11', tier: 'wild', text: 'Balance a small harmless object (pen, coaster, or folded napkin) on your head while narrating a weather report.', basePoints: 160, timerSec: 25 },
  { id: 'dr12', tier: 'wild', text: 'Do a 15-second dramatic interpretive dance representing "Monday Morning Alarm."', basePoints: 160, timerSec: 20 },
];

export const WHO_SAID_THAT_PROMPTS: string[] = [
  'What is a tiny, harmless hill you will defend forever?',
  'What is the funniest excuse you have ever used to skip plans?',
  'Describe your dream superpower in one dramatic sentence.',
  'What is an oddly specific green flag you notice immediately?',
  'If your autobiography came out tomorrow, what would the title be?',
];

export const TIME_CAPSULE_PROMPTS: Array<{ id: string; label: string; placeholder: string }> = [
  {
    id: 'tc_pred',
    label: 'A bold prediction for us 1 year from today',
    placeholder: 'e.g., We will finally take that coastal road trip and still argue about playlists...',
  },
  {
    id: 'tc_note',
    label: 'A secret appreciation or wish for the future',
    placeholder: 'e.g., I hope we never lose our late-night laugh attacks...',
  },
];

export interface ImpostorDeckItem {
  id: string;
  category: string;
  secretWord: string;
}

export const IMPOSTOR_DECK: ImpostorDeckItem[] = [
  { id: 'imp1', category: 'Food & Drink', secretWord: 'Espresso' },
  { id: 'imp2', category: 'Places', secretWord: 'Airport Lounge' },
  { id: 'imp3', category: 'Movies & Entertainment', secretWord: 'Drive-In Theater' },
  { id: 'imp4', category: 'Everyday Objects', secretWord: 'Umbrella' },
  { id: 'imp5', category: 'Travel & Nature', secretWord: 'Northern Lights' },
  { id: 'imp6', category: 'Hobbies', secretWord: 'Karaoke Night' },
  { id: 'imp7', category: 'Food & Drink', secretWord: 'Ramen Bowl' },
  { id: 'imp8', category: 'Places', secretWord: 'Rooftop Pool' },
  { id: 'imp9', category: 'Events', secretWord: 'Music Festival' },
  { id: 'imp10', category: 'Animals', secretWord: 'Penguin' },
];
