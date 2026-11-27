import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { hasError: boolean };

export default class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep details in the local developer console; do not expose stack traces to visitors.
    console.error("Evently encountered an unexpected rendering error.", error, info.componentStack);
  }

  private recover = () => {
    this.setState({ hasError: false });
    window.location.assign("/");
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="app-error-page" role="alert">
          <div className="app-error-card">
            <span className="app-error-code">Something went wrong</span>
            <h1>We couldn't load this page</h1>
            <p>Your account and bookings have not been changed by this display error. Return to Evently and try again.</p>
            <button type="button" onClick={this.recover}>Return to Evently</button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
