# Console architecture

~~~mermaid
flowchart LR
    OS[Trusted macOS operator] --> UI[Electrobun and xterm]
    OS --> CLI[Node CLI]
    UI -->|Loopback HTTP| B[Bridge]
    UI -->|WebSocket| P[PTY manager]
    P --> S[Operator shell]
    B --> R[Task router]
    CLI --> R
    R --> D[Deterministic procedures]
    R --> W[Optional providers]
    R --> V[Contract validation]
    V --> E[Local receipts and context]
~~~

### A terminal session

The desktop checks the identity of the bridge before reusing it. When it creates a new listener, readiness includes the expected project and process identity. That child observes its creator’s lifetime. A separate client may reattach to a surviving PTY while the same bridge is running. A bridge restart ends volatile terminal sessions. Stored context cards and execution receipts follow a separate lifecycle.

### A worker request

The CLI and bridge dispatch through the task router. The registry describes tools, actions, dependencies and policies. Provider discovery and model availability are separate measurements. Deterministic education and structured checks can run while inference is disabled. A model response has no authority to type commands into a PTY. The engineering-agent path demonstrates fixture handling only.

### Storage and extensions

The project stores local state under context, receipts, reports, runtime, scratch and the social-content state directory. Keep working records out of version control. Review [the registry](application-layer/registry), [source verification](tools/verify-source.mjs) and [security limits](SECURITY.md) together. Optional worker adapters and historical compiler paths need independent configuration. No other BARROS application, privileged remote gateway or agent harness is required to use the core console.
