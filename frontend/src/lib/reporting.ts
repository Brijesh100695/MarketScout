import type { JobPosting, RankedMetric, SalaryStatistics } from "../types/api";

export type ExperienceBand =
  "entry-level" | "mid-level" | "senior" | "lead" | "unknown";

const bands: ExperienceBand[] = [
  "entry-level",
  "mid-level",
  "senior",
  "lead",
  "unknown",
];

export function classifyExperience(
  posting: Pick<JobPosting, "title" | "description">,
): ExperienceBand {
  // Titles are weighted ahead of descriptions and unknown stays unknown: no role is
  // promoted into an entry-level bucket simply because the requested plan said so.
  const title = posting.title.toLowerCase();
  const text = `${title} ${posting.description}`.toLowerCase();
  if (
    /\b(principal|staff|lead|architect|head of|manager|director)\b/.test(title)
  )
    return "lead";
  if (/\b(senior|sr\.?|sde\s*[3-9])\b/.test(title)) return "senior";
  if (/\b(mid[- ]?level|intermediate|sde\s*2)\b/.test(title))
    return "mid-level";
  if (
    /\b(entry[- ]?level|junior|graduate|fresher|intern|trainee|associate|sde\s*1)\b/.test(
      title,
    )
  )
    return "entry-level";
  if (
    /\b(principal|staff|lead|architect|head of|manager|director)\b/.test(text)
  )
    return "lead";
  if (/\b(senior|sr\.?|[5-9]\+?\s+years?)\b/.test(text)) return "senior";
  if (/\b(mid[- ]?level|intermediate|[2-4]\+?\s+years?)\b/.test(text))
    return "mid-level";
  if (
    /\b(entry[- ]?level|junior|graduate|fresher|intern|trainee|associate|0\s*[-–]\s*1\s+years?)\b/.test(
      text,
    )
  )
    return "entry-level";
  return "unknown";
}

export function requestedExperience(
  value?: string | null,
): ExperienceBand | null {
  const normalized = value?.toLowerCase() ?? "";
  if (/entry|junior|graduate|fresher|intern|0\s*[-–]\s*1/.test(normalized))
    return "entry-level";
  if (/mid|intermediate|2\s*[-–]\s*4/.test(normalized)) return "mid-level";
  if (/senior|5\+|experienced/.test(normalized)) return "senior";
  if (/lead|principal|staff|manager|director/.test(normalized)) return "lead";
  return null;
}

export function countBands(postings: JobPosting[]): RankedMetric[] {
  const counts = new Map<ExperienceBand, number>(
    bands.map((band) => [band, 0]),
  );
  postings.forEach((posting) =>
    counts.set(
      classifyExperience(posting),
      (counts.get(classifyExperience(posting)) ?? 0) + 1,
    ),
  );
  return bands
    .map((name) => ({ name, count: counts.get(name) ?? 0 }))
    .filter((item) => item.count > 0);
}

export function salaryStatistics(postings: JobPosting[]): SalaryStatistics {
  const records = postings
    .map((posting) => ({
      value: [posting.salary_min, posting.salary_max].filter(
        (value): value is number => value !== null,
      ),
      currency: posting.currency,
    }))
    .filter((record) => record.value.length > 0);
  const currencies = Array.from(
    new Set(records.map((record) => record.currency).filter(Boolean)),
  );
  if (records.length === 0 || currencies.length !== 1) {
    return {
      count: records.length,
      average: null,
      median: null,
      minimum: null,
      maximum: null,
      currency: currencies[0] ?? null,
    };
  }
  const values = records
    .map(
      (record) =>
        record.value.reduce((sum, value) => sum + value, 0) /
        record.value.length,
    )
    .sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return {
    count: values.length,
    average:
      Math.round(
        (values.reduce((sum, value) => sum + value, 0) / values.length) * 100,
      ) / 100,
    median:
      Math.round(
        (values.length % 2
          ? values[middle]
          : (values[middle - 1] + values[middle]) / 2) * 100,
      ) / 100,
    minimum: values[0],
    maximum: values.at(-1) ?? null,
    currency: currencies[0] ?? null,
  };
}

export function salaryHistogram(postings: JobPosting[]): RankedMetric[] {
  const stats = salaryStatistics(postings);
  if (
    !stats.count ||
    stats.minimum === null ||
    stats.maximum === null ||
    stats.minimum === stats.maximum
  )
    return [];
  const width = (stats.maximum - stats.minimum) / 5;
  const bins = Array.from({ length: 5 }, (_, index) => ({
    name: `${Math.round(stats.minimum! + index * width)}–${Math.round(stats.minimum! + (index + 1) * width)}`,
    count: 0,
  }));
  postings.forEach((posting) => {
    const values = [posting.salary_min, posting.salary_max].filter(
      (value): value is number => value !== null,
    );
    if (!values.length) return;
    const value = values.reduce((sum, item) => sum + item, 0) / values.length;
    const index = Math.min(4, Math.floor((value - stats.minimum!) / width));
    bins[index].count += 1;
  });
  return bins;
}

export function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
