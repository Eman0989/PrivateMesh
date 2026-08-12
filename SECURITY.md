# Security Policy

PrivateMesh is a research and educational federated-learning security and privacy laboratory.

## Supported versions

Security fixes are currently applied to the latest release and the `main` branch.

| Version | Supported |
| --- | --- |
| 1.0.x | Yes |
| < 1.0 | No |

## Reporting a vulnerability

Please do not report suspected security vulnerabilities through public GitHub issues.

Use GitHub's private vulnerability reporting / Security Advisory workflow for this repository.

Include, where possible:

- a clear description of the vulnerability
- affected component or endpoint
- reproduction steps
- expected and observed behavior
- potential security impact
- relevant logs or screenshots with secrets removed
- any suggested mitigation

Please avoid accessing data that is not yours, disrupting services, or performing destructive testing.

## Scope

Security reports may include issues involving:

- FastAPI endpoints
- experiment lifecycle and event streaming
- Redis coordination
- SQLite persistence
- Docker or deployment configuration
- browser/API trust boundaries
- data leakage
- authorization or exposure flaws
- dependency-related vulnerabilities
- injection, request-handling, or configuration weaknesses

## Research boundaries

Some PrivateMesh mechanisms are intentionally educational simulations rather than production security guarantees.

In particular:

- differential privacy uses an educational privacy configuration and is not a complete production privacy accountant
- secure aggregation simulates pairwise additive masking and is not production cryptographic secure aggregation
- browser participants simulate federated institutions rather than mutually distrustful remote machines
- the Docker deployment includes baseline hardening but is not a complete production security architecture

A limitation that is already explicitly documented as part of these research boundaries is not by itself a vulnerability.

However, behavior that contradicts the documented boundary, exposes data unexpectedly, bypasses an intended protection, or creates a new security impact is in scope.

## Disclosure

Please allow reasonable time for investigation and remediation before public disclosure.

Confirmed vulnerabilities may be documented through GitHub Security Advisories and release notes once a fix is available.
