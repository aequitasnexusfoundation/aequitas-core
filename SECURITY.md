# Security Policy

The Aequitas Nexus Foundation takes the security of the Aequitas Nexus Civic Solochain, its Substrate pallets, `@aequitas-nexus-foundation/sdk`, the Subsquid indexer, and Civic Explorer seriously.

## Supported Versions

| Component | Supported Version | Security Updates |
|---|---|---|
| Substrate Runtime (`solochain-template-runtime`) | `spec_version: 105` (`v1.1.x`) | Active |
| `@aequitas-nexus-foundation/sdk` | `2.x` (`>= 2.0.1`) | Active |
| `@aequitas-nexus-foundation/sdk` | `1.x` | End of life (upgrade to `2.x`) |
| Civic Explorer & Subsquid Indexer | `main` branch (`v1.1.x`) | Active |

## Reporting a Vulnerability

**Please do NOT report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Instead, report vulnerabilities privately using one of the following channels:

1. **GitHub Private Vulnerability Reporting (Preferred):**
   Go to the **Security** tab of [aequitasnexusfoundation/aequitas-core](https://github.com/aequitasnexusfoundation/aequitas-core/security/advisories/new) and click **Report a vulnerability**.
2. **Email:**
   Send an encrypted or detailed report to `security@aequitasnexus.foundation`.

### What to Include
- Affected component (`hao-registry`, `hao-credentials`, `hao-referenda`, `hao-audit-records`, runtime config, SDK, Explorer, Indexer, or infrastructure)
- Clear reproduction steps or a minimal proof-of-concept (PoC)
- Potential impact (e.g., origin bypass, ballot manipulation, DoS/weight exhaustion, XSS, SSRF, key exposure)
- Any suggested remediation

### Response Timeline
- **Acknowledgment:** Within **48 hours**
- **Initial Triage & Severity Assessment:** Within **5 business days**
- **Fix & Coordinated Disclosure:** Target **14 days** for Critical/High findings (via forkless runtime WASM upgrade or patch release)

## Scope & Safe Harbor
Good-faith security research conducted against local `--dev` nodes or our QA environment (without disrupting availability, accessing private keys, or modifying other users' data) is welcomed and protected under coordinated disclosure. Do not perform destructive load testing or unauthorized access attempts against Production Mainnet (`rpc.aequitasnexus.foundation`, `graphql.aequitasnexus.foundation`, `explorer.aequitasnexus.foundation`).
