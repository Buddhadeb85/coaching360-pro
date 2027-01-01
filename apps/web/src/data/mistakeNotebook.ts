export interface MistakeItem {
  id: string;
  topicId: string;
  subject: string;
  chapter: string;
  tag: "CBSE/ICSE" | "OLYMPIAD" | "JEE_FOUNDATION" | "NEET_FOUNDATION";
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  mistakePattern: string;
}

export const MISTAKE_NOTEBOOK_SEED: MistakeItem[] = [
  {
    id: "err-trig-1",
    topicId: "s10-m-trig",
    subject: "Mathematics",
    chapter: "Trigonometry",
    tag: "OLYMPIAD",
    question: "If sin(theta) + cos(theta) = sqrt(2) * cos(theta), what is tan(theta)?",
    options: ["sqrt(2) - 1", "sqrt(2) + 1", "1", "1 / sqrt(2)"],
    correctIndex: 0,
    explanation: "Divide both sides by cos(theta): tan(theta) + 1 = sqrt(2), so tan(theta) = sqrt(2) - 1.",
    mistakePattern: "Sign / algebraic rearrangement slip",
  },
  {
    id: "err-trig-2",
    topicId: "s10-m-trig",
    subject: "Mathematics",
    chapter: "Trigonometry",
    tag: "CBSE/ICSE",
    question: "Which identity is always valid for all acute angles theta?",
    options: ["sec^2(theta) - tan^2(theta) = 1", "tan^2(theta) - sec^2(theta) = 1", "sin^2(theta) - cos^2(theta) = 1", "cot^2(theta) - csc^2(theta) = 1"],
    correctIndex: 0,
    explanation: "Pythagorean identity: 1 + tan^2(theta) = sec^2(theta), so sec^2(theta) - tan^2(theta) = 1.",
    mistakePattern: "Identity sign confusion",
  },
  {
    id: "err-light-1",
    topicId: "s10-p-light",
    subject: "Physics",
    chapter: "Light",
    tag: "NEET_FOUNDATION",
    question: "Under New Cartesian sign convention, object distance u for a real object in front of a lens is:",
    options: ["Always negative", "Always positive", "Positive for convex lens only", "Zero at optical centre"],
    correctIndex: 0,
    explanation: "Incident light travels from left to right; distances measured opposite to incident light are negative.",
    mistakePattern: "Sign convention inversion",
  },
  {
    id: "err-light-2",
    topicId: "s10-p-light",
    subject: "Physics",
    chapter: "Light",
    tag: "JEE_FOUNDATION",
    question: "If refractive index of glass relative to air is 1.5, speed of light in glass is closest to:",
    options: ["2.0 x 10^8 m/s", "3.0 x 10^8 m/s", "4.5 x 10^8 m/s", "1.5 x 10^8 m/s"],
    correctIndex: 0,
    explanation: "v = c / n = (3.0 x 10^8) / 1.5 = 2.0 x 10^8 m/s.",
    mistakePattern: "Multiplying instead of dividing by n",
  },
  {
    id: "err-quad-1",
    topicId: "s10-m-quad",
    subject: "Mathematics",
    chapter: "Quadratic Equations",
    tag: "CBSE/ICSE",
    question: "For ax^2 + bx + c = 0 (a != 0), equal real roots occur when discriminant D equals:",
    options: ["0", "b^2 + 4ac", "Greater than 0 only", "Less than 0"],
    correctIndex: 0,
    explanation: "D = b^2 - 4ac = 0 yields two equal real roots, both equal to -b / (2a).",
    mistakePattern: "Confusing D = 0 with D > 0",
  },
  {
    id: "err-chem-1",
    topicId: "s10-c-acids",
    subject: "Chemistry",
    chapter: "Acids, Bases & Salts",
    tag: "NEET_FOUNDATION",
    question: "Diluting a strong acid solution from pH 2 to pH 3 changes [H+] concentration by:",
    options: ["1/10th (10x decrease)", "10x increase", "1/2nd", "No change"],
    correctIndex: 0,
    explanation: "pH is -log10[H+]. Increasing pH by 1 decreases [H+] by a factor of 10.",
    mistakePattern: "Logarithmic scale direction error",
  },
];
