import type { GroupMode, QuizQuestion, TodCard, TodIntensity, WyrPrompt } from '../types';

export const AVATAR_OPTIONS = [
  '🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🐝', '🦋',
  '🍓', '🍑', '🌙', '⚡', '🔥', '🌸', '🎲', '🎯',
];

export const REACTION_EMOJIS = ['❤️', '🔥', '😂', '🤯', '👏', '🎉'];

export function createStarterQuiz(mode: GroupMode): { title: string; questions: QuizQuestion[] } {
  if (mode === 'couples') {
    return {
      title: 'How Well Do You Know Me?',
      questions: [
        {
          id: 'cq-1',
          prompt: 'Which late-night craving wins 100% of the time?',
          options: ['Warm chocolate chip cookies', 'Crispy fries & dipping sauce', 'Ramen noodles', 'Ice cream straight from the pint'],
          correctIndex: 1,
        },
        {
          id: 'cq-2',
          prompt: 'What is our ideal Sunday morning together?',
          options: ['Slow coffee & pancakes in bed', 'Spontaneous road trip', 'Farmer’s market stroll', 'Sleeping in until noon'],
          correctIndex: 0,
        },
        {
          id: 'cq-3',
          prompt: 'If we won a free weekend getaway tomorrow, where would I pick?',
          options: ['Cozy cabin in the mountains', 'Sunny beach resort', 'Food-filled city adventure', 'Stargazing desert glamping'],
          correctIndex: 2,
        },
        {
          id: 'cq-4',
          prompt: 'Which movie genre do I secretly never get tired of?',
          options: ['Cozy rom-com', 'Mind-bending thriller', 'Animated comfort film', 'Chaotic comedy'],
          correctIndex: 1,
        },
      ],
    };
  }

  return {
    title: 'Game Night Showdown Trivia',
    questions: [
      {
        id: 'fq-1',
        prompt: 'Which planet in our solar system spins backward compared to most others?',
        options: ['Mars', 'Venus', 'Jupiter', 'Mercury'],
        correctIndex: 1,
      },
      {
        id: 'fq-2',
        prompt: 'What is the only food that naturally never spoils even after thousands of years?',
        options: ['Maple syrup', 'Dark chocolate', 'Pure honey', 'White rice'],
        correctIndex: 2,
      },
      {
        id: 'fq-3',
        prompt: 'How many hearts does an octopus have?',
        options: ['One', 'Two', 'Three', 'Four'],
        correctIndex: 2,
      },
      {
        id: 'fq-4',
        prompt: 'Which classic board game was originally called "The Landlord’s Game"?',
        options: ['Clue', 'Risk', 'Monopoly', 'The Game of Life'],
        correctIndex: 2,
      },
    ],
  };
}

