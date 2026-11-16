/** Inline validation message for a form field. Renders nothing when there's no error. */
export function FieldError({ children }: { children?: string }) {
  if (!children) return null;
  return <p className="text-xs text-destructive">{children}</p>;
}
