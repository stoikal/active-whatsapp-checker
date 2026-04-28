import * as fs from 'fs';
import * as path from 'path';

export interface Progress {
  inputFile: string;
  outputFile: string;
  checkedPhones: string[];
  active: number;
  inactive: number;
  errors: number;
  total: number;
}

const PROGRESS_DIR = path.resolve(process.cwd(), 'output');

export function saveProgress(progress: Progress): void {
  if (!fs.existsSync(PROGRESS_DIR)) {
    fs.mkdirSync(PROGRESS_DIR, { recursive: true });
  }
  const filePath = getProgressPath(progress.inputFile);
  fs.writeFileSync(filePath, JSON.stringify(progress, null, 2));
}

export function loadProgress(inputFile: string): Progress | null {
  const filePath = getProgressPath(inputFile);
  if (!fs.existsSync(filePath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Progress;
    return data;
  } catch {
    return null;
  }
}

export function clearProgress(inputFile: string): void {
  const filePath = getProgressPath(inputFile);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

function getProgressPath(inputFile: string): string {
  const baseName = path.basename(inputFile, '.csv');
  return path.join(PROGRESS_DIR, `${baseName}_progress.json`);
}