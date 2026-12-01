import { useId } from 'react';

type ComparisonStatus = 'changed' | 'unchanged' | 'unavailable';

type ComparisonRow = {
  label: string;
  status: ComparisonStatus;
  leftValue: string;
  rightValue: string;
  kind?: 'approval' | 'validation';
};

type ComparisonSection = {
  title: string;
  rows: ComparisonRow[];
};

type VersionComparisonProps = {
  leftRevisionLabel: string;
  rightRevisionLabel: string;
  sections: ComparisonSection[];
};

const statusLabels: Record<ComparisonStatus, string> = {
  changed: 'Changed',
  unchanged: 'Unchanged',
  unavailable: 'Unavailable',
};

const fixtureLabels = {
  approval: 'Fixture approval row',
  validation: 'Fixture validation row',
} as const;

export function VersionComparison({
  leftRevisionLabel,
  rightRevisionLabel,
  sections,
}: VersionComparisonProps) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold" id={titleId}>
          Version comparison
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <p className="rounded-md border p-3">
            <span className="block text-sm text-muted-foreground">Left revision</span>
            <span className="font-medium">{leftRevisionLabel}</span>
          </p>
          <p className="rounded-md border p-3">
            <span className="block text-sm text-muted-foreground">Right revision</span>
            <span className="font-medium">{rightRevisionLabel}</span>
          </p>
        </div>
      </div>

      {sections.map((section) => (
        <section aria-label={section.title} className="space-y-3" key={section.title}>
          <h3 className="font-medium">{section.title}</h3>
          <div className="space-y-3">
            {section.rows.map((row, index) => (
              <article
                className="rounded-md border p-3"
                data-status={row.status}
                key={`${row.label}-${index}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="font-medium">{row.label}</h4>
                  <span className="text-sm" data-status-label={row.status}>
                    {statusLabels[row.status]}
                  </span>
                </div>
                {row.kind && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {fixtureLabels[row.kind]}
                  </p>
                )}
                <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <dt className="text-sm text-muted-foreground">{leftRevisionLabel}</dt>
                    <dd>{row.leftValue}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">{rightRevisionLabel}</dt>
                    <dd>{row.rightValue}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
