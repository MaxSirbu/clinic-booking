import { type ReactNode, useRef } from "react";

/** A button that asks once more before doing something that cannot be undone. */
export function Confirm(props: {
  button: string;
  className?: string;
  question: string;
  yes: string;
  no: string;
  disabled?: boolean;
  onYes: () => void;
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className={props.className ?? "button danger"}
        disabled={props.disabled}
        onClick={() => dialog.current?.showModal()}
      >
        {props.button}
      </button>
      <dialog ref={dialog} aria-label={props.question}>
        <h2>{props.question}</h2>
        {props.children}
        <div className="actions">
          <button
            type="button"
            className="button danger"
            onClick={() => {
              dialog.current?.close();
              props.onYes();
            }}
          >
            {props.yes}
          </button>
          <button type="button" className="button quiet" onClick={() => dialog.current?.close()}>
            {props.no}
          </button>
        </div>
      </dialog>
    </>
  );
}
