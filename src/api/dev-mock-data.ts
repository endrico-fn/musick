import type { AlbumSummary, Lyrics, MoodCategory, Track } from "./types";

function makeArtSvg(hueA: number, hueB: number, label: string, wide = false): string {
  const w = wide ? 1200 : 480;
  const h = wide ? 500 : 480;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="hsl(${hueA},48%,28%)"/><stop offset="100%" stop-color="hsl(${hueB},34%,12%)"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${Math.round(w * 0.65)}" cy="${Math.round(h * 0.38)}" r="${Math.round(h * 0.34)}" fill="hsl(${hueA},62%,48%)" fill-opacity="0.22"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="hsl(0,0%,94%)" fill-opacity="0.88" font-family="sans-serif" font-size="${wide ? 64 : 42}" font-weight="600" letter-spacing="4">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const ART_AM = makeArtSvg(208, 224, "AM");
export const ART_FREEDOM = makeArtSvg(198, 218, "FREEDOM");
const ART_FWN = makeArtSvg(28, 16, "505");
const ART_HUMBUG = makeArtSvg(342, 282, "HUMBUG");
const ART_CAR = makeArtSvg(40, 24, "THE CAR");
export const BANNER_AM = makeArtSvg(28, 215, "ARCTIC MONKEYS", true);

type TrackRowSeed = [
  string,
  string,
  string,
  string,
  string,
  string,
  number,
  string,
  string,
  boolean?,
];

const TRACK_SEEDS: TrackRowSeed[] = [
  [
    "m-no1",
    "No. 1 Party Anthem",
    "Arctic Monkeys",
    "UC-am",
    "AM",
    "MPREb_am",
    243,
    ART_AM,
    "612M plays",
  ],
  [
    "m-505",
    "505",
    "Arctic Monkeys",
    "UC-am",
    "Favourite Worst Nightmare",
    "MPREb_fwn",
    253,
    ART_FWN,
    "1.9B plays",
  ],
  [
    "m-iwby",
    "I Wanna Be Yours",
    "Arctic Monkeys",
    "UC-am",
    "AM",
    "MPREb_am",
    184,
    ART_AM,
    "2.6B plays",
  ],
  [
    "m-high",
    "Why'd You Only Call Me When You're High? (Studio Master Edition)",
    "Arctic Monkeys",
    "UC-am",
    "AM",
    "MPREb_am",
    161,
    ART_AM,
    "1.4B plays",
    true,
  ],
  ["m-rumine", "R U Mine?", "Arctic Monkeys", "UC-am", "AM", "MPREb_am", 201, ART_AM, "1.1B plays"],
  [
    "m-diwk",
    "Do I Wanna Know?",
    "Arctic Monkeys",
    "UC-am",
    "AM",
    "MPREb_am",
    272,
    ART_AM,
    "2.3B plays",
  ],
  [
    "m-arabella",
    "Knee Socks",
    "Arctic Monkeys, Josh Homme",
    "UC-am",
    "AM",
    "MPREb_am",
    258,
    ART_AM,
    "488M plays",
    true,
  ],
  [
    "m-snap",
    "Snap Out of It",
    "Arctic Monkeys",
    "UC-am",
    "AM",
    "MPREb_am",
    193,
    ART_AM,
    "521M plays",
  ],
  [
    "m-bwy",
    "Be With You",
    "Akon",
    "UC-akon",
    "Freedom",
    "MPREb_freedom",
    231,
    ART_FREEDOM,
    "390M plays",
  ],
  [
    "m-corner",
    "Cornerstone",
    "Arctic Monkeys",
    "UC-am",
    "Humbug",
    "MPREb_humbug",
    198,
    ART_HUMBUG,
    "318M plays",
  ],
];

export const PREVIEW_TRACKS: Track[] = TRACK_SEEDS.map(
  ([
    id,
    title,
    artist,
    artist_id,
    album,
    album_id,
    duration_secs,
    thumbnail_url,
    play_count,
    explicit = false,
  ]) => ({
    id,
    title,
    artist,
    artist_id,
    album,
    album_id,
    duration_secs,
    play_count,
    thumbnail_url,
    explicit,
    source_kind: "audio_track",
    artwork_aspect: "square",
  }),
);

type AlbumSeed = [string, string, string, string, string, string];

const ALBUM_SEEDS: AlbumSeed[] = [
  ["MPREb_am", "AM", "Arctic Monkeys", "UC-am", "2013", ART_AM],
  ["MPREb_freedom", "Freedom", "Akon", "UC-akon", "2008", ART_FREEDOM],
  ["MPREb_car", "The Car", "Arctic Monkeys", "UC-am", "2022", ART_CAR],
  ["MPREb_humbug", "Humbug", "Arctic Monkeys", "UC-am", "2009", ART_HUMBUG],
  ["MPREb_fwn", "Favourite Worst Nightmare", "Arctic Monkeys", "UC-am", "2007", ART_FWN],
  ["MPREb_tbhc", "Tranquility Base Hotel & Casino", "Arctic Monkeys", "UC-am", "2018", ART_CAR],
  ["MPREb_sias", "Suck It and See", "Arctic Monkeys", "UC-am", "2011", ART_HUMBUG],
  [
    "MPREb_wpsiatwin",
    "Whatever People Say I Am, That's What I'm Not",
    "Arctic Monkeys",
    "UC-am",
    "2006",
    ART_AM,
  ],
];

export const PREVIEW_ALBUMS: AlbumSummary[] = ALBUM_SEEDS.map(
  ([browse_id, title, artist, artist_id, year, thumbnail_url]) => ({
    browse_id,
    title,
    artist,
    artist_id,
    year,
    album_type: "Album",
    thumbnail_url,
  }),
);

const mkMoods = (labels: string[]): MoodCategory[] =>
  labels.map((title) => ({ title, query: `${title} music` }));

export const PREVIEW_MOOD_CHIPS: MoodCategory[] = mkMoods([
  "Relax",
  "Commute",
  "Romance",
  "Energize",
  "Sleep",
  "Feel good",
  "Sad",
  "Party",
  "Focus",
  "Workout",
]);

export const PREVIEW_MOODS: MoodCategory[] = mkMoods([
  "Focus",
  "Chill",
  "Commute",
  "Energize",
  "Indie & Alternative",
  "Sleep",
  "Electronic",
  "Jazz",
  "Rock",
  "Acoustic",
  "Workout",
  "J-Pop",
  "Classical",
  "Lo-Fi Beats",
  "Soul & R&B",
  "Blues",
  "Folk & Acoustic",
  "Hip-Hop",
  "Dance & Electronic",
  "Soundtracks",
]);

export const PREVIEW_LYRICS: Lyrics = {
  track_id: "m-no1",
  track_name: "No. 1 Party Anthem",
  artist_name: "Arctic Monkeys",
  synced: [
    { time_ms: 10000, text: "So you're on the prowl wondering whether" },
    { time_ms: 16000, text: "She left already or not" },
    { time_ms: 22000, text: "Leather jacket, collar popped like antenna" },
    { time_ms: 28000, text: "Never knowing when to stop" },
    { time_ms: 35000, text: "Come on, come on, come on" },
    { time_ms: 42000, text: "Before the moment's gone" },
    { time_ms: 48000, text: "Number one party anthem" },
    { time_ms: 55000, text: "• • •" },
    { time_ms: 62000, text: "Yeah, yeah" },
    { time_ms: 70000, text: "The look of love, the rush of blood" },
    { time_ms: 78000, text: "The 'she's with me' is the Gallic shrug" },
  ],
  plain: null,
  instrumental: false,
  source: "LRCLIB",
};

export const PREVIEW_TRANSLATED_ID = [
  "Jadi kau sedang mencari tahu apakah",
  "Dia sudah pergi atau belum",
  "Jaket kulit, kerah tegak bak antena",
  "Tak pernah tahu kapan harus berhenti",
  "Ayo, ayo, ayo",
  "Sebelum momennya berlalu",
  "Lagu pesta nomor satu",
  "• • •",
  "Ya, ya",
  "Tatapan cinta, debaran darah",
  "Sikap acuh yang berarti dia bersamaku",
];
