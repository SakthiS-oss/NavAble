export const LANGUAGES = [
  ["en-US", "English"],
  ["es-ES", "Español"],
  ["hi-IN", "हिन्दी"],
  ["fr-FR", "Français"],
  ["zh-CN", "中文"],
  ["ar-SA", "العربية"],
];
const packs = {
  "en-US": [
    "Where are you starting from? Say a place name, or say my location.",
    "Where would you like to go?",
    "Describe your condition and the paths you can or cannot manage.",
    "Listening. Pause when finished.",
    "Processing your speech…",
    "Start listening",
    "Finish speaking",
    "Cancel",
    "Try again",
    "Use voice",
    "Speak your profile",
    "Repeat direction",
    "Use these places",
    "Choose a place",
    "Say the number of your choice.",
    "Use this profile",
    "Start navigation",
    "My location",
    "Directions",
  ],
  "es-ES": [
    "¿Desde dónde sales? Di un lugar o mi ubicación.",
    "¿Adónde quieres ir?",
    "Describe tu condición y los caminos que puedes o no puedes recorrer.",
    "Escuchando. Haz una pausa al terminar.",
    "Procesando tu voz…",
    "Escuchar",
    "Terminar",
    "Cancelar",
    "Reintentar",
    "Usar voz",
    "Dictar perfil",
    "Repetir indicación",
    "Usar estos lugares",
    "Elige un lugar",
    "Di el número de tu opción.",
    "Usar este perfil",
    "Iniciar navegación",
    "Mi ubicación",
    "Indicaciones",
  ],
  "hi-IN": [
    "आप कहाँ से शुरू करेंगे? जगह का नाम या मेरा स्थान कहें।",
    "आप कहाँ जाना चाहते हैं?",
    "अपनी स्थिति और जिन रास्तों पर आप जा सकते हैं या नहीं जा सकते हैं, उनके बारे में बताएं।",
    "सुन रहा है। पूरा होने पर रुकें।",
    "आवाज़ समझी जा रही है…",
    "बोलना शुरू करें",
    "पूरा हुआ",
    "रद्द करें",
    "फिर कोशिश करें",
    "आवाज़ से चुनें",
    "प्रोफ़ाइल बोलें",
    "निर्देश दोहराएं",
    "इन जगहों को चुनें",
    "जगह चुनें",
    "अपने विकल्प की संख्या बोलें।",
    "यह प्रोफ़ाइल चुनें",
    "नेविगेशन शुरू करें",
    "मेरा स्थान",
    "दिशा-निर्देश",
  ],
  "fr-FR": [
    "D’où partez-vous ? Dites un lieu ou ma position.",
    "Où voulez-vous aller ?",
    "Décrivez votre condition et les chemins que vous pouvez ou ne pouvez pas emprunter.",
    "Écoute en cours. Faites une pause pour terminer.",
    "Traitement de la voix…",
    "Écouter",
    "Terminer",
    "Annuler",
    "Réessayer",
    "Utiliser la voix",
    "Dicter le profil",
    "Répéter la direction",
    "Utiliser ces lieux",
    "Choisissez un lieu",
    "Dites le numéro de votre choix.",
    "Utiliser ce profil",
    "Démarrer la navigation",
    "Ma position",
    "Itinéraire",
  ],
  "zh-CN": [
    "您从哪里出发？请说地点名称或我的位置。",
    "您想去哪里？",
    "请描述您的身体状况，以及可以或不可以通行的道路。",
    "正在聆听。说完后请停顿。",
    "正在识别语音…",
    "开始说话",
    "说完了",
    "取消",
    "重试",
    "使用语音",
    "口述个人资料",
    "重复导航指示",
    "使用这些地点",
    "选择地点",
    "请说出选项的数字。",
    "使用此资料",
    "开始导航",
    "我的位置",
    "路线指引",
  ],
  "ar-SA": [
    "من أين ستبدأ؟ قل اسم مكان أو موقعي.",
    "إلى أين تريد الذهاب؟",
    "صف حالتك والمسارات التي تستطيع أو لا تستطيع استخدامها.",
    "أستمع الآن. توقف قليلاً عند الانتهاء.",
    "جارٍ معالجة الصوت…",
    "ابدأ التحدث",
    "انتهيت",
    "إلغاء",
    "حاول مجدداً",
    "استخدام الصوت",
    "إملاء الملف الشخصي",
    "تكرار الاتجاه",
    "استخدام هذه الأماكن",
    "اختر مكاناً",
    "قل رقم اختيارك.",
    "استخدام هذا الملف",
    "بدء الملاحة",
    "موقعي",
    "الاتجاهات",
  ],
};
const keys = [
  "start",
  "end",
  "profile",
  "listening",
  "processing",
  "listen",
  "finish",
  "cancel",
  "retry",
  "voice",
  "dictate",
  "repeat",
  "confirm",
  "choose",
  "chooseNumber",
  "useProfile",
  "navigate",
  "myLocation",
  "directions",
];
export function words(language) {
  return Object.fromEntries(keys.map((key, i) => [key, (packs[language] || packs["en-US"])[i]]));
}
export function isMyLocation(text) {
  return /my location|current location|mi ubicaci[oó]n|ma position|mon emplacement|मेरा स्थान|मेरी लोकेशन|我的位置|当前位置|موقعي|الموقع الحالي/i.test(
    text,
  );
}
export function choiceNumber(text) {
  const v = text
    .toLowerCase()
    .replace(/[.،。]/g, "")
    .replace(/^(number|número|numéro)\s+/, "")
    .trim();
  const groups = [
    ["1", "one", "first", "uno", "un", "une", "एक", "पहला", "一", "واحد", "الأول"],
    ["2", "two", "second", "dos", "deux", "दो", "दूसरा", "二", "اثنان", "الثاني"],
    ["3", "three", "third", "tres", "trois", "तीन", "तीसरा", "三", "ثلاثة", "الثالث"],
  ];
  return groups.findIndex((g) => g.includes(v));
}
export function localizedDirection(text, language) {
  text = String(text || "").replaceAll("_", " ");
  const lang = (language || "en-US").split("-")[0];
  if (lang === "en") return text;
  const phrases = {
    es: [
      "Has llegado",
      "Gira a la izquierda",
      "Gira a la derecha",
      "Gira ligeramente a la izquierda",
      "Gira ligeramente a la derecha",
      "Continúa recto",
      " en ",
      " pies",
      " hacia ",
    ],
    hi: [
      "आप पहुँच गए हैं",
      "बाएँ मुड़ें",
      "दाएँ मुड़ें",
      "थोड़ा बाएँ मुड़ें",
      "थोड़ा दाएँ मुड़ें",
      "सीधे चलते रहें",
      " दूरी: ",
      " फीट",
      " की ओर ",
    ],
    fr: [
      "Vous êtes arrivé",
      "Tournez à gauche",
      "Tournez à droite",
      "Tournez légèrement à gauche",
      "Tournez légèrement à droite",
      "Continuez tout droit",
      " dans ",
      " pieds",
      " vers ",
    ],
    zh: [
      "您已到达",
      "左转",
      "右转",
      "稍向左转",
      "稍向右转",
      "继续直行",
      "，距离",
      "英尺",
      "，前往",
    ],
    ar: [
      "لقد وصلت",
      "انعطف يساراً",
      "انعطف يميناً",
      "انعطف قليلاً يساراً",
      "انعطف قليلاً يميناً",
      "تابع مباشرة",
      " بعد ",
      " قدم",
      " نحو ",
    ],
  };
  const p = phrases[lang];
  if (!p) return text;
  const metric = text.match(/^Continue straight for (\d+) meters, then (.+)$/i);
  if (metric) {
    const lead = {
      es: "Continúa recto",
      hi: "सीधे चलते रहें",
      fr: "Continuez tout droit",
      zh: "继续直行",
      ar: "تابع مباشرة",
    };
    const units = {
      es: " metros, luego ",
      hi: " मीटर, फिर ",
      fr: " mètres, puis ",
      zh: "米，然后",
      ar: " متر، ثم ",
    };
    return lead[lang] + " " + metric[1] + units[lang] + localizedDirection(metric[2], language);
  }
  const metricOnly = text.match(/^Continue straight for (\d+) meters$/i);
  if (metricOnly) {
    const translated = {
      es: `Continúa recto ${metricOnly[1]} metros`,
      hi: `सीधे ${metricOnly[1]} मीटर चलें`,
      fr: `Continuez tout droit sur ${metricOnly[1]} mètres`,
      zh: `继续直行${metricOnly[1]}米`,
      ar: `تابع مباشرة لمسافة ${metricOnly[1]} متر`,
    };
    return translated[lang];
  }
  const pattern =
    /^(You have arrived|Turn left|Turn right|Slight left|Slight right|Bear left|Bear right|Sharp left|Sharp right|Continue straight|Continue)(?: (onto|on) (.*?))?(?: in (\d+) feet)?$/i;
  const m = text.match(pattern);
  if (!m) return text; // Never invent a translated maneuver.
  const index = {
    "you have arrived": 0,
    "turn left": 1,
    "turn right": 2,
    "slight left": 3,
    "slight right": 4,
    "bear left": 3,
    "bear right": 4,
    "sharp left": 9,
    "sharp right": 10,
    "continue straight": 5,
    continue: 5,
  }[m[1].toLowerCase()];
  const sharp = {
    es: ["Gira bruscamente a la izquierda", "Gira bruscamente a la derecha"],
    hi: ["तेज बाएँ मुड़ें", "तेज दाएँ मुड़ें"],
    fr: ["Tournez fortement à gauche", "Tournez fortement à droite"],
    zh: ["向左急转", "向右急转"],
    ar: ["انعطف بحدة يساراً", "انعطف بحدة يميناً"],
  };
  return (
    (index >= 9 ? sharp[lang][index - 9] : p[index]) +
    (m[3] ? p[8] + m[3] : "") +
    (m[4] ? p[6] + m[4] + p[7] : "")
  );
}

