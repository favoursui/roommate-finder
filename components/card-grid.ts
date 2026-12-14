export const CARDS_PER_ROW = 4;

export function cardPageSize(view: string) {
  if (view === 'browse') return CARDS_PER_ROW * 2;
  if (view === 'saved' || view === 'matches') return CARDS_PER_ROW * 3;
  return CARDS_PER_ROW;
}
