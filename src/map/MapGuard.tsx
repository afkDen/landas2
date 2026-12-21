import { Component, type ReactNode } from 'react';

/** A phone that cannot draw the map (no WebGL) throws while making it. Everything beside the map must go on. */
export class MapGuard extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onFail();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
