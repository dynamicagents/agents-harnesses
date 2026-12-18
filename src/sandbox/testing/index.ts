/**
 * `@dynamicagents/agents-harnesses/sandbox/testing`: a container for specs,
 * so a package building on `/sandbox` drives its object without a real one.
 * The real harness daemon core is served over a `WebSocketPair` from inside
 * the Worker, and `exec` is answered by a script a spec sets. Never import it
 * from runtime code.
 *
 * A sandbox object under test returns {@link containerFor} from its
 * `containerFor`, over the adapter its daemon would serve (an echo adapter
 * behind {@link withControlSession} for a checkout sandbox), and a spec reads
 * and scripts it through {@link fakeOf}.
 */

export {
  FakeContainer,
  containerFor,
  fakeOf,
  type ExecCall,
  type ExecScript
} from "./fake-container.js";
export { withControlSession } from "../daemon/composite.js";
