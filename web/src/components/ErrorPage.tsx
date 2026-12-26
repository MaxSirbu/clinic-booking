import { Component, type ReactNode } from "react";
import { ApiError } from "../api.ts";
import { currentTexts } from "../language.ts";

/** Shown when a page cannot be drawn at all, for example when the server is down. */
export class ErrorPage extends Component<{ children: ReactNode }, { message: string | null }> {
  override state = { message: null };

  static getDerivedStateFromError(error: unknown) {
    return {
      message: error instanceof ApiError ? error.message : currentTexts().errors.unexpected,
    };
  }

  override render() {
    if (this.state.message === null) return this.props.children;
    const { errors } = currentTexts();
    return (
      <main className="page narrow">
        <h1>{errors.pageFailed}</h1>
        <p>{this.state.message}</p>
        <button type="button" className="button" onClick={() => window.location.reload()}>
          {errors.tryAgain}
        </button>
      </main>
    );
  }
}
