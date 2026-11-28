import { Component, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: unknown) {
    console.error("ErrorBoundary caught error:", error, errorInfo);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="error-screen">
          <h1>Something went wrong</h1>
          <p>{this.state.error.message || "An unexpected error occurred."}</p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload ResearchHub
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
