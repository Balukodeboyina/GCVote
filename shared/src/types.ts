/**
 * PulseVote Shared Domain Models and Enums
 */

export type Role = 'PRESENTER' | 'PARTICIPANT' | 'ADMIN';

export type QuestionType =
  | 'MULTIPLE_CHOICE'
  | 'POLL'
  | 'TRUE_FALSE'
  | 'RATING'
  | 'OPEN_TEXT'
  | 'WORD_CLOUD'
  | 'Q_AND_A'
  | 'CONTENT_SLIDE'
  | 'RANKING'
  | 'GRID_2X2'
  | 'POINTS_100';

export type SessionStatus = 'WAITING' | 'ACTIVE' | 'PAUSED' | 'ENDED';

export interface UserSummary {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface QuestionOption {
  id: string;
  questionId: string;
  text: string;
  isCorrect?: boolean;
  orderIndex: number;
}

export type QuizScoringRule = 'SPEED_BONUS' | 'FIXED';

export interface QuestionSettings {
  allowMultiple?: boolean;
  allowMultipleSubmissions?: boolean;
  maxResponsesPerParticipant?: number;
  hasCorrectAnswer?: boolean;
  isQuiz?: boolean;
  timeLimitSeconds?: number;
  points?: number;
  scoringRule?: QuizScoringRule;
  correctOptionId?: string;
  scaleMax?: 5 | 10;
  minValue?: number;
  maxValue?: number;
  lowLabel?: string;
  highLabel?: string;
  maxChars?: number;
  placeholder?: string;
  maxWordsPerParticipant?: number;
  allowAnonymous?: boolean;
  maxQuestionsPerParticipant?: number;
  bodyText?: string;
  imageUrl?: string;
  layout?: 'CENTERED' | 'IMAGE_TOP' | 'SPLIT';
  xAxisLabel?: string;
  yAxisLabel?: string;
  xLowLabel?: string;
  xHighLabel?: string;
  yLowLabel?: string;
  yHighLabel?: string;
}

export interface QuestionDetail {
  id: string;
  presentationId: string;
  type: QuestionType;
  questionText: string;
  position: number;
  settings: string;
  options: QuestionOption[];
  createdAt: string;
  updatedAt: string;
}

export interface QuestionSummary {
  id: string;
  slideId: string;
  type: QuestionType;
  title: string;
  description?: string;
  options: QuestionOption[];
  timeLimitSeconds?: number;
  points?: number;
}

export interface SlideSummary {
  id: string;
  presentationId: string;
  orderIndex: number;
  title: string;
  question?: QuestionSummary;
}

export interface PresentationSummary {
  id: string;
  title: string;
  description?: string;
  ownerId: string;
  slidesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SessionState {
  id: string;
  presentationId: string;
  code: string; // 6-digit session join code
  status: SessionStatus;
  currentSlideIndex: number;
  activeQuestionId?: string;
  participantCount: number;
  acceptingResponses: boolean;
  createdAt: string;
}

export interface SessionParticipantSummary {
  id: string;
  sessionId: string;
  displayName: string;
  joinedAt: string;
  lastSeenAt: string;
}

export interface LiveSessionSummary {
  id: string;
  presentationId: string;
  presentationTitle?: string;
  presenterId: string;
  sessionCode: string;
  status: SessionStatus;
  currentQuestionIndex: number;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  updatedAt: string;
  participantCount: number;
  resultsVisible?: boolean;
  revealAfterVote?: boolean;
  leaderboardVisible?: boolean;
  joinUrl?: string;
  qrCodeDataUrl?: string;
}

export interface VoteSubmission {
  sessionId: string;
  questionId: string;
  participantId: string;
  optionIds?: string[];
  textResponse?: string;
  ratingValue?: number;
}

export interface AggregateResultItem {
  optionId: string;
  text: string;
  count: number;
  percentage: number;
}

export interface AggregateResults {
  questionId: string;
  totalVotes: number;
  items: AggregateResultItem[];
}

export type ChartType = 'horizontal_bar' | 'vertical_bar' | 'pie' | 'donut';

export interface OptionVoteSummary {
  optionId: string;
  text: string;
  orderIndex: number;
  count: number;
  percentage: number;
}

export interface RatingDistributionItem {
  value: number;
  count: number;
  percentage?: number;
}

export interface TextResponseItem {
  id: string;
  text: string;
  createdAt: string;
}

export interface WordCloudTermSummary {
  word: string;
  count: number;
}

export interface QnAItemSummary {
  id: string;
  questionText: string;
  authorName: string;
  upvotesCount: number;
  isAnswered: boolean;
  isHidden: boolean;
  hasUpvoted?: boolean;
  createdAt: string;
}

export interface RankingResultItem {
  optionId: string;
  text: string;
  averageRank: number;
  score: number;
  firstPlaceCount: number;
  totalVotes: number;
}

export type GridQuadrant = 'TOP_LEFT' | 'TOP_RIGHT' | 'BOTTOM_LEFT' | 'BOTTOM_RIGHT';

export interface Grid2x2Point {
  x: number;
  y: number;
  quadrant: GridQuadrant;
}

export interface Grid2x2Summary {
  xAxisLabel: string;
  yAxisLabel: string;
  xLowLabel: string;
  xHighLabel: string;
  yLowLabel: string;
  yHighLabel: string;
  avgX: number;
  avgY: number;
  quadrants: {
    topLeft: number;
    topRight: number;
    bottomLeft: number;
    bottomRight: number;
  };
  points: Grid2x2Point[];
}

export interface Points100ResultItem {
  optionId: string;
  text: string;
  averagePoints: number;
  totalPoints: number;
  percentage: number;
}

export interface QuestionResponseSummary {
  sessionId: string;
  questionId: string;
  questionType: QuestionType;
  totalResponses: number;
  uniqueRespondents: number;
  connectedParticipants: number;
  participationPercentage: number;
  options?: OptionVoteSummary[];
  rating?: {
    minValue: number;
    maxValue: number;
    average: number;
    minRating?: number | null;
    maxRating?: number | null;
    totalRatings?: number;
    distribution: RatingDistributionItem[];
  };
  recentTexts?: TextResponseItem[];
  wordCloud?: WordCloudTermSummary[];
  qnaQuestions?: QnAItemSummary[];
  ranking?: RankingResultItem[];
  grid2x2?: Grid2x2Summary;
  points100?: Points100ResultItem[];
  sequence?: number;
  updatedAt: string;
}

export interface OpenTextPageResult {
  items: TextResponseItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ResultVisibilityState {
  resultsVisible: boolean;
  revealAfterVote: boolean;
}

export interface HistoricalQuestionResult {
  id: string;
  type: QuestionType;
  questionText: string;
  position: number;
  summary: QuestionResponseSummary;
}

export interface LeaderboardEntry {
  rank: number;
  participantId: string;
  displayName: string;
  totalScore: number;
  correctCount: number;
  totalAnswered: number;
}

export interface LeaderboardPayload {
  sessionId: string;
  entries: LeaderboardEntry[];
  totalParticipants: number;
  leaderboardVisible: boolean;
  isFinal: boolean;
  timestamp: string;
}

export interface HistoricalSessionDetail {
  session: LiveSessionSummary & {
    presentationTitle: string;
    totalResponses: number;
  };
  questions: HistoricalQuestionResult[];
}

export interface QuizTimerState {
  questionId: string;
  isQuiz: boolean;
  timeLimitSeconds: number | null;
  startedAt: string | null;
  closesAt: string | null;
  isClosed: boolean;
  remainingSeconds: number | null;
}

export interface ParticipantQuizFeedback {
  questionId: string;
  isQuiz: boolean;
  isCorrect: boolean;
  pointsAwarded: number;
  totalScore: number;
  responseTimeMs: number | null;
  correctOptionIds?: string[];
}

export interface ParticipantQuestionStatus {
  questionId: string;
  submittedCount: number;
  maxAllowed: number;
  canSubmitMore: boolean;
  hasSubmitted: boolean;
  lastSubmittedAt: string | null;
  quizFeedback?: ParticipantQuizFeedback | null;
}

export interface SystemHealth {
  status: 'ok' | 'degraded' | 'error';
  service: string;
  version: string;
  timestamp: string;
  uptimeSeconds: number;
  connections: {
    activeSessions: number;
    activeSockets: number;
  };
}
