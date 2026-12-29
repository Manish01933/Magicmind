export type VesperCategoryId = 'movies' | 'music' | 'books' | 'tv' | 'custom';

export interface VesperItem {
  id: string;
  category: VesperCategoryId;
  title: string;
  subtitle: string;
  meta: string;
  accent: string;
  metric: string;
}

export interface VesperCustomList {
  id: string;
  name: string;
  subtitle: string;
  items: string[];
  updatedAt: number;
}

export const VESPER_DEFAULT_ITEMS: VesperItem[] = [
  // Movies
  { id: 'mv-1', category: 'movies', title: 'Inception', subtitle: 'Christopher Nolan', meta: '2010 · Sci-Fi', accent: '#1E3A5F', metric: '98.4K watching' },
  { id: 'mv-2', category: 'movies', title: 'Interstellar', subtitle: 'Christopher Nolan', meta: '2014 · Sci-Fi', accent: '#0F172A', metric: '91.2K watching' },
  { id: 'mv-3', category: 'movies', title: 'The Prestige', subtitle: 'Christopher Nolan', meta: '2006 · Mystery', accent: '#3B2F2F', metric: '64.8K watching' },
  { id: 'mv-4', category: 'movies', title: '3 Idiots', subtitle: 'Rajkumar Hirani', meta: '2009 · Drama', accent: '#14532D', metric: '88.1K watching' },
  { id: 'mv-5', category: 'movies', title: 'Dangal', subtitle: 'Nitesh Tiwari', meta: '2016 · Sports', accent: '#7C2D12', metric: '73.5K watching' },
  { id: 'mv-6', category: 'movies', title: 'The Dark Knight', subtitle: 'Heath Ledger', meta: '2008 · Action', accent: '#18181B', metric: '112K watching' },
  { id: 'mv-7', category: 'movies', title: 'Titanic', subtitle: 'James Cameron', meta: '1997 · Romance', accent: '#1E40AF', metric: '84.9K watching' },
  { id: 'mv-8', category: 'movies', title: 'Avatar', subtitle: 'James Cameron', meta: '2009 · Fantasy', accent: '#0E7490', metric: '79.3K watching' },
  { id: 'mv-9', category: 'movies', title: 'Sholay', subtitle: 'Ramesh Sippy', meta: '1975 · Classic', accent: '#78350F', metric: '62.0K watching' },
  { id: 'mv-10', category: 'movies', title: 'Now You See Me', subtitle: 'Louis Leterrier', meta: '2013 · Thriller', accent: '#312E81', metric: '76.4K watching' },
  { id: 'mv-11', category: 'movies', title: 'Shutter Island', subtitle: 'Martin Scorsese', meta: '2010 · Mystery', accent: '#334155', metric: '69.2K watching' },
  { id: 'mv-12', category: 'movies', title: 'Drishyam', subtitle: 'Nishikant Kamat', meta: '2015 · Thriller', accent: '#1F2937', metric: '81.6K watching' },
  { id: 'mv-13', category: 'movies', title: 'Pushpa', subtitle: 'Allu Arjun', meta: '2021 · Action', accent: '#7F1D1D', metric: '95.7K watching' },
  { id: 'mv-14', category: 'movies', title: 'KGF Chapter 2', subtitle: 'Yash', meta: '2022 · Action', accent: '#422006', metric: '104K watching' },
  { id: 'mv-15', category: 'movies', title: 'RRR', subtitle: 'S. S. Rajamouli', meta: '2022 · Epic', accent: '#4C1D95', metric: '99.1K watching' },
  { id: 'mv-16', category: 'movies', title: 'Jurassic Park', subtitle: 'Steven Spielberg', meta: '1993 · Adventure', accent: '#365314', metric: '58.4K watching' },
  { id: 'mv-17', category: 'movies', title: 'The Matrix', subtitle: 'Wachowskis', meta: '1999 · Sci-Fi', accent: '#064E3B', metric: '83.0K watching' },
  { id: 'mv-18', category: 'movies', title: 'Jawan', subtitle: 'Shah Rukh Khan', meta: '2023 · Action', accent: '#881337', metric: '109K watching' },
  { id: 'mv-19', category: 'movies', title: 'Zindagi Na Milegi Dobara', subtitle: 'Zoya Akhtar', meta: '2011 · Drama', accent: '#0369A1', metric: '71.8K watching' },
  { id: 'mv-20', category: 'movies', title: 'Forrest Gump', subtitle: 'Robert Zemeckis', meta: '1994 · Drama', accent: '#1D4ED8', metric: '66.9K watching' },
  { id: 'mv-21', category: 'movies', title: 'Joker', subtitle: 'Joaquin Phoenix', meta: '2019 · Drama', accent: '#713F12', metric: '92.4K watching' },
  { id: 'mv-22', category: 'movies', title: 'Oppenheimer', subtitle: 'Cillian Murphy', meta: '2023 · Biography', accent: '#9A3412', metric: '107K watching' },
  { id: 'mv-23', category: 'movies', title: 'Pathaan', subtitle: 'Siddharth Anand', meta: '2023 · Spy', accent: '#1E293B', metric: '86.5K watching' },
  { id: 'mv-24', category: 'movies', title: 'Harry Potter', subtitle: 'Philosopher\'s Stone', meta: '2001 · Fantasy', accent: '#581C87', metric: '93.7K watching' },

  // Music
  { id: 'ms-0', category: 'music', title: 'Woh Jaadugar Aaya Hai', subtitle: 'Jaadugar Anthem', meta: 'Special Track', accent: '#4C1D95', metric: '176K listening' },
  { id: 'ms-1', category: 'music', title: 'Tum Hi Ho', subtitle: 'Arijit Singh', meta: 'Aashiqui 2', accent: '#7F1D1D', metric: '142K listening' },
  { id: 'ms-2', category: 'music', title: 'Blinding Lights', subtitle: 'The Weeknd', meta: 'After Hours', accent: '#991B1B', metric: '168K listening' },
  { id: 'ms-3', category: 'music', title: 'Shape of You', subtitle: 'Ed Sheeran', meta: 'Divide', accent: '#0369A1', metric: '154K listening' },
  { id: 'ms-4', category: 'music', title: 'Kesariya', subtitle: 'Arijit Singh', meta: 'Brahmastra', accent: '#9A3412', metric: '139K listening' },
  { id: 'ms-5', category: 'music', title: 'Believer', subtitle: 'Imagine Dragons', meta: 'Evolve', accent: '#3F3F46', metric: '126K listening' },
  { id: 'ms-6', category: 'music', title: 'Chaleya', subtitle: 'Arijit Singh · Shilpa Rao', meta: 'Jawan', accent: '#831843', metric: '131K listening' },
  { id: 'ms-7', category: 'music', title: 'Bohemian Rhapsody', subtitle: 'Queen', meta: 'Classic Rock', accent: '#1E1B4B', metric: '119K listening' },
  { id: 'ms-8', category: 'music', title: 'Apna Bana Le', subtitle: 'Arijit Singh', meta: 'Bhediya', accent: '#14532D', metric: '115K listening' },
  { id: 'ms-9', category: 'music', title: 'Perfect', subtitle: 'Ed Sheeran', meta: 'Ballad', accent: '#1E3A8A', metric: '128K listening' },
  { id: 'ms-10', category: 'music', title: 'Channa Mereya', subtitle: 'Arijit Singh', meta: 'Ae Dil Hai Mushkil', accent: '#4C1D95', metric: '112K listening' },
  { id: 'ms-11', category: 'music', title: 'Excuses', subtitle: 'AP Dhillon', meta: 'Punjabi Pop', accent: '#0F172A', metric: '108K listening' },
  { id: 'ms-12', category: 'music', title: 'Brown Munde', subtitle: 'AP Dhillon · Gurinder Gill', meta: 'Punjabi Hip-Hop', accent: '#422006', metric: '121K listening' },
  { id: 'ms-13', category: 'music', title: 'Tauba Tauba', subtitle: 'Karan Aujla', meta: 'Bad Newz', accent: '#713F12', metric: '149K listening' },
  { id: 'ms-14', category: 'music', title: 'Lover', subtitle: 'Diljit Dosanjh', meta: 'MoonChild Era', accent: '#9D174D', metric: '133K listening' },
  { id: 'ms-15', category: 'music', title: 'Hotel California', subtitle: 'Eagles', meta: 'Classic Rock', accent: '#78350F', metric: '96.4K listening' },
  { id: 'ms-16', category: 'music', title: 'Raataan Lambiyan', subtitle: 'Jubin Nautiyal', meta: 'Shershaah', accent: '#0E7490', metric: '104K listening' },
  { id: 'ms-17', category: 'music', title: 'Starboy', subtitle: 'The Weeknd', meta: 'Pop', accent: '#312E81', metric: '141K listening' },
  { id: 'ms-18', category: 'music', title: '295', subtitle: 'Sidhu Moose Wala', meta: 'Punjabi', accent: '#18181B', metric: '136K listening' },
  { id: 'ms-19', category: 'music', title: 'Someone Like You', subtitle: 'Adele', meta: 'Soul', accent: '#334155', metric: '101K listening' },
  { id: 'ms-20', category: 'music', title: 'Kal Ho Naa Ho', subtitle: 'Sonu Nigam', meta: 'Bollywood', accent: '#1E40AF', metric: '117K listening' },

  // Books
  { id: 'bk-1', category: 'books', title: 'Atomic Habits', subtitle: 'James Clear', meta: 'Self-Help · 2018', accent: '#B45309', metric: '68.2K reading' },
  { id: 'bk-2', category: 'books', title: 'The Alchemist', subtitle: 'Paulo Coelho', meta: 'Fiction · 1988', accent: '#92400E', metric: '59.4K reading' },
  { id: 'bk-3', category: 'books', title: 'Rich Dad Poor Dad', subtitle: 'Robert Kiyosaki', meta: 'Finance · 1997', accent: '#5B21B6', metric: '74.1K reading' },
  { id: 'bk-4', category: 'books', title: 'Ikigai', subtitle: 'Héctor García', meta: 'Lifestyle · 2016', accent: '#047857', metric: '61.9K reading' },
  { id: 'bk-5', category: 'books', title: 'Sapiens', subtitle: 'Yuval Noah Harari', meta: 'History · 2011', accent: '#9A3412', metric: '52.8K reading' },
  { id: 'bk-6', category: 'books', title: 'The Psychology of Money', subtitle: 'Morgan Housel', meta: 'Finance · 2020', accent: '#0F766E', metric: '71.3K reading' },
  { id: 'bk-7', category: 'books', title: 'Think and Grow Rich', subtitle: 'Napoleon Hill', meta: 'Classic · 1937', accent: '#78350F', metric: '48.7K reading' },
  { id: 'bk-8', category: 'books', title: 'Wings of Fire', subtitle: 'A. P. J. Abdul Kalam', meta: 'Biography · 1999', accent: '#1E40AF', metric: '56.1K reading' },
  { id: 'bk-9', category: 'books', title: 'The Power of Now', subtitle: 'Eckhart Tolle', meta: 'Mindfulness', accent: '#3F6212', metric: '44.5K reading' },
  { id: 'bk-10', category: 'books', title: 'Bhagavad Gita', subtitle: 'Vyasa', meta: 'Philosophy', accent: '#9A3412', metric: '89.6K reading' },
  { id: 'bk-11', category: 'books', title: 'Sherlock Holmes', subtitle: 'Arthur Conan Doyle', meta: 'Mystery', accent: '#1F2937', metric: '54.3K reading' },
  { id: 'bk-12', category: 'books', title: 'Harry Potter', subtitle: 'J. K. Rowling', meta: 'Fantasy', accent: '#4C1D95', metric: '91.8K reading' },
  { id: 'bk-13', category: 'books', title: '1984', subtitle: 'George Orwell', meta: 'Dystopian', accent: '#334155', metric: '49.2K reading' },
  { id: 'bk-14', category: 'books', title: 'Deep Work', subtitle: 'Cal Newport', meta: 'Productivity', accent: '#1E3A5F', metric: '46.0K reading' },
  { id: 'bk-15', category: 'books', title: 'The Secret', subtitle: 'Rhonda Byrne', meta: 'Self-Help', accent: '#7C2D12', metric: '51.4K reading' },
  { id: 'bk-16', category: 'books', title: 'The Hobbit', subtitle: 'J. R. R. Tolkien', meta: 'Fantasy', accent: '#166534', metric: '43.9K reading' },

  // TV Shows
  { id: 'tv-1', category: 'tv', title: 'Breaking Bad', subtitle: 'Crime Drama', meta: '5 Seasons', accent: '#14532D', metric: '94.2K watching' },
  { id: 'tv-2', category: 'tv', title: 'Stranger Things', subtitle: 'Sci-Fi Horror', meta: '4 Seasons', accent: '#7F1D1D', metric: '118K watching' },
  { id: 'tv-3', category: 'tv', title: 'Money Heist', subtitle: 'Heist Thriller', meta: '5 Parts', accent: '#991B1B', metric: '106K watching' },
  { id: 'tv-4', category: 'tv', title: 'Friends', subtitle: 'Sitcom', meta: '10 Seasons', accent: '#1E3A8A', metric: '111K watching' },
  { id: 'tv-5', category: 'tv', title: 'Game of Thrones', subtitle: 'Epic Fantasy', meta: '8 Seasons', accent: '#18181B', metric: '97.5K watching' },
  { id: 'tv-6', category: 'tv', title: 'Mirzapur', subtitle: 'Crime Thriller', meta: '3 Seasons', accent: '#7C2D12', metric: '89.1K watching' },
  { id: 'tv-7', category: 'tv', title: 'Panchayat', subtitle: 'Comedy Drama', meta: '3 Seasons', accent: '#3F6212', metric: '84.3K watching' },
  { id: 'tv-8', category: 'tv', title: 'The Office', subtitle: 'Comedy', meta: '9 Seasons', accent: '#334155', metric: '90.8K watching' },
  { id: 'tv-9', category: 'tv', title: 'Sherlock', subtitle: 'Mystery', meta: '4 Seasons', accent: '#1E293B', metric: '77.4K watching' },
  { id: 'tv-10', category: 'tv', title: 'Squid Game', subtitle: 'Survival Thriller', meta: '2 Seasons', accent: '#9D174D', metric: '124K watching' },
  { id: 'tv-11', category: 'tv', title: 'Sacred Games', subtitle: 'Neo-Noir', meta: '2 Seasons', accent: '#422006', metric: '68.6K watching' },
  { id: 'tv-12', category: 'tv', title: 'Dark', subtitle: 'Sci-Fi Mystery', meta: '3 Seasons', accent: '#0F172A', metric: '72.9K watching' },
  { id: 'tv-13', category: 'tv', title: 'Peaky Blinders', subtitle: 'Period Crime', meta: '6 Seasons', accent: '#27272A', metric: '86.2K watching' },
  { id: 'tv-14', category: 'tv', title: 'The Family Man', subtitle: 'Spy Thriller', meta: '2 Seasons', accent: '#0E7490', metric: '79.7K watching' },
];

