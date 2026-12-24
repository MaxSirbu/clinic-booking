import { Component, type ReactNode } from "react";
import { ApiError } from "../api.ts";

/** Shown when a page cannot be drawn at all, for example when the server is down. */
export class ErrorPage extends Component<{ children: ReactNode }, { message: string | null }> {
  override state = { message: null };

  static getDerivedStateFromError(error: unknown) {
    return {
      message: error instanceof ApiError ? error.message : "A apărut o eroare neașteptată.",
    };
  }

  override render() {
    if (this.state.message === null) return this.props.children;
    return (
      <main className="page narrow">
        <h1>Pagina nu s-a putut încărca</h1>
        <p>{this.state.message}</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          Încercați din nou
        </button>
      </main>
    );
  }
}
