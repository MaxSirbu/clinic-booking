import { type ReactNode, useEffect } from "react";
import { useClinic } from "../queries.ts";

export function Page(props: { title: string; narrow?: boolean; children: ReactNode }) {
  const clinic = useClinic();
  useEffect(() => {
    document.title = `${props.title} | ${clinic.name}`;
  }, [props.title, clinic.name]);

  // A new page starts at its top, like any other website.
  // The braces matter: scrollTo returns a promise in new browsers, and React would take
  // a returned value for the cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <main className={props.narrow ? "page narrow" : "page"}>
      <h1>{props.title}</h1>
      {props.children}
    </main>
  );
}