export const VESPER_DEFAULT_CUSTOM_LISTS: VesperCustomList[] = [
  {
    id: 'cl-names',
    name: 'Baby Names',
    subtitle: 'Most searched this week',
    items: ['Aarav', 'Vihaan', 'Ananya', 'Diya', 'Kabir', 'Rohan', 'Priya', 'Meera', 'Arjun', 'Kavya', 'Riya', 'Dev', 'Ishaan', 'Sana', 'Tara', 'Yash'],
    updatedAt: Date.now(),
  },
  {
    id: 'cl-places',
    name: 'Dream Destinations',
    subtitle: 'Trending travel spots',
    items: ['Paris', 'Tokyo', 'Dubai', 'London', 'Bali', 'New York', 'Switzerland', 'Maldives', 'Singapore', 'Rome', 'Goa', 'Manali', 'Jaipur', 'Istanbul'],
    updatedAt: Date.now(),
  },
  {
    id: 'cl-celebs',
    name: 'Celebrities',
    subtitle: 'Most talked about today',
    items: ['Shah Rukh Khan', 'Virat Kohli', 'Taylor Swift', 'Diljit Dosanjh', 'Salman Khan', 'Elon Musk', 'Priyanka Chopra', 'Lionel Messi', 'Arijit Singh', 'Cristiano Ronaldo', 'Deepika Padukone', 'MS Dhoni'],
    updatedAt: Date.now(),
  },
  {
    id: 'cl-teams',
    name: 'Sports Teams',
    subtitle: 'Top fan searches',
    items: ['India', 'Mumbai Indians', 'CSK', 'RCB', 'Real Madrid', 'Barcelona', 'Argentina', 'Brazil', 'Manchester United', 'Liverpool', 'Australia', 'England'],
    updatedAt: Date.now(),
  },
];

