import { type ReactNode, useState } from "react";
import { useLanguage } from "../language.ts";
import { Failure, onSubmit } from "./form.tsx";
import { Modal } from "./Modal.tsx";

/** A button that opens a form over the page, and closes it once the form was saved. */
export function FormModal(props: {
  button: string;
  title: string;
  submit?: string;
  className?: string;
  disabled?: boolean;
  onSave: (form: FormData) => Promise<unknown>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={props.className ?? "button quiet"}
        disabled={props.disabled}
        onClick={() => setOpen(true)}
      >
        {props.button}
      </button>
      {open && <FormWindow {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

export function FormWindow(props: {
  title: string;
  submit?: string;
  onSave: (form: FormData) => Promise<unknown>;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const save = async (form: FormData) => {
    setSaving(true);
    setError(null);
    try {
      await props.onSave(form);
      props.onClose();
    } catch (problem) {
      setError(problem instanceof Error ? problem : new Error(String(problem)));
      setSaving(false);
    }
  };
  return (
    <Modal title={props.title} onClose={props.onClose}>
      <form onSubmit={onSubmit(save)}>
        {props.children}
        <Failure error={error} />
        <div className="actions">
          <button type="submit" className="button" disabled={saving}>
            {props.submit ?? t.save}
          </button>
          <button type="button" className="button quiet" onClick={props.onClose}>
            {t.cancel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