// Templates use known types only: report IDs and free-form descriptions never enter speech.
const HAZARD_TYPE_ORDER = [
  "stairs",
  "steep_slope",
  "rough_surface",
  "construction",
  "narrow_path",
  "no_curb_cut",
  "heavy_door",
  "broken_elevator",
  "other",
];
const HAZARD_LABELS = {
  en: [
    "Stairs",
    "Steep slope",
    "Rough surface",
    "Construction",
    "Narrow path",
    "Missing curb cut",
    "Heavy door",
    "Elevator outage",
    "Path issue",
  ],
  es: [
    "Escaleras",
    "Pendiente pronunciada",
    "Superficie irregular",
    "Obras",
    "Camino estrecho",
    "Falta de rampa",
    "Puerta pesada",
    "Ascensor averiado",
    "Problema en el camino",
  ],
  hi: [
    "सीढ़ियाँ",
    "खड़ी ढलान",
    "खुरदरी सतह",
    "निर्माण कार्य",
    "संकरी राह",
    "फुटपाथ रैंप नहीं है",
    "भारी दरवाज़ा",
    "लिफ्ट खराब है",
    "रास्ते में समस्या",
  ],
  fr: [
    "Escaliers",
    "Forte pente",
    "Surface irrégulière",
    "Travaux",
    "Chemin étroit",
    "Bateau de trottoir manquant",
    "Porte lourde",
    "Ascenseur en panne",
    "Problème sur le chemin",
  ],
  zh: [
    "台阶",
    "陡坡",
    "不平路面",
    "施工",
    "狭窄道路",
    "缺少缘石坡道",
    "沉重的门",
    "电梯故障",
    "道路问题",
  ],
  ar: [
    "درج",
    "منحدر شديد",
    "سطح غير مستو",
    "أعمال بناء",
    "مسار ضيق",
    "منحدر رصيف مفقود",
    "باب ثقيل",
    "مصعد معطل",
    "مشكلة في المسار",
  ],
};

