/** What Stella says when Voice mode opens. Written here, so it is instant and needs no reply from the AI service. */

// [morning, afternoon, evening, invitation to speak]
const GREETINGS: Record<string, readonly [string, string, string, string]> = {
  en: ["Good morning", "Good afternoon", "Good evening", "I'm listening."],
  es: ["Buenos días", "Buenas tardes", "Buenas noches", "Te escucho."],
  fr: ["Bonjour", "Bon après-midi", "Bonsoir", "Je vous écoute."],
  de: ["Guten Morgen", "Guten Tag", "Guten Abend", "Ich höre zu."],
  it: ["Buongiorno", "Buon pomeriggio", "Buonasera", "Ti ascolto."],
  pt: ["Bom dia", "Boa tarde", "Boa noite", "Estou a ouvir."],
  nl: ["Goedemorgen", "Goedemiddag", "Goedenavond", "Ik luister."],
  el: ["Καλημέρα", "Καλό απόγευμα", "Καλησπέρα", "Σε ακούω."],
  pl: ["Dzień dobry", "Dzień dobry", "Dobry wieczór", "Słucham."],
  sv: ["God morgon", "God eftermiddag", "God kväll", "Jag lyssnar."],
  tr: ["Günaydın", "İyi günler", "İyi akşamlar", "Seni dinliyorum."],
  ar: ["صباح الخير", "مساء الخير", "مساء الخير", "أنا أسمعك."],
  hi: ["सुप्रभात", "नमस्ते", "शुभ संध्या", "मैं सुन रही हूँ।"],
  ja: ["おはようございます", "こんにちは", "こんばんは", "どうぞ、お話しください。"],
  ko: ["좋은 아침이에요", "안녕하세요", "좋은 저녁이에요", "말씀하세요."],
  zh: ["早上好", "下午好", "晚上好", "我在听。"],
};

const FALLBACK = GREETINGS["en"] as readonly [string, string, string, string];
/** Languages that join the name with their own comma and end the phrase differently. */
const COMMA: Record<string, string> = { ar: "، ", ja: "、", zh: "，" };
const STOP: Record<string, string> = { ja: "。", zh: "。", hi: "।" };

/**
 * A short greeting for the time of day, in the language Stella speaks.
 * `name` is empty when the user has not given one or asked not to be named.
 */
export function voiceGreeting(hour: number, name: string, language: string): string {
  const code = language.split("-")[0]?.toLowerCase() ?? "en";
  const [morning, afternoon, evening, invite] = GREETINGS[code] ?? FALLBACK;
  const hello = hour >= 5 && hour < 12 ? morning : hour >= 12 && hour < 18 ? afternoon : evening;
  const who = name.trim();
  const opening = who ? `${hello}${COMMA[code] ?? ", "}${who}` : hello;
  const stop = STOP[code] ?? ".";
  return `${opening}${stop}${stop === "." || stop === "।" ? " " : ""}${invite}`;
}