export const FALLBACK_AI_QUIZZES: Record<GroupMode, Array<{ title: string; questions: Omit<QuizQuestion, 'id'>[] }>> = {
  couples: [
    {
      title: 'Date Night Deep Cut',
      questions: [
        {
          prompt: 'What small gesture instantly brightens my whole day?',
          options: ['Surprise iced coffee', 'A handwritten note', 'Unexpected long hug', 'Making dinner without asking'],
          correctIndex: 0,
        },
        {
          prompt: 'Which song vibe best matches our road trip playlist?',
          options: ['2000s throwbacks at max volume', 'Chill indie sunset acoustic', 'Upbeat pop sing-alongs', 'Lo-fi & chill beats'],
          correctIndex: 0,
        },
        {
          prompt: 'What am I most likely to spend 20 minutes deciding on?',
          options: ['Where to eat dinner', 'What movie to watch', 'What outfit to pack', 'Which coffee shop to try'],
          correctIndex: 1,
        },
        {
          prompt: 'Which shared skill would be the most fun to learn together?',
          options: ['Making fresh pasta from scratch', 'Salsa dancing', 'Pottery on a wheel', 'Speaking a new language'],
          correctIndex: 0,
        },
        {
          prompt: 'What is my biggest travel non-negotiable?',
          options: ['Window seat always', 'Arriving 2 hours early', 'Trying local street food', 'Packing extra snacks'],
          correctIndex: 2,
        },
      ],
    },
  ],
  friends: [
    {
      title: 'Chaos & Pop Culture Blitz',
      questions: [
        {
          prompt: 'Which country invented both karaoke and instant ramen?',
          options: ['South Korea', 'Japan', 'Thailand', 'Taiwan'],
          correctIndex: 1,
        },
        {
          prompt: 'What animal’s group name is officially called a "flamboyance"?',
          options: ['Peacocks', 'Flamingos', 'Parrots', 'Butterflies'],
          correctIndex: 1,
        },
        {
          prompt: 'Which geometric shape has the strongest natural load distribution in engineering?',
          options: ['Square', 'Hexagon', 'Triangle', 'Pentagon'],
          correctIndex: 2,
        },
        {
          prompt: 'What was the very first feature-length animated film ever released?',
          options: ['Pinocchio', 'Fantasia', 'Snow White and the Seven Dwarfs', 'Bambi'],
          correctIndex: 2,
        },
        {
          prompt: 'Roughly how long does sunlight take to reach Earth?',
          options: ['8 seconds', '8 minutes', '45 minutes', '2 hours'],
          correctIndex: 1,
        },
      ],
    },
  ],
};

export const WYR_DECKS: Record<GroupMode, WyrPrompt[]> = {
  couples: [
    {
      id: 'cwyr-1',
      optionA: 'Spend a cozy rainy weekend in a mountain cabin with no Wi-Fi',
      optionB: 'Spend a sunny weekend exploring street food in a bustling new city',
      category: 'Getaway',
    },
    {
      id: 'cwyr-2',
      optionA: 'Always have breakfast in bed made for each other on weekends',
      optionB: 'Always have a spontaneous Friday night date planned every week',
      category: 'Rituals',
    },
    {
      id: 'cwyr-3',
      optionA: 'Be able to read each other’s mind for 10 minutes a day',
      optionB: 'Share the exact same dream together once a week',
      category: 'Magic',
    },
    {
      id: 'cwyr-4',
      optionA: 'Cook a messy 5-course gourmet meal together at home',
      optionB: 'Dress up and try a mystery tasting menu chosen by a chef',
      category: 'Date Night',
    },
    {
      id: 'cwyr-5',
      optionA: 'Relive the exact day we first met in slow motion',
      optionB: 'Peek 10 years into the future for one afternoon',
      category: 'Time',
    },
    {
      id: 'cwyr-6',
      optionA: 'Adopt two chaotic puppies together',
      optionB: 'Live in a glass house overlooking the ocean',
      category: 'Future',
    },
    {
      id: 'cwyr-7',
      optionA: 'Never argue about where to eat ever again',
      optionB: 'Always agree immediately on what movie to watch',
      category: 'Everyday',
    },
    {
      id: 'cwyr-8',
      optionA: 'Take a year-long camper van road trip together',
      optionB: 'Live in three different countries for 4 months each',
      category: 'Adventure',
    },
  ],
  friends: [
    {
      id: 'fwyr-1',
      optionA: 'Only be able to whisper for the rest of the month',
      optionB: 'Only be able to shout everything with maximum enthusiasm',
      category: 'Chaos',
    },
    {
      id: 'fwyr-2',
      optionA: 'Have a personal theme song play loudly whenever you enter a room',
      optionB: 'Have a live laugh track play after every joke you tell',
      category: 'Comedy',
    },
    {
      id: 'fwyr-3',
      optionA: 'Fight one horse-sized duck with this exact friend group',
      optionB: 'Outrun 100 duck-sized horses through a shopping mall',
      category: 'Classic Debate',
    },
    {
      id: 'fwyr-4',
      optionA: 'Teleport anywhere instantly, but always arrive 15 minutes late',
      optionB: 'Fly at 15 mph, but only 6 feet off the ground',
      category: 'Superpower',
    },
    {
      id: 'fwyr-5',
      optionA: 'Give up music completely for an entire year',
      optionB: 'Give up all salty snacks and fries for an entire year',
      category: 'Impossible',
    },
    {
      id: 'fwyr-6',
      optionA: 'Win $100,000 today in cash',
      optionB: 'Get free first-class flights anywhere on Earth for life',
      category: 'Wildcard',
    },
    {
      id: 'fwyr-7',
      optionA: 'Have every group chat message read aloud by a movie trailer voice',
      optionB: 'Have your search history turned into a museum exhibit for 1 hour',
      category: 'Danger Zone',
    },
    {
      id: 'fwyr-8',
      optionA: 'Be famous for accidentally inventing a viral dance move',
      optionB: 'Be famous for winning a competitive hot-dog eating contest',
      category: 'Fame',
    },
  ],
};

