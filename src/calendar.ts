import type { Library } from './library';
import { libraryStatus } from './library';

export function calendarIds(library: Library): number[] {
  const ids = new Set<number>();
  for (const anime of library.saved) {
    const status = libraryStatus(library, anime);
    if (status !== 'COMPLETED' && status !== 'PLANNING') continue;
    ids.add(anime.id);
  }
  return [...ids].sort((a, b) => a - b);
}

export function calendarExcludedIds(library: Library): number[] {
  return library.saved.filter(anime => {
    const status = libraryStatus(library, anime);
    return status !== 'COMPLETED' && status !== 'PLANNING';
  }).map(anime => anime.id).sort((a, b) => a - b);
}

export function calendarMonth(date: Date): Date[] {
  const monday = new Date(date.getFullYear(), date.getMonth(), 1);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const count = Math.ceil(((Date.UTC(last.getFullYear(), last.getMonth(), last.getDate()) - Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate())) / 86400000 + 1) / 7) * 7;
  return Array.from({ length: count }, (_, index) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index));
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
