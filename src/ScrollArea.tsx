import { forwardRef, type HTMLAttributes } from 'react';

// Layout convenience only; Scrollbars supplies the same overlays to all containers.
export const ScrollArea = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function ScrollArea({ children, className = '', ...props }, ref) {
  return <div className="scroll-frame"><div {...props} ref={ref} className={`scroll-area ${className}`}>{children}</div></div>;
});