export const FALLBACK_BONUS_WYR: Record<GroupMode, Omit<WyrPrompt, 'id'>[]> = {
  couples: [
    { optionA: 'Slow dance in the kitchen at midnight', optionB: 'Watch the sunrise from a rooftop with coffee', category: 'Romance' },
    { optionA: 'Always have matching outfits on vacation', optionB: 'Always share the exact same food order', category: 'Playful' },
    { optionA: 'Have a private cinema room at home', optionB: 'Have a heated backyard stargazing deck', category: 'Dream Home' },
    { optionA: 'Write each other a letter every anniversary', optionB: 'Take a photo in the exact same spot every year', category: 'Tradition' },
  ],
  friends: [
    { optionA: 'Swap phones with the person to your left for 10 minutes', optionB: 'Let the group choose your next haircut', category: 'Chaos' },
    { optionA: 'Never hit a red traffic light again', optionB: 'Never wait in a single line anywhere again', category: 'Life Hack' },
    { optionA: 'Speak every human language fluently', optionB: 'Talk to animals and understand their gossip', category: 'Power' },
    { optionA: 'Survive a zombie apocalypse in a Costco', optionB: 'Survive a zombie apocalypse in an IKEA', category: 'Strategy' },
  ],
};

export const TOD_DECKS: Record<GroupMode, Record<TodIntensity, TodCard[]>> = {
  couples: {
    chill: [
      { id: 'ct-c1', kind: 'truth', intensity: 'chill', text: 'What was the exact moment you realized you really liked me?' },
      { id: 'ct-c2', kind: 'truth', intensity: 'chill', text: 'What is one tiny habit of mine that you secretly find adorable?' },
      { id: 'ct-c3', kind: 'truth', intensity: 'chill', text: 'Which memory of us still makes you smile out of nowhere?' },
      { id: 'ct-c4', kind: 'truth', intensity: 'chill', text: 'If we had a whole day with zero chores, how would you plan every hour?' },
      { id: 'cd-c1', kind: 'dare', intensity: 'chill', text: 'Give your partner a 30-second shoulder massage with full focus.' },
      { id: 'cd-c2', kind: 'dare', intensity: 'chill', text: 'Look into your partner’s eyes and give them three specific compliments.' },
      { id: 'cd-c3', kind: 'dare', intensity: 'chill', text: 'Slow dance together for 20 seconds — even without music.' },
      { id: 'cd-c4', kind: 'dare', intensity: 'chill', text: 'Draw a tiny portrait of your partner in 30 seconds and sign it.' },
    ],
    fun: [
      { id: 'ct-f1', kind: 'truth', intensity: 'fun', text: 'What was your funniest first impression of me before we knew each other well?' },
      { id: 'ct-f2', kind: 'truth', intensity: 'fun', text: 'Which celebrity couple energy do you think we accidentally give off?' },
      { id: 'ct-f3', kind: 'truth', intensity: 'fun', text: 'If I were a fictional character, who would I be and why?' },
      { id: 'ct-f4', kind: 'truth', intensity: 'fun', text: 'What is something silly you were nervous to tell me early on?' },
      { id: 'cd-f1', kind: 'dare', intensity: 'fun', text: 'Do your best dramatic impression of your partner ordering food.' },
      { id: 'cd-f2', kind: 'dare', intensity: 'fun', text: 'Serenade your partner with 15 seconds of a love song using a random object as a mic.' },
      { id: 'cd-f3', kind: 'dare', intensity: 'fun', text: 'Let your partner pick the next song and you must invent choreography for the chorus.' },
      { id: 'cd-f4', kind: 'dare', intensity: 'fun', text: 'Speak in a dramatic movie-trailer voice for the next two rounds.' },
    ],
    bold: [
      { id: 'ct-b1', kind: 'truth', intensity: 'bold', text: 'What is one bucket-list date or adventure you have always wanted to try with me?' },
      { id: 'ct-b2', kind: 'truth', intensity: 'bold', text: 'When do you feel the strongest spark between us?' },
      { id: 'ct-b3', kind: 'truth', intensity: 'bold', text: 'What is something bold you wish I would initiate more often?' },
      { id: 'ct-b4', kind: 'truth', intensity: 'bold', text: 'Describe your dream romantic evening together in three vivid details.' },
      { id: 'cd-b1', kind: 'dare', intensity: 'bold', text: 'Whisper a secret compliment in your partner’s ear without breaking eye contact.' },
      { id: 'cd-b2', kind: 'dare', intensity: 'bold', text: 'Hold hands and maintain uninterrupted eye contact for 45 full seconds without laughing.' },
      { id: 'cd-b3', kind: 'dare', intensity: 'bold', text: 'Plan a surprise date right now and put a real calendar reminder on your phone.' },
      { id: 'cd-b4', kind: 'dare', intensity: 'bold', text: 'Recreate your favorite movie-romance pose together and hold it for 10 seconds.' },
    ],
  },
  friends: {
    chill: [
      { id: 'ft-c1', kind: 'truth', intensity: 'chill', text: 'What is an underrated comfort movie or show you could rewatch forever?' },
      { id: 'ft-c2', kind: 'truth', intensity: 'chill', text: 'Who in this room would survive the longest on a deserted island?' },
      { id: 'ft-c3', kind: 'truth', intensity: 'chill', text: 'What is a hobby you secretly want to pick up this year?' },
      { id: 'ft-c4', kind: 'truth', intensity: 'chill', text: 'What is the best spontaneous decision you made in the last 12 months?' },
      { id: 'fd-c1', kind: 'dare', intensity: 'chill', text: 'Give a genuine 15-second hype speech about the player to your right.' },
      { id: 'fd-c2', kind: 'dare', intensity: 'chill', text: 'Show the group the last photo in your camera roll (skipping anything private) and tell the story.' },
      { id: 'fd-c3', kind: 'dare', intensity: 'chill', text: 'Try to name 7 countries starting with the letter S in 15 seconds.' },
      { id: 'fd-c4', kind: 'dare', intensity: 'chill', text: 'Balance a small object on your head until your next turn.' },
    ],
    fun: [
      { id: 'ft-f1', kind: 'truth', intensity: 'fun', text: 'What is the funniest white lie you ever told to get out of plans?' },
      { id: 'ft-f2', kind: 'truth', intensity: 'fun', text: 'Which player here is most likely to become accidentally famous online?' },
      { id: 'ft-f3', kind: 'truth', intensity: 'fun', text: 'What is your most irrational harmless pet peeve?' },
      { id: 'ft-f4', kind: 'truth', intensity: 'fun', text: 'What is the weirdest food combination you genuinely defend?' },
      { id: 'fd-f1', kind: 'dare', intensity: 'fun', text: 'Do a 15-second sports commentator breakdown of someone in the room walking across the floor.' },
      { id: 'fd-f2', kind: 'dare', intensity: 'fun', text: 'Act out your favorite movie scene with zero words until the group guesses it.' },
      { id: 'fd-f3', kind: 'dare', intensity: 'fun', text: 'Pitch a completely ridiculous fake startup to the group for 25 seconds with total seriousness.' },
      { id: 'fd-f4', kind: 'dare', intensity: 'fun', text: 'End every sentence with "according to the prophecy" for the next 2 rounds.' },
    ],
    bold: [
      { id: 'ft-b1', kind: 'truth', intensity: 'bold', text: 'What is a hot take you genuinely believe that would spark an instant debate here?' },
      { id: 'ft-b2', kind: 'truth', intensity: 'bold', text: 'What is the most chaotic group story you are still glad happened?' },
      { id: 'ft-b3', kind: 'truth', intensity: 'bold', text: 'If you had to swap lives with one person in this room for a week, who and why?' },
      { id: 'ft-b4', kind: 'truth', intensity: 'bold', text: 'What is the boldest text you have ever sent and immediately panicked over?' },
      { id: 'fd-b1', kind: 'dare', intensity: 'bold', text: 'Perform an ultra-dramatic 20-second Oscar acceptance speech thanking everyone in the room.' },
      { id: 'fd-b2', kind: 'dare', intensity: 'bold', text: 'Let the group choose a silly nickname that you must answer to for the rest of the session.' },
      { id: 'fd-b3', kind: 'dare', intensity: 'bold', text: 'Freestyle a 4-line rap about the current leaderboard leader right now.' },
      { id: 'fd-b4', kind: 'dare', intensity: 'bold', text: 'Do 10 jumping jacks while singing Happy Birthday in opera style.' },
    ],
  },
};

