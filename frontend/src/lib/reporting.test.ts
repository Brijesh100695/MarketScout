import { describe, expect, it } from "vitest";
import { classifyExperience, salaryStatistics } from "./reporting";
import type { JobPosting } from "../types/api";

const posting = (
  title: string,
  description = "",
  salaryMin: number | null = null,
): JobPosting => ({
  job_id: title,
  title,
  company: null,
  location: null,
  description,
  salary_min: salaryMin,
  salary_max: salaryMin,
  currency: salaryMin === null ? null : "INR",
  employment_type: null,
  posting_date: null,
  source_url: "https://example.test/job",
  source: "Adzuna",
});

describe("reporting safeguards", () => {
  it("does not classify an unknown role as entry-level", () => {
    expect(
      classifyExperience(
        posting("Software Engineer", "Build APIs with Python."),
      ),
    ).toBe("unknown");
  });

  it("gives senior and lead title signals precedence", () => {
    expect(
      classifyExperience(
        posting("Senior Python Engineer", "Junior candidates welcome."),
      ),
    ).toBe("senior");
    expect(classifyExperience(posting("Principal Engineer"))).toBe("lead");
  });

  it("does not average salary records across currencies", () => {
    const usd = {
      ...posting("Entry engineer", "", 100),
      currency: "USD" as const,
    };
    const inr = posting("Entry engineer 2", "", 1000);
    expect(salaryStatistics([usd, inr]).average).toBeNull();
  });
});
