# ADR 0005: Project-relative path safety and atomic writes

Status: Accepted, 2026-11-29.

## Context

Istorya writes manuscripts, databases, recovery files, versions, and assets into
a project folder chosen by the author. Project folders can be opened from
removable media, network shares, and downloaded archives. The interface is not a
trust boundary.

## Problem

How do we prevent a path from escaping the project and avoid half-written files
after a crash or full disk?

## Options considered

**Trust paths from the interface.** Simple, and wrong. Rejected.

**String-prefix checks only.** Misses `..`, symlinks, and platform prefixes.
Rejected.

**Canonical containment plus per-operation atomic writes.** Chosen. Costs a
canonicalize call and temp file per write, which is negligible next to disk I/O.

## Decision

`paths::validate_relative` rejects empty, absolute, prefixed, and parent-segment
paths. `paths::resolve` canonicalizes the project root and the existing target or
its parent, then requires the result to stay under the root. This covers symlink
escapes.

`paths::atomic_write` writes to a named temporary file in the destination
directory, flushes it, renames it over the target, and syncs the directory where
the platform supports it. A failed write leaves the previous file intact.

SQLite uses WAL mode, foreign keys, a busy timeout, and a `VACUUM INTO` backup
before a migration. Document IDs are UUIDs, so they cannot contain path
separators.

## Tradeoffs

Atomic rename is not guaranteed across file systems, and some network shares lie
about durability. The app cannot make every device safe. Canonicalize can fail on
a missing file; the code then checks the parent, which is the best available
proof.

## Consequences

Traversal tests are simple and run in CI. Recovery and version files share the
same rules. Import of archives remains future work and must apply the same checks
before extraction.

## Future implications

Plugin file access must go through host APIs using these functions. Sync and
archive import must reject absolute and parent paths before touching disk.
