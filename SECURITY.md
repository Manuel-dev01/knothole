# Security policy

## Supported versions

Only the latest release receives fixes.

| Version        | Supported |
| -------------- | --------- |
| 1.0.x (latest) | Yes       |
| Older          | No        |

## Reporting a vulnerability

Please report vulnerabilities **privately** through GitHub:
[**Report a vulnerability**](https://github.com/Manuel-dev01/knothole/security/advisories/new)
(Security tab → Advisories). Don't open a public issue for security problems.

Include what you found, how to reproduce it, the version, and the impact you expect.
You'll get an acknowledgement, and the fix and advisory will be coordinated with you
before anything is disclosed.

## Security model in brief

Knothole has no server, so its guarantees come from the peer-to-peer stack and from
how invites are handled. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#security-model).

- **Connections** between peers are end-to-end encrypted (Hyperswarm, Noise).
- **Room data** is encrypted; the key is only given to members admitted with the invite.
- **The invite is the only credential.** Anyone who has it can join while a member is
  online, and it doesn't expire. Share it only with people you want in the room.
- **Names are self-chosen.** Each person can only edit their own member record, but
  nothing verifies who someone is outside the app.
- **Peer content is untrusted** and rendered as plain text. The renderer is sandboxed,
  with context isolation and a strict Content Security Policy.

## Out of scope

- Anyone who holds a room's invite joining that room (this is how invites work).
- Denial of service against the public DHT.
- The unsigned ZIP build triggering Windows SmartScreen.