export const FALLBACK_BONUS_TOD: Record<GroupMode, Record<TodIntensity, Omit<TodCard, 'id'>[]>> = {
  couples: {
    chill: [
      { kind: 'truth', intensity: 'chill', text: 'What song always makes you think of us immediately?' },
      { kind: 'dare', intensity: 'chill', text: 'Trade seats and imitate how the other person gets comfortable on the couch.' },
    ],
    fun: [
      { kind: 'truth', intensity: 'fun', text: 'Which of us would win in a cooking competition with mystery ingredients?' },
      { kind: 'dare', intensity: 'fun', text: 'Invent a secret 4-step handshake together right now and nail it twice in a row.' },
    ],
    bold: [
      { kind: 'truth', intensity: 'bold', text: 'What is one adventure you want us to say yes to before the end of this year?' },
      { kind: 'dare', intensity: 'bold', text: 'Give a 30-second romantic movie monologue declaring why we make the best team.' },
    ],
  },
  friends: {
    chill: [
      { kind: 'truth', intensity: 'chill', text: 'What is the best meal you have ever had in your entire life?' },
      { kind: 'dare', intensity: 'chill', text: 'Teach the group your best useless party trick or fun fact.' },
    ],
    fun: [
      { kind: 'truth', intensity: 'fun', text: 'If this friend group was a heist crew, what would every person’s role be?' },
      { kind: 'dare', intensity: 'fun', text: 'Speak without using the letter "E" for your next two sentences.' },
    ],
    bold: [
      { kind: 'truth', intensity: 'bold', text: 'Which reality TV show would you actually have a real shot at winning?' },
      { kind: 'dare', intensity: 'bold', text: 'Deliver a dramatic 20-second weather forecast predicting the vibe of tonight’s game night.' },
    ],
  },
};

export const TWO_TRUTHS_EXAMPLES: Array<{ truth1: string; truth2: string; lie: string }> = [
  {
    truth1: 'I once stayed awake for 30 hours straight on a trip.',
    truth2: 'I can recite the lyrics to my favorite childhood theme song by heart.',
    lie: 'I once accidentally walked onto a live TV broadcast.',
  },
  {
    truth1: 'I have eaten breakfast food for dinner three times in one week.',
    truth2: 'I know how to juggle three objects at once.',
    lie: 'I won a local spicy-noodle eating contest.',
  },
  {
    truth1: 'I have watched the same comfort movie more than 10 times.',
    truth2: 'I broke a bone doing something ridiculously ordinary.',
    lie: 'I have met an astronaut in real life.',
  },
  {
    truth1: 'I once missed a flight or train by less than two minutes.',
    truth2: 'I still remember my very first crush’s full name.',
    lie: 'I once got lost inside a museum after closing time.',
  },
];