export function localizedHazard(warning, language) {
  if (!warning) return "";
  const lang = (language || "en-US").split("-")[0];
  const types = HAZARD_TYPE_ORDER;
  const labels = HAZARD_LABELS;
  const n = Math.max(0, types.indexOf(warning.report.hazard_type)),
    label = (labels[lang] || labels.en)[types.includes(warning.report.hazard_type) ? n : 8],
    m = warning.threshold;
  const templates = {
    en: [`${label} ahead in ${m} meters.`, " Your route goes around it."],
    es: [`${label} a ${m} metros.`, " Tu ruta lo evita."],
    hi: [`${m} मीटर आगे ${label}।`, " आपका रास्ता इससे बचकर जाता है।"],
    fr: [`${label} dans ${m} mètres.`, " Votre itinéraire le contourne."],
    zh: [`前方${m}米有${label}。`, "您的路线会绕开此处。"],
    ar: [`${label} بعد ${m} متر.`, " مسارك يتجنب هذا العائق."],
  };
  const parts = templates[lang] || templates.en;
  return parts[0] + (warning.avoided ? parts[1] : "");
}

// --- Directions built from step data (non-English languages) ---------------------------
//
// The backend sends each step's English "instruction" plus the same information as data
// (maneuver, strength, side, street, hazard_type, ahead_m). For languages other than
// English the sentence is built from that data, so street names sit where each language
// puts them and no English wording leaks through. English keeps using the instruction.