export const CARD_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const CARD_SUITS = ['S', 'H', 'D', 'C'] as const;

export type VesperCardSuit = (typeof CARD_SUITS)[number];
export type VesperCardRank = (typeof CARD_RANKS)[number];

export interface VesperCardInfo {
  code: string; // e.g. 'AS', '7H'
  rank: VesperCardRank;
  suit: VesperCardSuit;
  symbol: string;
  suitName: string;
  label: string;
  color: '#111827' | '#DC2626';
}

export const SUIT_META: Record<VesperCardSuit, { symbol: string; name: string; color: '#111827' | '#DC2626' }> = {
  S: { symbol: '♠', name: 'Spades', color: '#111827' },
  H: { symbol: '♥', name: 'Hearts', color: '#DC2626' },
  D: { symbol: '♦', name: 'Diamonds', color: '#DC2626' },
  C: { symbol: '♣', name: 'Clubs', color: '#111827' },
};

export const FULL_VESPER_DECK: VesperCardInfo[] = CARD_SUITS.flatMap((suit) =>
  CARD_RANKS.map((rank) => {
    const meta = SUIT_META[suit];
    return {
      code: `${rank}${suit}`,
      rank,
      suit,
      symbol: meta.symbol,
      suitName: meta.name,
      label: `${rank}${meta.symbol} (${rank} of ${meta.name})`,
      color: meta.color,
    };
  })
);

