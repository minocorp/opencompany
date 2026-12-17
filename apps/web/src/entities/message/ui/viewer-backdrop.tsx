import type { ReactNode } from 'react';

/** The centred stage of a viewer. A click on the empty space around the content dismisses it. */
export function ViewerBackdrop({
  onDismiss,
  children,
}: {
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <div
      role="presentation"
      className="flex size-full items-center justify-center pb-6"
      onClick={(event) => event.target === event.currentTarget && onDismiss()}
    >
      {children}
    </div>
  );
}
