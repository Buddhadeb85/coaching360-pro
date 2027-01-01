export interface SubjectPerformance {
  subject: string;
  attempts: number;
  avgPercentage: number;
  bestPercentage: number;
  lowestPercentage: number;
  status: 'WEAK' | 'NEEDS_PRACTICE' | 'STRONG';
}

export interface WeakTopicItem {
  subject: string;
  topic: string;
  standard: string;
  attempts: number;
  avgPercentage: number;
  status: 'WEAK' | 'NEEDS_PRACTICE' | 'STRONG';
}