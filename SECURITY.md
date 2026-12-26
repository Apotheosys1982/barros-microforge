# Security and operator responsibilities

## Hosted application boundary

Applications requires the native evaluation session. Review the exact release and effect before every approval. The browser uses an isolated profile, fixed-origin allowlist, worker blocking and a restrictive content policy. The operator’s private shell and the application are separate capabilities. No platform procedure dispatches arbitrary commands. Read [the authorization contract](CAPABILITY-AUTHORIZATION.md).

Local files, browser storage and receipts rely on OS account protection. Other processes with the same user authority are outside this boundary. A local service URL is not an authentication system. No production data, unattended operation, network sharing or delegated privileges. Do not interpret application-level traffic observations as a system-wide network audit.

Evaluate only in a disposable single-user macOS profile. The terminal has the logged-in user's operating-system authority. A starting directory check is not a filesystem sandbox. Keep secrets, unrelated repositories and customer data outside the evaluation account. Do not forward the bridge, its development web server or terminal connection through a proxy, shared network or tunnel.

Keep MICROFORGE_MODEL_FREE=1 for qualification and restrict network access separately. This flag governs router behavior. It cannot restrict arbitrary shell commands or all historical tools. Optional provider profiles and cloud adapters need separate authorization. Use synthetic inputs only. Never paste credentials into a prompt, issue or receipt.

Use a fresh working copy. Generated content can alter tracked state, particularly the social publication ledger. Inspect each file before staging. Never commit a populated ledger, local configuration, authentication material or unreviewed output.

If you observe a security problem, stop the evaluation. Contact the repository owner privately or use GitHub private security reporting where available. Keep sensitive details out of public issues. This preview has no production security certification or organizational identity controls.

### Connection scope

An upgrade ticket can be consumed once in 30 seconds. Established sockets are separate from ticket expiry. The loopback listener still trusts local processes. Neither a ticket nor a project name identifies an authenticated employee. The preview operator retains shell and filesystem authority. Untrusted content cannot grant host permissions. Delegated execution would require an independent identity, scoped source and operation grants, isolated credentials, approval of the exact proposal and revocation-aware verification. None is authorized here.
