# Cooperative workstation architecture

~~~mermaid
flowchart TD
  U[Native operator] --> A[Applications]
  A --> B[MicroForge bridge]
  B --> C[CognitionForge runtime]
  C --> P[Read result or proposal]
  P --> A
  A -->|Approve or reject| H[Host authorization]
  H -->|Approved action| L[Owned loopback service]
  L --> D[Dedicated Chrome profile]
  D --> F[Fieldnote academic coordinator]
  H --> R[Host receipts]
~~~

The platform observes one verified installation at a time. Procedure results and grants use different interfaces. A closed manifest selects vetted adapters. A per-launch session protects the native application-management endpoint. The service runs inside the bridge. Fieldnote remains a separate application with an independent origin, profile, executive and evidence. No remote supervisor or model is necessary.

[Platform contract](PLATFORM-EXECUTIVE-CONTRACT.md) · [Hosting contract](APPLICATION-HOSTING-CONTRACT.md) · [Authorization](CAPABILITY-AUTHORIZATION.md)

## Original console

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

## Phase I-B boundaries

The optional preview build uses a per-export project root, a unique application identifier separate from the original and a selected loopback port. It starts a model-free child from a limited environment. The local process observer reports classifications without command arguments. The bridge selects registered task types and reconstructs raw requests using host contracts. A project label filters retrieval and ties a receipt to its card. It confers no access grant. The operator still controls all records in the local workspace. Independent long-lived conversation tabs remain outside this implementation.
