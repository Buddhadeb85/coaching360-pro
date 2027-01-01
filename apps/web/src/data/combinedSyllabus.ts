export type BoardCode = "CBSE" | "ICSE" | "STATE";
export type ExamTag = "OLYMPIAD" | "JEE_FOUNDATION" | "NEET_FOUNDATION" | "CUET_BASE";
export type MasteryStatus = "NOT_STARTED" | "IN_PROGRESS" | "BOARD_READY" | "COMPETITIVE_READY";

export interface SyllabusTopic {
  id: string;
  standard: 8 | 10 | 12;
  subject: string;
  chapter: string;
  topic: string;
  boards: BoardCode[];
  boardWeightage: number; // 1..5
  examWeightage: number;  // 1..5
  examTags: ExamTag[];
  bloomTarget: "Concept" | "Application" | "Synthesis";
  status: MasteryStatus;
  conceptScore: number; // 0..100
  openMistakes: number;
}

export const COMBINED_SYLLABUS_SEED: SyllabusTopic[] = [
  {
    id: "s10-m-quad",
    standard: 10,
    subject: "Mathematics",
    chapter: "Quadratic Equations",
    topic: "Discriminant, Nature of Roots & Word Modelling",
    boards: ["CBSE", "ICSE", "STATE"],
    boardWeightage: 4,
    examWeightage: 5,
    examTags: ["OLYMPIAD", "JEE_FOUNDATION"],
    bloomTarget: "Application",
    status: "BOARD_READY",
    conceptScore: 82,
    openMistakes: 2,
  },
  {
    id: "s10-m-trig",
    standard: 10,
    subject: "Mathematics",
    chapter: "Trigonometry",
    topic: "Identities, Heights & Distances Proofs",
    boards: ["CBSE", "ICSE", "STATE"],
    boardWeightage: 5,
    examWeightage: 4,
    examTags: ["OLYMPIAD", "JEE_FOUNDATION"],
    bloomTarget: "Synthesis",
    status: "IN_PROGRESS",
    conceptScore: 64,
    openMistakes: 4,
  },
  {
    id: "s10-p-light",
    standard: 10,
    subject: "Physics",
    chapter: "Light",
    topic: "Refraction, Lens Formula & Sign Conventions",
    boards: ["CBSE", "ICSE", "STATE"],
    boardWeightage: 5,
    examWeightage: 5,
    examTags: ["OLYMPIAD", "NEET_FOUNDATION", "JEE_FOUNDATION"],
    bloomTarget: "Application",
    status: "IN_PROGRESS",
    conceptScore: 71,
    openMistakes: 3,
  },
  {
    id: "s10-c-acids",
    standard: 10,
    subject: "Chemistry",
    chapter: "Acids, Bases & Salts",
    topic: "pH Equilibria, Stoichiometry & Titration Logic",
    boards: ["CBSE", "ICSE"],
    boardWeightage: 4,
    examWeightage: 4,
    examTags: ["NEET_FOUNDATION", "JEE_FOUNDATION"],
    bloomTarget: "Concept",
    status: "COMPETITIVE_READY",
    conceptScore: 90,
    openMistakes: 0,
  },
  {
    id: "s12-m-calc",
    standard: 12,
    subject: "Mathematics",
    chapter: "Definite Integrals",
    topic: "Properties, Symmetry & Area Under Curves",
    boards: ["CBSE", "ICSE", "STATE"],
    boardWeightage: 5,
    examWeightage: 5,
    examTags: ["JEE_FOUNDATION", "CUET_BASE"],
    bloomTarget: "Synthesis",
    status: "NOT_STARTED",
    conceptScore: 40,
    openMistakes: 5,
  },
  {
    id: "s8-s-force",
    standard: 8,
    subject: "Science",
    chapter: "Force & Pressure",
    topic: "Free-Body Intuition, Buoyancy & Fluid Reasoning",
    boards: ["CBSE", "ICSE", "STATE"],
    boardWeightage: 4,
    examWeightage: 5,
    examTags: ["OLYMPIAD"],
    bloomTarget: "Concept",
    status: "BOARD_READY",
    conceptScore: 85,
    openMistakes: 1,
  },
];

export interface ReadinessMetrics {
  boardReadiness: number;
  competitiveReadiness: number;
  combinedReadiness: number;
  priorityTopic: SyllabusTopic | null;
}

const STATUS_FACTOR: Record<MasteryStatus, number> = {
  NOT_STARTED: 0,
  IN_PROGRESS: 0.45,
  BOARD_READY: 0.85,
  COMPETITIVE_READY: 1,
};

export function computeReadiness(topics: SyllabusTopic[]): ReadinessMetrics {
  if (topics.length === 0) {
    return { boardReadiness: 0, competitiveReadiness: 0, combinedReadiness: 0, priorityTopic: null };
  }

  let boardWeightedSum = 0;
  let boardWeightTotal = 0;
  let compWeightedSum = 0;
  let compWeightTotal = 0;

  for (const t of topics) {
    const bw = Math.max(1, t.boardWeightage);
    boardWeightedSum += bw * STATUS_FACTOR[t.status];
    boardWeightTotal += bw;

    const cw = Math.max(1, t.examWeightage);
    const mistakePenalty = Math.min(0.25, t.openMistakes * 0.05);
    const topicComp = Math.max(0, (t.conceptScore / 100) * 0.65 + STATUS_FACTOR[t.status] * 0.35 - mistakePenalty);
    compWeightedSum += cw * topicComp;
    compWeightTotal += cw;
  }

  const boardReadiness = Math.round((boardWeightedSum / boardWeightTotal) * 100);
  const competitiveReadiness = Math.round((compWeightedSum / compWeightTotal) * 100);
  const combinedReadiness = Math.round(boardReadiness * 0.55 + competitiveReadiness * 0.45);

  const priorityTopic = [...topics].sort((a, b) => {
    const scoreA = a.conceptScore - a.openMistakes * 12 - a.examWeightage * 4;
    const scoreB = b.conceptScore - b.openMistakes * 12 - b.examWeightage * 4;
    return scoreA - scoreB;
  })[0];

  return { boardReadiness, competitiveReadiness, combinedReadiness, priorityTopic };
}
