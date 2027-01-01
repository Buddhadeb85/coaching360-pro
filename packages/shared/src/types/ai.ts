export type SupportedLanguage = 'English' | 'Bengali' | 'Hindi';
export type ExplainStyle =
  | 'Simple (Story/Analogy)'
  | 'Step-by-Step Guide'
  | 'Exam Revision Summary';

export interface QuizQuestion {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}