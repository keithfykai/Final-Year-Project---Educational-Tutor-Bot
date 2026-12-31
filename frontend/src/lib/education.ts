export type Level = 'psle' | 'o_level' | 'a_level';

export const LEVEL_LABELS: Record<Level, string> = {
  psle: 'PSLE',
  o_level: 'O Level',
  a_level: 'A Level',
};

export const LEVEL_OPTIONS = (Object.keys(LEVEL_LABELS) as Level[]).map((value) => ({
  value,
  label: LEVEL_LABELS[value],
}));

export const SUBJECTS: Record<Level, Record<string, string>> = {
  psle: {
    science: 'Science',
    mathematics: 'Mathematics',
  },
  o_level: {
    combined_physics: 'Combined Physics',
    combined_chemistry: 'Combined Chemistry',
    combined_biology: 'Combined Biology',
    pure_physics: 'Pure Physics',
    pure_chemistry: 'Pure Chemistry',
    pure_biology: 'Pure Biology',
    add_math: 'Additional Mathematics',
    elem_math: 'Elementary Mathematics',
  },
  a_level: {
    h2_mathematics: 'H2 Mathematics',
    h1_mathematics: 'H1 Mathematics',
    h2_biology: 'H2 Biology',
    h1_biology: 'H1 Biology',
    h2_physics: 'H2 Physics',
    h1_physics: 'H1 Physics',
    h2_chemistry: 'H2 Chemistry',
    h1_chemistry: 'H1 Chemistry',
  },
};

export function isLevel(value: unknown): value is Level {
  return typeof value === 'string' && value in LEVEL_LABELS;
}

export function levelLabel(value: string): string {
  return isLevel(value) ? LEVEL_LABELS[value] : value;
}