const DIRECTION_PACKS = {
  es: {
    turns: {
      bear_left: "gira ligeramente a la izquierda",
      bear_right: "gira ligeramente a la derecha",
      turn_left: "gira a la izquierda",
      turn_right: "gira a la derecha",
      sharp_left: "gira bruscamente a la izquierda",
      sharp_right: "gira bruscamente a la derecha",
    },
    onto: (turn, street) => `${turn} hacia ${street}`,
    straight: "continúa recto",
    continueOn: (street) => `continúa por ${street}`,
    arrived: "has llegado",
    hazard: (label, m) => `${label} a unos ${m} metros`,
    ahead: (m) => `continúa recto ${m} metros`,
    aheadThen: (m, next) => `continúa recto ${m} metros, luego ${next}`,
  },
  hi: {
    turns: {
      bear_left: "थोड़ा बाएँ मुड़ें",
      bear_right: "थोड़ा दाएँ मुड़ें",
      turn_left: "बाएँ मुड़ें",
      turn_right: "दाएँ मुड़ें",
      sharp_left: "तेज बाएँ मुड़ें",
      sharp_right: "तेज दाएँ मुड़ें",
    },
    onto: (turn, street) => `${street} की ओर ${turn}`,
    straight: "सीधे चलते रहें",
    continueOn: (street) => `${street} पर चलते रहें`,
    arrived: "आप पहुँच गए हैं",
    hazard: (label, m) => `लगभग ${m} मीटर आगे ${label}`,
    ahead: (m) => `सीधे ${m} मीटर चलें`,
    aheadThen: (m, next) => `सीधे ${m} मीटर चलें, फिर ${next}`,
  },
  fr: {
    turns: {
      bear_left: "tournez légèrement à gauche",
      bear_right: "tournez légèrement à droite",
      turn_left: "tournez à gauche",
      turn_right: "tournez à droite",
      sharp_left: "tournez fortement à gauche",
      sharp_right: "tournez fortement à droite",
    },
    onto: (turn, street) => `${turn} sur ${street}`,
    straight: "continuez tout droit",
    continueOn: (street) => `continuez sur ${street}`,
    arrived: "vous êtes arrivé",
    hazard: (label, m) => `${label} dans environ ${m} mètres`,
    ahead: (m) => `continuez tout droit sur ${m} mètres`,
    aheadThen: (m, next) => `continuez tout droit sur ${m} mètres, puis ${next}`,
  },
  zh: {
    turns: {
      bear_left: "稍向左转",
      bear_right: "稍向右转",
      turn_left: "左转",
      turn_right: "右转",
      sharp_left: "向左急转",
      sharp_right: "向右急转",
    },
    onto: (turn, street) => `${turn}进入${street}`,
    straight: "继续直行",
    continueOn: (street) => `沿${street}继续前行`,
    arrived: "您已到达",
    hazard: (label, m) => `前方约${m}米有${label}`,
    ahead: (m) => `继续直行${m}米`,
    aheadThen: (m, next) => `继续直行${m}米，然后${next}`,
  },
  ar: {
    turns: {
      bear_left: "انعطف قليلاً يساراً",
      bear_right: "انعطف قليلاً يميناً",
      turn_left: "انعطف يساراً",
      turn_right: "انعطف يميناً",
      sharp_left: "انعطف بحدة يساراً",
      sharp_right: "انعطف بحدة يميناً",
    },
    onto: (turn, street) => `${turn} إلى ${street}`,
    straight: "تابع مباشرة",
    continueOn: (street) => `تابع على ${street}`,
    arrived: "لقد وصلت",
    hazard: (label, m) => `${label} بعد حوالي ${m} متر`,
    ahead: (m) => `تابع مباشرة لمسافة ${m} متر`,
    aheadThen: (m, next) => `تابع مباشرة لمسافة ${m} متر، ثم ${next}`,
  },
};

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// One step as a phrase, or null when the step has no usable data (older backend).
function stepPhrase(step, pack, lang) {
  switch (step?.maneuver) {
    case "turn": {
      const turn = pack.turns[`${step.strength}_${step.side}`];
      if (!turn) return null;
      return step.street ? pack.onto(turn, step.street) : turn;
    }
    case "continue":
      return step.street ? pack.continueOn(step.street) : pack.straight;
    case "arrive":
      return pack.arrived;
    case "hazard": {
      const index = HAZARD_TYPE_ORDER.indexOf(step.hazard_type);
      const label = HAZARD_LABELS[lang][index >= 0 ? index : HAZARD_TYPE_ORDER.length - 1];
      return Number.isFinite(step.ahead_m) ? pack.hazard(label, step.ahead_m) : null;
    }
    default:
      return null;
  }
}

