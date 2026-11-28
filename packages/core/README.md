# Core

Core contains pure event validation, header redaction, and per-message era detection; it does no I/O. `parseEvent` and `redactHeaders` return either `{ ok: true, value }` or a typed parse failure. `detectEra` accepts an envelope `{ headers?, body? }`, where body is a JSON string or parsed JSON object. It returns an era and the signals used; malformed envelopes or JSON return `unknown` with `parseFailure`.

Pass a request envelope as the second argument when classifying a response. Its signals are inherited only when both JSON-RPC IDs match and are non-null. Conflicting signals return `unknown`, including a legacy `initialize` request rejected with a modern `-32022` error. This is evidence about a message, not a promise about a whole conversation. The version header's value matters because both eras use that header.

Only headers are redacted. Event bodies can contain secrets and must be treated as sensitive. Core defines the record; it does not write or export one.
