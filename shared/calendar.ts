export type AiringEntry = {
  id: number;
  airingAt: number;
  episode: number;
  anime: { id: number; title: string; romaji: string; cover: string };
};

export type CalendarRequest = { ids: number[]; start: number; end: number; excludedIds?: number[] };
