import {
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from "react";
import { useLanguage } from "../language.ts";

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string };
type AreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string };
type ChoiceProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string };

export function Field({ label, hint, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && (
        <p className="hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function Area({ label, ...area }: AreaProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={3} {...area} />
    </div>
  );
}

export function Choice({ label, ...select }: ChoiceProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} {...select} />
    </div>
  );
}

export function Failure({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p className="failure" role="alert">
      {error.message}
    </p>
  );
}

/** What to show for a list that is still loading, failed, or has nothing in it. */
export function ListState(props: {
  query: { isPending: boolean; error: Error | null };
  empty?: boolean;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  if (props.query.error) return <Failure error={props.query.error} />;
  if (props.query.isPending) return <p className="muted">{t.loading}</p>;
  if (props.empty) return <p className="muted">{props.children}</p>;
  return null;
}

/** Reads a text field of a submitted form. */
export const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** For <form onSubmit>. Unlike React's form actions, it keeps what was typed after an error. */
export const onSubmit = (send: (form: FormData) => void) => (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  send(new FormData(event.currentTarget));
};
