export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBSbSe2GmZSczGHEEJgcLxZh2IAdl4oTjQ",
  authDomain: "hkdse-revision-studio.firebaseapp.com",
  projectId: "hkdse-revision-studio",
  storageBucket: "hkdse-revision-studio.firebasestorage.app",
  messagingSenderId: "71846373200",
  appId: "1:71846373200:web:171576f582a36742ba2e55",
  measurementId: "G-G0RS2PVQCR"
};

export const APP_ID = "hkdse-revision-studio";
export const OWNER_UID = "QJEF4LqoyVU514p256mgZQ9MUFG3";

export const REPORT_FORM_BASE_URL =
  "https://docs.google.com/forms/d/e/1FAIpQLSdzEZk2TlFXox8kh7YmjeyDArhIVMjz51nA8XzCrClRKQW55Q/viewform?usp=header";

export const STORAGE_KEYS = {
  state: "hkdse_revision_studio_state_v1",
  darkMode: "hkdse_revision_dark_mode",
  lang: "hkdse_revision_lang",
  bankTabSeen: "hkdse_bank_tab_seen_v1",
  calcPinned: "hkdse_calc_pinned_v1"
};

export const SRS_INTERVALS_DAYS = [0, 1, 3, 7, 14, 30];

export const MISTAKE_TAGS = ["careless", "concept", "formula", "time"];

export const DEFAULT_STATE = {
  activeSubjectId: "physics",
  subjects: [
    {
      id: "physics",
      name: "Physics",
      topics: [
        "Heat & Gases",
        "Force & Motion",
        "Wave Motion",
        "Electricity & Magnetism",
        "Radioactivity & Nuclear Energy",
        "Optics (Ch. 15)"
      ]
    }
  ],
  questions: [
    {
      id: "phy_1",
      subjectId: "physics",
      topic: "Heat & Gases",
      paper: "HKDSE Physics Sample",
      question: "Which statement about the internal energy of an ideal gas is correct?",
      options: [
        "It depends on both the temperature and pressure of the gas.",
        "It depends only on the absolute temperature and the number of molecules.",
        "It increases when the gas expands isothermally.",
        "It is equal to the total potential energy of the gas molecules."
      ],
      answer: 1,
      explanation: "For an ideal gas, intermolecular potential energy is negligible, so internal energy is purely total random kinetic energy, which depends only on N and absolute temperature T.",
      framework: "1. Recall U = (3/2) N k T for a monatomic ideal gas.\n2. Ideal gas ⇒ zero intermolecular PE.\n3. Trap: Isothermal expansion keeps T constant, so ΔU = 0."
    },
    {
      id: "phy_2",
      subjectId: "physics",
      topic: "Force & Motion",
      paper: "HKDSE Physics Sample",
      question: "A block of mass 2 kg moves on a smooth horizontal table. A net force of 6 N acts on it for 4 s from rest. What is its final momentum?",
      options: ["6 N s", "12 N s", "24 N s", "48 N s"],
      answer: 2,
      explanation: "By impulse-momentum theorem, change in momentum Δp = F t = 6 × 4 = 24 N s. Since it starts from rest, final momentum is 24 N s.",
      framework: "1. List knowns: m = 2 kg, F = 6 N, t = 4 s, u = 0.\n2. Use Impulse = Δp = F t directly (no need to find a or v).\n3. Check units: N s = kg m s⁻¹."
    },
    {
      id: "phy_3",
      subjectId: "physics",
      topic: "Wave Motion",
      paper: "HKDSE Physics Sample",
      question: "When a water wave travels from a deep region to a shallow region, which quantity remains unchanged?",
      options: ["Wave speed", "Wavelength", "Frequency", "Direction of travel (for oblique incidence)"],
      answer: 2,
      explanation: "Frequency is determined solely by the wave source and does not change during refraction.",
      framework: "1. Source controls frequency f (always constant).\n2. Shallow water ⇒ speed v decreases.\n3. From v = f λ, wavelength λ decreases proportionally."
    },
    {
      id: "phy_4",
      subjectId: "physics",
      topic: "Electricity & Magnetism",
      paper: "HKDSE Physics Sample",
      question: "Two identical resistors of resistance R are connected in parallel across a cell of negligible internal resistance. Compared with a single resistor, the total power dissipated is:",
      options: ["halved", "the same", "doubled", "quadrupled"],
      answer: 2,
      explanation: "Equivalent resistance becomes R/2. With constant voltage V, P = V² / R_eq doubles.",
      framework: "1. Identify what is constant (V across the parallel network).\n2. Choose P = V² / R.\n3. R_eq = R/2 ⇒ P_new = 2 × (V²/R)."
    },
    {
      id: "phy_5",
      subjectId: "physics",
      topic: "Radioactivity & Nuclear Energy",
      paper: "HKDSE Physics Sample",
      question: "A radioactive source has a half-life of 6 hours. What fraction of the original undecayed nuclei remains after 18 hours?",
      options: ["1/3", "1/6", "1/8", "1/9"],
      answer: 2,
      explanation: "18 hours is 18 / 6 = 3 half-lives. The remaining fraction is (1/2)³ = 1/8.",
      framework: "1. Count number of half-lives: n = t / t½ = 18 / 6 = 3.\n2. Apply N / N₀ = (1/2)ⁿ = (1/2)³ = 1/8."
    },
    {
      id: "opt_15_1",
      subjectId: "physics",
      topic: "Optics (Ch. 15)",
      paper: "Ch. 15 Notes & MC",
      question: "Which of the following statements concerning real images is/are correct?\n\n(1) Real images are always diminished.\n(2) Real images can be photographed with a camera.\n(3) Without a screen, real images cannot be seen by the eye.",
      options: ["(1) only", "(2) only", "(1) and (3) only", "(2) and (3) only"],
      answer: 1,
      explanation: "Real images can be magnified, same-size, or diminished depending on object distance, and they can be viewed directly by the eye when rays enter it—so only (2) is correct.",
      framework: "1. Check magnification: real images can be <, =, or > object (reject 1).\n2. Real rays converge ⇒ can be captured on film/sensor (accept 2).\n3. Eye sees diverging rays from the image even without a screen (reject 3)."
    },
    {
      id: "calc_em_test_1",
      subjectId: "physics",
      topic: "Wave Motion",
      paper: "Ch. 17 • Calc Test",
      type: "numeric",
      question: "A radio station broadcasts at a frequency of 94 MHz. Calculate the wavelength of the radio waves in metres (give your answer to 3 significant figures).",
      answerValue: 3.19,
      tolerance: 0.05,
      unit: "m",
      explanation: "Using $c = f\\lambda$, $\\lambda = \\frac{3.0 \\times 10^8}{94 \\times 10^6} \\approx 3.19\\text{ m}$.",
      framework: "1. Convert 94 MHz = 94 × 10⁶ Hz.\n2. Apply λ = c / f = 3.0×10⁸ / 94×10⁶ = 3.19 m."
    }
  ],
  mastery: {},
  stats: { attempts: 0, correct: 0, streak: 0, bestStreak: 0 },
  subjectStats: {},
  history: []
};