// Build a guidance sentence from a direction (see lib/guidance.js) in a non-English
// language. Returns null for English or when the data is missing, so callers fall back
// to the existing English text handling.
//   { kind: "arrived" }
//   { kind: "step", step }                   the instruction itself, given at the step
//   { kind: "ahead", meters, then }          "continue straight N m[, then <then step>]"
export function directionSentence(direction, language) {
  const lang = (language || "en-US").split("-")[0];
  const pack = DIRECTION_PACKS[lang];
  if (!pack || !direction) return null;
  let sentence;
  if (direction.kind === "arrived") {
    sentence = pack.arrived;
  } else if (direction.kind === "step") {
    sentence = stepPhrase(direction.step, pack, lang);
  } else if (direction.kind === "ahead") {
    if (direction.then) {
      const next = stepPhrase(direction.then, pack, lang);
      sentence = next == null ? null : pack.aheadThen(direction.meters, next);
    } else {
      sentence = pack.ahead(direction.meters);
    }
  }
  return sentence == null ? null : capitalize(sentence);
}

// One step of the directions list. English shows the backend's instruction unchanged;
// other languages build the sentence from the step data, falling back to the older
// phrase translation when the step has no data.
export function stepText(step, language) {
  const lang = (language || "en-US").split("-")[0];
  if (lang === "en") return step.instruction;
  return (
    directionSentence({ kind: "step", step }, language) ??
    localizedDirection(step.instruction, language)
  );
}
