// A round picture for each item, like the round icons in Structured and Tiimo, drawn as black-and-white line icons.
// Guessed from the title unless one was picked. Items saved with an emoji before keep a matching icon.
import { glyph, GLYPHS } from './glyphs.js';
import { ICON_WORDS } from './iconwords.js';
const RULES = [
  [/brush(ing)? (my |the kids'? )?teeth|floss/i, 'toothbrush'], [/shower/i, 'shower-head'], [/\bbath(e|e?s)?\b/i, 'bath'], [/dishes|dishwasher/i, 'utensils-crossed'], [/pizza/i, 'pizza'], [/tea\b/i, 'cup-soda'],
  [/dentist|teeth|tooth/i, 'smile'], [/doctor|dr\.?\s|clinic|checkup|appointment/i, 'stethoscope'], [/pharmacy|medicine|pills?|vitamin/i, 'pill'],
  [/gym|workout|exercise|lift|weights/i, 'dumbbell'], [/\brun\b|running|jog/i, 'activity'], [/walk/i, 'footprints'], [/swim/i, 'waves'], [/bike|cycling/i, 'bike'],
  [/groceries|grocery|shop|store|buy|order|amazon/i, 'shopping-cart'], [/call|phone|ring/i, 'phone'], [/e-?mail|inbox|reply/i, 'mail'], [/mail|post office|package/i, 'package'],
  [/meeting|meet|zoom|interview/i, 'users'], [/breakfast|lunch|dinner|supper|eat|restaurant|meal/i, 'utensils'], [/coffee/i, 'coffee'], [/cook|bake|recipe/i, 'chef-hat'],
  [/shiur|learn|gemara|gemora|chavrusa|chavrusah|seder|daf|mishna|torah|chumash/i, 'book-open'], [/daven|shacharis|shachris|mincha|maariv|minyan|shul|tefill/i, 'hand-heart'],
  [/shabbos|shabbat|candle|yom ?tov|chag/i, 'candle'], [/yahrzeit|yartzeit/i, 'candle'], [/birthday|bday/i, 'cake'], [/wedding|chasuna|chasunah|vort|engagement/i, 'gem'],
  [/simcha|party|bar mitzva|bris|kiddush/i, 'party-popper'], [/flight|fly|airport|trip|travel|vacation/i, 'plane'], [/car|oil change|mechanic|gas\b/i, 'car'],
  [/pay|bill|bank|rent|tax|invoice|money/i, 'credit-card'], [/clean|vacuum|mop|tidy/i, 'sparkles'], [/laundry|wash clothes|fold/i, 'shirt'], [/trash|garbage|recycling/i, 'trash-2'],
  [/read|book/i, 'library'], [/study|homework|test|exam|essay|class|course|college/i, 'graduation-cap'], [/school|class|teach/i, 'school'], [/work|office|project|deadline/i, 'briefcase'],
  [/kids?|children|pick ?up|drop ?off|carpool/i, 'baby'], [/haircut|barber/i, 'scissors'], [/sleep|nap|bed/i, 'bed'], [/water|drink/i, 'droplet'],
  [/music|practice|piano|guitar/i, 'music'], [/garden|plants?/i, 'sprout'], [/pet|dog|cat|vet\b/i, 'paw-print'], [/write|journal|blog/i, 'notebook-pen'], [/code|bug|deploy/i, 'laptop'],
  [/movie|film|cinema|show|tv\b/i, 'clapperboard'], [/kiddush|wine|l'?chaim/i, 'wine'], [/alarm|wake up/i, 'alarm-clock'], [/print/i, 'printer'], [/photo|picture|camera/i, 'camera'], [/video call|facetime/i, 'video'], [/text|message|whatsapp/i, 'message-circle'], [/game|match|ball/i, 'trophy'], [/gift|present/i, 'gift'], [/fix|repair|install/i, 'wrench'], [/plan|review/i, 'folder-kanban'], [/outline|draft|notes?\b/i, 'file-text'], [/submit|upload|send/i, 'send'],
];
const LEGACY = {'🦷': 'smile', '🩺': 'stethoscope', '💊': 'pill', '💪': 'dumbbell', '🏃': 'activity', '🚶': 'footprints', '🏊': 'waves', '🚴': 'bike', '🛒': 'shopping-cart', '📞': 'phone', '✉️': 'mail', '📬': 'package', '👥': 'users', '🍽️': 'utensils', '☕': 'coffee', '🍳': 'chef-hat', '📖': 'book-open', '🙏': 'hand-heart', '🕯️': 'candle', '🎂': 'cake', '💍': 'gem', '🎉': 'party-popper', '✈️': 'plane', '🚗': 'car', '💳': 'credit-card', '🧹': 'sparkles', '🧺': 'shirt', '🗑️': 'trash-2', '📚': 'library', '✏️': 'pencil', '🏫': 'school', '💼': 'briefcase', '🧒': 'baby', '💈': 'scissors', '😴': 'bed', '💧': 'droplet', '🎵': 'music', '🪴': 'sprout', '🐾': 'paw-print', '📝': 'notebook-pen', '💻': 'laptop', '🎬': 'clapperboard', '🏀': 'trophy', '🎁': 'gift', '🔧': 'wrench', '🗂️': 'folder-kanban', '✅': 'circle-check', '📅': 'calendar', '⭐': 'star', '🔥': 'flame', '🏠': 'house', '❤️': 'heart', '🌙': 'moon', '🛏️': 'bed', '📵': 'smartphone', '☀️': 'sun', '🌅': 'sunrise', '🌆': 'sunset', '🌇': 'sunset', '📁': 'folder', '🎯': 'target', '📍': 'map-pin'};
// The icon picker, in groups; every editor shows the same one (iconPicker below).
export const ICON_GROUPS = [
  ["Basics", ["circle-check", "star", "flame", "heart", "target", "flag", "award", "trophy", "medal", "rocket", "lightbulb", "zap", "sparkles", "bell", "bell-ring", "pin", "bookmark", "circle-alert", "thumbs-up", "smile", "laugh"]],
  ["Time", ["calendar", "calendar-check", "calendar-days", "calendar-clock", "calendar-heart", "clock", "watch", "alarm-clock", "timer", "timer-reset", "hourglass", "sun", "sunrise", "sunset", "moon", "sun-moon", "cloud-sun", "cloud-rain", "snowflake", "umbrella"]],
  ["Self-care", ["shower-head", "bath", "droplets", "toothbrush", "brush-cleaning", "scissors", "glasses", "shirt", "bed", "bed-double", "bed-single", "sofa", "armchair", "heart-pulse", "brain", "eye", "ear", "person-standing", "flower", "leaf"]],
  ["Health", ["stethoscope", "pill", "pill-bottle", "syringe", "thermometer", "bandage", "hospital", "ambulance", "smile-plus", "scale", "activity", "dumbbell", "footprints", "bike", "waves", "mountain", "mountain-snow"]],
  ["Food & drink", ["utensils", "utensils-crossed", "chef-hat", "cooking-pot", "microwave", "refrigerator", "coffee", "cup-soda", "glass-water", "milk", "wine", "beer", "martini", "soup", "salad", "sandwich", "pizza", "croissant", "egg-fried", "beef", "drumstick", "fish", "apple", "banana", "cherry", "grape", "citrus", "carrot", "wheat", "cookie", "candy", "popcorn", "ice-cream-cone", "ice-cream-bowl", "cake", "cake-slice"]],
  ["Home", ["house", "house-plus", "lamp", "lamp-desk", "plug", "battery-charging", "wifi", "key", "key-round", "lock", "door-open", "washing-machine", "trash-2", "recycle", "spray-can", "paint-roller", "paintbrush", "hammer", "wrench", "drill", "sprout", "flower-2", "tree-pine", "trees"]],
  ["Errands & money", ["shopping-cart", "shopping-basket", "shopping-bag", "store", "tag", "ticket", "receipt", "receipt-text", "credit-card", "wallet", "banknote", "coins", "hand-coins", "piggy-bank", "landmark", "building-2", "package", "mail", "mail-open", "send", "printer"]],
  ["Work & school", ["briefcase", "briefcase-business", "laptop", "monitor", "keyboard", "smartphone", "phone", "phone-call", "video", "message-circle", "inbox", "at-sign", "users", "users-round", "user", "user-round", "contact", "handshake", "presentation", "clipboard-list", "clipboard-check", "list-todo", "file-text", "file-check", "folder", "folder-kanban", "notebook", "notebook-pen", "pencil", "pen-line", "pen-tool", "highlighter", "ruler", "calculator", "book-open", "book-marked", "library", "graduation-cap", "school", "backpack", "languages", "flask-conical", "microscope", "newspaper"]],
  ["Faith & family", ["candle", "star-of-david", "scroll-text", "scroll", "book-heart", "church", "hand-heart", "heart-handshake", "hand-helping", "baby", "gift", "party-popper", "balloon", "gem"]],
  ["Travel", ["car", "car-front", "bus", "bus-front", "train-front", "plane", "plane-takeoff", "ship", "sailboat", "truck", "fuel", "map", "map-pin", "map-pinned", "navigation", "compass", "globe", "luggage", "hotel", "tent", "tent-tree", "anchor"]],
  ["Fun", ["music", "music-2", "guitar", "piano", "drum", "headphones", "mic", "mic-vocal", "radio", "podcast", "camera", "image", "film", "clapperboard", "tv", "tv-minimal-play", "gamepad-2", "joystick", "puzzle", "dice-5", "dice-6", "palette", "brush", "volleyball", "goal"]],
  ["Animals", ["paw-print", "dog", "cat", "bird", "rabbit", "turtle", "bone", "bug", "squirrel", "rat", "snail", "worm"]],
  ["People", ["user-plus", "accessibility", "hand", "thumbs-down", "frown", "meh", "angry", "annoyed", "hand-metal", "pointer", "grab", "speech", "messages-square", "venus", "mars"]],
  ["Weather & nature", ["cloud", "cloud-snow", "cloud-lightning", "wind", "tornado", "rainbow", "droplet", "feather", "shell", "egg"]],
  ["Tech", ["speaker", "volume-2", "volume-x", "flashlight", "battery", "mouse", "tablet", "headset", "radio-tower", "satellite", "qr-code", "barcode", "nfc", "rss", "signal", "power", "fingerprint", "scan", "scan-face", "cpu", "hard-drive", "database", "server", "usb", "bluetooth", "cast", "airplay", "bot"]],
  ["Tools & things", ["building", "factory", "warehouse", "castle", "tower-control", "fence", "toilet", "fan", "heater", "air-vent", "plug-zap", "screwdriver", "shovel", "axe", "pickaxe", "sword", "shield", "shield-check", "shield-alert", "crown", "wand-sparkles", "magnet", "telescope", "atom", "dna", "binoculars", "fishing-hook", "kayak", "motorbike", "traffic-cone", "cigarette", "handbag", "book", "paperclip", "eraser", "stamp", "sticker", "notepad-text", "clipboard", "file", "archive", "box", "images", "frame", "theater", "drama", "settings", "search"]],
  ["Shapes & signs", ["plus", "minus", "check", "x", "circle-x", "circle-help", "info", "triangle-alert", "ban", "square", "circle", "triangle", "hexagon", "octagon", "diamond", "pentagon", "infinity", "hash", "percent", "dollar-sign", "euro", "pound-sterling", "japanese-yen", "bitcoin", "asterisk", "quote", "type", "bold", "copyright", "badge-check", "heart-crack", "moon-star", "cross", "skull", "ghost", "sparkle", "loader", "radar", "command", "option", "chart-bar", "chart-pie", "chart-line", "trending-up", "trending-down", "layers", "shapes", "layout-grid", "grid-3x3", "list", "list-checks", "list-ordered", "toggle-left", "sliders-horizontal"]],
  ["Arrows & media", ["arrow-up", "arrow-down", "arrow-left", "arrow-right", "arrow-up-right", "refresh-cw", "repeat", "shuffle", "rotate-ccw", "undo-2", "redo-2", "play", "pause", "link", "share", "share-2", "cloud-upload", "cloud-download", "download", "upload", "log-in", "log-out", "maximize", "minimize", "filter", "sort-asc", "clock-3", "history", "bell-off", "eye-off", "lock-open"]],
];

export function guess(title, kind) {
  for (const [re, e] of RULES) if (re.test(title || '')) return e;
  return kind === 'event' ? 'calendar' : kind === 'habit' ? 'star' : kind === 'project' ? 'folder-kanban' : 'clipboard-list';
}
export const iconName = (rec) => { const e = LEGACY[rec.emoji] || rec.emoji; return GLYPHS[e] ? e : guess(rec.title, rec.k); };
// The icon as markup, ready to drop into a bubble.
export const emojiOf = (rec) => glyph(iconName(rec));
export { glyph };

// The icon choices every editor shows: a search box, then the icons in groups. cur is the picked icon ('' = Auto);
// auto: false leaves the Auto choice out. The radios are named "emoji", as the editors read them.
const escA = (s) => String(s).replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]);
export function iconChoices(cur, { auto = true } = {}) {
  const one = (e) => `<label data-w="${escA(e.replace(/-/g, ' ') + ' ' + (ICON_WORDS[e] || ''))}"><input type="radio" name="emoji" value="${e}" ${cur === e ? 'checked' : ''} aria-label="${e.replace(/-/g, ' ')}"><span>${glyph(e)}</span></label>`;
  return `<input type="search" class="iconsearch" placeholder="Search icons: shower, coffee, car…" aria-label="Search icons" enterkeyhint="search" autocomplete="off">
    <div class="emojis" role="radiogroup" aria-label="Icon">${auto ? `<label class="auto" data-w="auto"><input type="radio" name="emoji" value="" ${cur ? '' : 'checked'} aria-label="Auto"><span>Auto</span></label>` : ''}${ICON_GROUPS.map(([g, list]) => `<h4 class="icongroup">${g}</h4>${list.map(one).join('')}`).join('')}<p class="hint none" hidden>No icon matches that.</p></div>`;
}
// Typing in the search box shows only the icons whose name or words match, and hides empty group headings.
if (typeof document !== 'undefined') {
  document.addEventListener('input', (ev) => {
    const box = ev.target.closest?.('.iconsearch');
    if (!box) return;
    const grid = box.nextElementSibling, q = box.value.trim().toLowerCase();
    let any = false, head = null, shown = 0;
    const close = () => { if (head) head.hidden = !!q && !shown; };
    for (const el of grid.children) {
      if (el.tagName === 'H4') { close(); head = el; shown = 0; continue; }
      if (el.tagName !== 'LABEL') continue;
      const hit = !q || el.dataset.w.includes(q);
      el.hidden = !hit; if (hit) { shown++; any = true; }
    }
    close();
    grid.querySelector('.none').hidden = any;
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.closest?.('.iconsearch')) ev.preventDefault(); });
}
