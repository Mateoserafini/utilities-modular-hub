import { Component, type ReactNode } from 'react';
import { Button } from './Button';

/** Última red: un error al dibujar no deja la pantalla en blanco. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-dvh place-items-center p-4">
        <div className="card flex max-w-md flex-col items-center gap-4 p-6 text-center">
          <p role="alert" className="text-base">
            Algo salió mal. Recargá la página para seguir.
          </p>
          <Button type="button" onClick={() => window.location.reload()}>
            Recargar
          </Button>
        </div>
      </main>
    );
  }
}
