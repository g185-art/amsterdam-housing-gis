# Extension cloud collection: work in progress

Local development baseline: 8de553f260c15e87e944226cc0676fa256af009a. The relation to remote 1741af4510008e36cbd2f87e373028e6599d5087 has not been checked. Do not deploy or merge this incomplete work.

The legacy Node worker is excluded from the default Compose profile. The explicitly selected legacy-node-collector profile is for compatibility only: never run it while the extension collects the same targets.

The extension history repository has an opt-in outbox storage scaffold. It has no setup, transport, acknowledgement, server ingestion, heartbeat or migration. It is not an operational event sync system. A separate local V0 snapshot prototype is documented in cloud-computer-snapshot.md. The storage API's crash atomicity has not been verified. Historical approval gates and qualification-dependent publication and email behavior remain unchanged. Do not configure the scaffold for production use.
