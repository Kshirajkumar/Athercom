import type { ReactNode } from 'react';

export interface DetailPageLayoutProps {
  header: ReactNode;
  children: ReactNode;
  maxWidthClass?: string;
}

/**
 * Reusable detail/settings/events/alerts page template with sticky frosted toolbar
 * and scrollable centered solid content column.
 */
export function DetailPageLayout({
  header,
  children,
  maxWidthClass = 'max-w-[640px]',
}: DetailPageLayoutProps) {
  return (
    <div className="content-canvas flex h-full flex-col">
      {header}
      <div className="soft-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-8">
        <div className={`mx-auto flex w-full ${maxWidthClass} flex-col gap-6`}>
          {children}
        </div>
      </div>
    </div>
  );
}