export function parseCardCode(input: string): VesperCardInfo {
  const clean = (input || '').trim().toUpperCase();
  const direct = FULL_VESPER_DECK.find(
    (c) => c.code === clean || `${c.rank}${c.symbol}` === clean
  );
  if (direct) return direct;

  // Fuzzy match by rank name or label
  const rankMap: Record<string, VesperCardRank> = {
    ACE: 'A', TWO: '2', THREE: '3', FOUR: '4', FIVE: '5', SIX: '6',
    SEVEN: '7', EIGHT: '8', NINE: '9', TEN: '10', JACK: 'J', QUEEN: 'Q', KING: 'K',
  };
  let foundRank: VesperCardRank | null = null;
  let foundSuit: VesperCardSuit | null = null;
  for (const r of CARD_RANKS) {
    if (new RegExp(`\\b${r}\\b`).test(clean)) { foundRank = r; break; }
  }
  if (!foundRank) {
    for (const [word, r] of Object.entries(rankMap)) {
      if (clean.includes(word)) { foundRank = r; break; }
    }
  }
  if (clean.includes('SPADE') || clean.includes('♠')) foundSuit = 'S';
  else if (clean.includes('HEART') || clean.includes('♥')) foundSuit = 'H';
  else if (clean.includes('DIAMOND') || clean.includes('♦')) foundSuit = 'D';
  else if (clean.includes('CLUB') || clean.includes('♣')) foundSuit = 'C';

  if (foundRank && foundSuit) {
    const match = FULL_VESPER_DECK.find((c) => c.rank === foundRank && c.suit === foundSuit);
    if (match) return match;
  }
  return FULL_VESPER_DECK[0]; // default Ace of Spades
}
